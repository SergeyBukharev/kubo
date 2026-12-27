import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { startServer } from '../server.mjs';

const sample = {
  name: 'Острова', theme: 0,
  platforms: [
    { x: 0, y: 0, z: 0, w: 8, d: 8, type: 'start' },
    { x: 0, y: 0, z: -8, w: 4, d: 4, type: 'check' },
    { x: 0, y: 0, z: -16, w: 8, d: 8, type: 'finish' },
  ],
};

const opts = {
  host: '127.0.0.1', port: 0, dbPath: ':memory:',
  botToken: '', botUsername: '', requireTelegram: false, trustProxy: false,
};

async function serve(t, options) {
  const { url, close } = await startServer({ ...opts, ...options });
  t.after(close);
  return url;
}

function publish(url, level = sample, initData = '', headers = {}) {
  return fetch(url + '/api/levels', {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ level, initData }),
  });
}

function receive(ws, matches = () => true) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => fail(new Error('WebSocket response timed out')), 3000);
    function cleanup() {
      clearTimeout(timeout);
      ws.off('message', message);
      ws.off('close', closed);
      ws.off('error', fail);
    }
    function fail(error) { cleanup(); reject(error); }
    function closed(code) { fail(new Error('Unexpected close ' + code)); }
    function message(bytes) {
      const packet = JSON.parse(bytes);
      if (!matches(packet)) return;
      cleanup();
      resolve(packet);
    }
    ws.on('message', message).once('close', closed).once('error', fail);
  });
}

async function connect(url, overrides = {}) {
  const ws = new WebSocket(url.replace('http:', 'ws:') + '/ws', { origin: url });
  await once(ws, 'open');
  const send = data => ws.send(JSON.stringify(data));
  send({ type: 'join', room: 'OPEN', level: '1', initData: '', ...overrides });
  return { ws, send, first: await receive(ws) };
}

test('Training supports Dash and Spider together, independent of race skins',async t=>{
  const url=await serve(t)
  const {level}=await fetch(url+'/api/levels/4').then(r=>r.json())
  assert.equal(level?.name,'Тестовая комната с платформами')
  assert.equal(level.training,true)
  const a=await connect(url,{level:'4',skin:'spider',room:'WALL'})
  const b=await connect(url,{level:'4',skin:'dash',room:'WALL'})
  t.after(()=>{a.ws.close();b.ws.close()})
  assert.deepEqual(b.first.players.map(p=>p.skin),['spider','dash'])
  a.send({type:'skin',skin:'cat'})
  const point={i:3,x:1.25,y:1.5,z:-24}
  a.send({type:'input',x:0,z:0,web:true,point,seq:4})
  const snapshot=await receive(b.ws,d=>d.players?.some(p=>p.id===a.first.id&&p.ack===4))
  const spider=snapshot.players.find(p=>p.id===a.first.id)
  assert.equal(spider.skin,'spider')
  assert.deepEqual(spider.state.webPoint,point)
  a.send({type:'skin',skin:'dash'})
  const switched=await receive(b.ws,d=>d.players?.some(p=>p.id===a.first.id&&p.skin==='dash'))
  assert.equal(switched.players.find(p=>p.id===a.first.id).state.webTarget,-1)
  b.send({type:'skin',skin:'spider'})
  await receive(a.ws,d=>d.players?.some(p=>p.id===b.first.id&&p.skin==='spider'))
  const fallback=await connect(url,{level:'4'})
  assert.equal(fallback.first.players[0].skin,'dash')
  fallback.ws.close()
  const race=await connect(url,{level:'1',skin:'dash'})
  assert.equal(race.first.type,'error')
  race.ws.close()
})

test('only game resources, mapped vendor modules and public bot settings are served', async t => {
  const url = await serve(t, { botToken: 'secret', botUsername: 'KuboBot' });
  assert.deepEqual(await (await fetch(url + '/health')).json(), { ok: true });
  assert.deepEqual(await (await fetch(url + '/api/config')).json(), { botUsername: 'KuboBot' });
  for (const path of ['/levels.js', '/vendor/three.module.js', '/vendor/three.core.js',
    '/vendor/addons/controls/OrbitControls.js', '/vendor/fonts/nunito-cyrillic-wght-normal.woff2']) {
    const result = await fetch(url + path, { method: 'HEAD' });
    assert.equal(result.status, 200, path);
    assert.match(result.headers.get('content-type'), path.endsWith('.js') ? /javascript/ : /woff2/);
    assert.ok(Number(result.headers.get('content-length')) > 0);
  }
  for (const path of ['/.env', '/server.mjs', '/..%2Fpackage.json', '/vendor/addons/..%5Cpackage.json',
    '/data/kubo.sqlite', '/node_modules/three/package.json']) {
    assert.equal((await fetch(url + path)).status, 404, path);
  }
});

