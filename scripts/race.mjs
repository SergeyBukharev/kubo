// Optional real-time check: node scripts/race.mjs
import assert from 'node:assert/strict';
import { on, once } from 'node:events';
import WebSocket from 'ws';
import { levels } from '../public/levels.js';
import { startServer } from '../server.mjs';

async function race(url, levelId) {
  const signal = AbortSignal.timeout(45_000);
  const response = await fetch(url + '/api/levels/' + levelId, { signal });
  assert.ok(response.ok, 'Cannot load level ' + levelId);
  const { level } = await response.json();
  const ws = new WebSocket(url.replace('http:', 'ws:') + '/ws', { origin: url });
  const send = packet => ws.send(JSON.stringify(packet));
  let id, seq = 0, next = 1;
  try {
    await once(ws, 'open', { signal });
    const messages = on(ws, 'message', { signal, close: ['close'] });
    send({ type: 'join', level: levelId, room: 'OPEN', initData: '' });
    for await (const [bytes] of messages) {
      const packet = JSON.parse(bytes);
      if (packet.type === 'error') throw new Error(packet.error);
      if (packet.type === 'welcome') {
        assert.equal(packet.level, levelId);
        id = packet.id;
      } else assert.equal(packet.type, 'state');

      const { state, ack } = packet.players.find(player => player.id === id);
      assert.equal(state.falls, 0, level.name + ' missed platform ' + next);
      if (state.finished) {
        assert.ok(ack > 0 && ack <= seq);
        assert.equal(state.ground, level.platforms.length - 1);
        console.log(`${level.name} — ${state.elapsed.toFixed(2)} с, колец ${state.coins.length}, падений ${state.falls}, подтверждено команд ${ack}`);
        return;
      }

      // A spring launches the player within one tick, so no grounded snapshot is sent.
      if (state.grounded) next = state.ground + 1;
      else if (level.platforms[next].type === 'spring' && state.vy > 11) next++;
      const target = level.platforms[next];
      const dx = target.x - state.x, dz = target.z - state.z;
      const distance = Math.hypot(dx, dz);
      const scale = Math.max(1.15, distance);
      send({
        type: 'input', seq: ++seq, x: dx / scale, z: dz / scale,
        jump: state.grounded && distance < 6.25,
      });
    }
    throw new Error(level.name + ' disconnected before the finish');
  } finally {
    ws.close();
  }
}

const server = await startServer({
  host: '127.0.0.1', port: 0, dbPath: ':memory:',
  botToken: '', botUsername: '', requireTelegram: false, trustProxy: false,
});
try {
  await Promise.all(levels.map((_, i) => race(server.url, String(i + 1))));
} finally {
  await server.close();
}