test('publishing validates geometry, rejects oversized requests and drops unrelated fields', async t => {
  const url = await serve(t);
  const invalid = await publish(url, { ...sample, platforms: [] });
  assert.equal(invalid.status, 400);
  assert.ok((await invalid.json()).error);
  assert.equal((await publish(url, { ...sample, data: 'a'.repeat(65536) })).status, 413);
  assert.equal((await fetch(url + '/api/levels/0000000000')).status, 404);
  const response = await publish(url, { ...sample, userId: 'private' });
  assert.ok(response.ok);
  const { id } = await response.json();
  assert.match(id, /^[a-f0-9]{10}$/);
  assert.deepEqual(await (await fetch(url + '/api/levels/' + id)).json(), { level: sample });
});

test('SQLite levels remain playable after the server restarts', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'kubo-'));
  const options = { ...opts, dbPath: join(directory, 'levels.sqlite') };
  let server;
  try {
    server = await startServer(options);
    const { id } = await (await publish(server.url)).json();
    await server.close();
    server = await startServer(options);
    assert.deepEqual(await (await fetch(server.url + '/api/levels/' + id)).json(), { level: sample });
    const { first } = await connect(server.url, { level: id });
    assert.equal(first.type, 'welcome');
    assert.equal(first.level, id);
  } finally {
    await server?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('players see simulated movement, jump, respawn, reset and disconnect across two sockets', async t => {
  const url = await serve(t);
  const one = await connect(url);
  assert.equal(one.first.type, 'welcome');
  assert.equal(one.first.players[0].color, 0);
  const start = one.first.players[0].state;
  const two = await connect(url, { room: one.first.room });
  assert.equal(two.first.players.length, 2);
  assert.notEqual(two.first.id, one.first.id);
  const other = packet => packet.players.find(p => p.id === one.first.id);
  one.send({ type: 'input', x: 0, z: -1, jump: true, seq: 1 });
  one.send({ type: 'input', x: 0, z: -1, jump: false, seq: 2, finished: true });
  const packet = await receive(two.ws, p => other(p).ack === 2);
  assert.equal(packet.type, 'state');
  assert.ok(Number.isFinite(packet.serverTime));
  const { state } = other(packet);
  assert.ok(state.z < start.z);
  assert.ok(state.y > start.y);
  assert.equal(state.finished, false);
  one.send({ type: 'respawn' });
  const back = other(await receive(two.ws, p => other(p).state.z === start.z)).state;
  assert.ok(back.started);
  assert.equal(back.vz, 0);
  one.send({ type: 'input', x: 1, z: 0, jump: true, seq: 3 });
  one.send({ type: 'reset' });
  const reset = other(await receive(two.ws, p => !other(p).state.started)).state;
  assert.equal(reset.x, start.x);
  assert.equal(reset.elapsed, 0);
  one.ws.close();
  const alone = await receive(two.ws, p => p.players.length === 1);
  assert.equal(alone.players[0].id, two.first.id);
});

test('online includes joined players across levels but excludes idle and rejected sockets', async t => {
  const url = await serve(t);
  const idle = new WebSocket(url.replace('http:', 'ws:') + '/ws');
  await once(idle, 'open');
  const one = await connect(url);
  assert.equal(one.first.online, 1);
  const two = await connect(url, { level: '2' });
  assert.equal(two.first.online, 2);
  assert.equal(two.first.players.length, 1);
  assert.equal((await connect(url, { skin: 'unknown' })).first.type, 'error');
  const seen = await receive(one.ws, p => p.online === 2);
  assert.deepEqual(seen.players.map(p => p.id), [one.first.id]);
  two.ws.close();
  await receive(one.ws, p => p.online === 1);
  idle.close();
});

test('rooms use a short explicit game nickname and never infer it from Telegram data', async t => {
  const url = await serve(t);
  const initData = new URLSearchParams({ user: '{"username":"PrivateProfile","first_name":"PrivateName"}' }).toString();
  const one = await connect(url, { initData, name: '  Мяу\u202e\u0000   Кот  ' });
  const two = await connect(url, { initData });
  assert.deepEqual(two.first.players.map(p => p.name), ['Мяу Кот', 'Игрок 2']);
  assert.doesNotMatch(JSON.stringify(two.first), /PrivateProfile|PrivateName/);
  one.send({ type: 'name', name: '123456789012345⭐zzz' });
  const changed = await receive(two.ws, p => p.players[0].name !== 'Мяу Кот');
  assert.equal(changed.players[0].name, '123456789012345⭐');
  one.send({ type: 'name', name: ' \u2067 ' });
  await receive(two.ws, p => p.players[0].name === 'Игрок 1');
});

test('room records actual arrival order without stopping peers and retains a departing winner', async t => {
  const url = await serve(t);
  const { id: level } = await (await publish(url, { ...sample, platforms: [
    { x: 0, y: 0, z: 0, w: 3, d: 2, type: 'start' },
    { x: 6, y: 0, z: 0, w: 3, d: 2, type: 'normal' },
    { x: 0, y: 0, z: -2, w: 3, d: 2, type: 'finish' },
  ] })).json();
  const one = await connect(url, { level, name: 'Лис', skin: 'rabbit' });
  const two = await connect(url, { level, name: 'Соня' });
  const run = { type: 'input', x: 0, z: -1, seq: 1 };
  two.send({ ...run, ability: true });
  const first = await receive(one.ws, p => p.players[1].state.finished);
  const winner = { id: two.first.id, name: 'Соня', skin: 'cat' };
  assert.deepEqual(first.finishers, [winner]);
  assert.equal(first.players[0].state.finished, false);
  assert.equal(first.players[0].state.paused, false);
  one.send(run);
  const both = await receive(one.ws, p => p.players[0].state.finished);
  assert.ok(both.players[0].state.elapsed < both.players[1].state.elapsed);
  assert.deepEqual(both.finishers, [winner, { id: one.first.id, name: 'Лис', skin: 'rabbit' }]);
  two.ws.close();
  const left = await receive(one.ws, p => p.players.length === 1);
  assert.deepEqual(left.finishers, both.finishers);
  one.send({ type: 'reset' });
  const restarted = await receive(one.ws, p => !p.players[0].state.started);
  assert.deepEqual(restarted.finishers, [winner]);
  assert.deepEqual((await connect(url, { level })).first.finishers, [winner]);
  assert.deepEqual((await connect(url, { level, room: 'FRESH' })).first.finishers, []);
});

test('skin choices are visible to peers on join and can change without resetting a player', async t => {
  const url = await serve(t);
  const one = await connect(url);
  assert.equal(one.first.players[0].skin, 'cat');
  const two = await connect(url, { skin: 'human' });
  const peer = packet => packet.players.find(p => p.id === two.first.id);
  assert.equal(peer(two.first).skin, 'human');
  two.send({ type: 'input', x: 0, z: 0, jump: true, seq: 1 });
  await receive(one.ws, p => peer(p)?.state.started);
  two.send({ type: 'skin', skin: 'rabbit' });
  const changed = await receive(one.ws, p => peer(p)?.skin === 'rabbit');
  assert.ok(peer(changed).state.elapsed > 0);
  assert.equal(changed.players[0].skin, 'cat');
  two.send({ type: 'skin', skin: ['cat'] });
  await receive(two.ws, p => p.type === 'error');
});

test('peers see independent cat and glider powers, cleared by switching skins or pausing', async t => {
  const url = await serve(t);
  const cat = await connect(url, { skin: 'cat' });
  const human = await connect(url, { skin: 'human' });
  const runner = (packet, client) => packet.players.find(p => p.id === client.first.id);
  const input = { type: 'input', x: 0, z: 0, jump: true, ability: true, seq: 1 };
  cat.send(input);
  human.send(input);
  const active = await receive(human.ws, p => p.players.every(player => player.ack === 1));
  const slow = runner(active, cat).state;
  const flying = runner(active, human).state;
  assert.ok(slow.slow && !slow.gliding && slow.y > 0 && slow.z === 0);
  assert.ok(flying.gliding && !flying.slow && flying.y > 0 && flying.z < 0);

  cat.send({ type: 'skin', skin: 'human' });
  human.send({ type: 'pause', paused: true });
  const cleared = await receive(cat.ws, p =>
    runner(p, cat).skin === 'human' && runner(p, human).state.paused);
  for (const { state } of cleared.players) {
    assert.equal(state.gliding, false);
    assert.equal(state.slow, false);
  }
  human.send({ type: 'pause', paused: false });
  const resumed = await receive(cat.ws, p => !runner(p, human).state.paused);
  assert.equal(runner(resumed, human).state.gliding, false);
});

test('three rapid rabbit taps are all simulated before the final acknowledgement', async t => {
  const url = await serve(t);
  const rabbit = await connect(url, { skin: 'rabbit' });
  const peer = await connect(url);
  for (let seq = 1; seq <= 6; seq++) {
    rabbit.send({ type: 'input', x: 0, z: 0, seq, jump: seq % 2 === 1 });
  }
  const runner = packet => packet.players.find(p => p.id === rabbit.first.id);
  const result = await receive(peer.ws, p => runner(p).ack === 6);
  const { state } = runner(result);
  assert.ok(state.airJumpUsed && state.thirdJumpUsed && !state.grounded && state.vy > 0);
});

test('server distinguishes an impulse from the physical state of the jump button', async t => {
  const url=await serve(t);
  const tap=await connect(url),hold=await connect(url);
  for (const c of [tap,hold]) {
    const down=c===hold;
    c.send({type:'input',x:0,z:0,seq:1,jump:true,jumpDown:down});
    c.send({type:'input',x:0,z:0,seq:2,jump:false,jumpDown:down});
  }
  const frame=await receive(hold.ws,p=>p.players.every(player=>player.ack>=2&&player.state.elapsed>.23));
  const state=c=>frame.players.find(player=>player.id===c.first.id).state;
  assert.ok(state(tap).y<1.1&&state(hold).y>1.5);
  assert.ok(!state(hold).airJumpUsed);
  hold.send({type:'input',x:0,z:0,seq:3,jumpDown:1});
  const bad=await receive(hold.ws,p=>p.type==='error'||p.players.some(player=>player.ack===3));
  assert.equal(bad.type,'error');
});

test('ability input must be a boolean', async t => {
  const url = await serve(t);
  for (const ability of [1, 'true', null]) {
    const { ws, send } = await connect(url);
    send({ type: 'input', x: 0, z: 0, seq: 1, ability });
    const packet = await receive(ws, p => p.type === 'error' || p.players.some(player => player.ack === 1));
    assert.equal(packet.type, 'error');
  }
});

test('repeated held input is one jump, while two fast taps both reach the simulation', async t => {
  const url = await serve(t);
  const { ws, send } = await connect(url);
  const input = (seq, jump) => send({ type: 'input', x: 0, z: 0, seq, jump });
  input(1, true);
  await receive(ws, p => p.players[0].ack === 1);
  input(2, true);
  const held = await receive(ws, p => p.players[0].ack === 2);
  assert.equal(held.players[0].state.airJumpUsed, false);
  send({ type: 'reset' });
  input(3, true);
  input(4, false);
  input(5, true);
  input(6, false);
  const double = await receive(ws, p => p.players[0].ack === 6);
  assert.equal(double.players[0].state.airJumpUsed, true);
});

test('pause freezes only its sender, discards paused input and clears on reset', async t => {
  const url = await serve(t);
  const one = await connect(url);
  const two = await connect(url);
  const player = p => p.players.find(m => m.id === one.first.id);
  const peer = p => p.players.find(m => m.id === two.first.id);
  one.send({ type: 'input', x: 0, z: 0, jump: true, seq: 1 });
  two.send({ type: 'input', x: 0, z: 0, jump: true, seq: 1 });
  await receive(one.ws, p => player(p).state.y > 0 && peer(p)?.state.y > 0);
  one.send({ type: 'pause', paused: true });
  const paused = await receive(two.ws, p => !player(p) || player(p).state.paused);
  assert.ok(player(paused)?.state.paused, 'Pausing must keep the player in the room');
  one.send({ type: 'input', x: 1, z: 0, jump: true, seq: 2 });
  const later = await receive(two.ws, p => player(p).ack === 2);
  assert.deepEqual(player(later).state, player(paused).state);
  assert.ok(peer(later).state.elapsed > peer(paused).state.elapsed);
  one.send({ type: 'pause', paused: false });
  const resumed = await receive(two.ws, p => !player(p).state.paused);
  assert.ok(player(resumed).state.elapsed > player(paused).state.elapsed);
  assert.equal(player(resumed).state.airJumpUsed, false);
  assert.equal(player(resumed).state.x, 0);
  one.send({ type: 'pause', paused: true });
  one.send({ type: 'reset' });
  const reset = await receive(two.ws, p => !player(p).state.started);
  assert.equal(player(reset).state.paused, false);
  one.send({ type: 'pause', paused: 'false' });
  await receive(one.ws, p => p.type === 'error');
});

test('OPEN creates joinable shards, caps them at eight and isolates levels and named rooms', async t => {
  const url = await serve(t);
  const group = [];
  for (let i = 0; i < 9; i++) group.push(await connect(url));
  const full = group[7].first;
  assert.equal(full.room, group[0].first.room);
  assert.equal(full.players.length, 8);
  assert.equal(new Set(full.players.map(p => p.color)).size, 8);
  const overflow = group[8].first;
  assert.equal(overflow.players.length, 1);
  assert.match(overflow.room, /^[A-Z0-9]{4,10}$/);
  assert.notEqual(overflow.room, full.room);
  assert.equal((await connect(url, { room: full.room })).first.type, 'error');
  group[0].ws.close();
  await receive(group[1].ws, p => p.players.length === 7);
  const invited = await connect(url, { room: overflow.room });
  assert.deepEqual(invited.first.players.map(p => p.id), [overflow.id, invited.first.id]);
  const reconnect = await connect(url, { preferredRoom: overflow.room });
  assert.equal(reconnect.first.room, overflow.room);
  for (const options of [{ room: full.room, level: '2' }, { room: 'TEST' }]) {
    assert.equal((await connect(url, options)).first.players.length, 1);
  }
});

test('automatic reconnect falls back to public matchmaking and never joins a private room', async t => {
  const url = await serve(t);
  const alone = await connect(url);
  alone.ws.close();
  await once(alone.ws, 'close');
  const again = await connect(url, { preferredRoom: alone.first.room });
  assert.equal((await connect(url)).first.room, again.first.room);
  await connect(url, { room: 'PRIVATE' });
  assert.equal((await connect(url, { preferredRoom: 'PRIVATE' })).first.room, again.first.room);
});

test('malformed joins and forged coordinates cannot alter another player', async t => {
  const url = await serve(t);
  for (const request of [{ level: '0' }, { level: '1234567890' }, { room: 'AB' }, { room: {} }]) {
    assert.equal((await connect(url, request)).first.type, 'error');
  }
  const victim = await connect(url);
  const other = await connect(url);
  other.send({ type: 'input', id: victim.first.id, x: 'NaN', z: 1, jump: false });
  assert.equal((await receive(other.ws, p => p.type === 'error')).type, 'error');
  const packet = await receive(victim.ws, p => p.players.length === 1);
  assert.equal(packet.players[0].state.x, victim.first.players[0].state.x);
});

const token = '12345:fake-test-token';
function sign(secondsAgo = 0) {
  const auth_date = Math.floor(Date.now() / 1000) - secondsAgo;
  const user = '{"id":654321234,"first_name":"PrivateName"}';
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  const hash = createHmac('sha256', secret)
    .update('auth_date=' + auth_date + '\nquery_id=test\nuser=' + user).digest('hex');
  return new URLSearchParams({ user, query_id: 'test', hash, auth_date }).toString();
}

test('Telegram signatures protect both publish and play without exposing private identity', async t => {
  const url = await serve(t, { botToken: token, requireTelegram: true });
  const valid = sign();
  for (const initData of ['', valid.replace('test', 'tampered'), sign(172800), valid + '&user=other']) {
    assert.equal((await publish(url, sample, initData)).status, 401);
    assert.equal((await connect(url, { initData })).first.type, 'error');
  }
  assert.ok((await publish(url, sample, valid)).ok);
  const player = await connect(url, { initData: valid });
  assert.equal(player.first.type, 'welcome');
  assert.doesNotMatch(JSON.stringify(player.first), /PrivateName|654321234/);
});

test('browser guests can join by default but forged Telegram data is rejected', async t => {
  const url = await serve(t, { botToken: token });
  assert.equal((await connect(url)).first.type, 'welcome');
  assert.equal((await connect(url, { initData: 'fake' })).first.type, 'error');
});

test('publication limits use the nearest proxy address only in trusted mode', async t => {
  for (const trustProxy of [false, true]) {
    const url = await serve(t, { trustProxy });
    const post = async forwarded => {
      const res = await publish(url, sample, '', { 'x-forwarded-for': forwarded });
      await res.text();
      return res.status;
    };
    for (let i = 0; i < 60; i++) assert.equal(await post('192.0.2.1'), 201);
    assert.equal(await post('203.0.113.7, 192.0.2.1'), 429);
    assert.equal(await post('192.0.2.2'), trustProxy ? 201 : 429);
  }
});
