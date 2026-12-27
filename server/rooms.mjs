import { randomBytes } from 'node:crypto';
import { WebSocket, WebSocketServer } from 'ws';
import { TICK, clearAbility, createPlayer, resetPlayer, respawn, sameWebPoint, stepPlayer } from '../public/physics.js';
import { playableLevel } from '../public/levels.js';
import { resetParkour } from '../public/parkour.js';
import { cleanNickname } from '../public/nickname.js';
import { updateFinish } from './finish.mjs';

const CAPACITY = 8;
const SKINS = new Set(['cat', 'human', 'rabbit', 'spider']);
const idle = seq => ({ x: 0, z: 0, jump: false, jumpDown: false, held: false, presses: 0, seq,
  ability: false, web: false, webDown: false, pressAim: null, aim: 0 });

function canUpgrade(req) {
  if (req.url !== '/ws') return false;
  const { origin, host } = req.headers;
  return !origin || origin === 'http://' + host || origin === 'https://' + host;
}

function reject(ws, error) {
  ws.send(JSON.stringify({ type: 'error', error }));
  ws.close(1008);
}

function snapshot(room, online) {
  const players = Array.from(room.members.values(), member => member.player);
  return { serverTime: Date.now(), room: room.code, online, players, finishers: room.finishers };
}

function addPlayer(ws, room, skin, online, name) {
  const taken = new Set(Array.from(room.members.values(), m => m.player.color));
  let color = 0;
  while (taken.has(color)) color++;
  const player = {
    id: randomBytes(8).toString('hex'), name: cleanNickname(name) || 'Игрок ' + (color + 1), color, skin,
    state: createPlayer(room.level), ack: 0,
  };
  const member = { player, input: idle(0), lastInput: 0 };
  room.members.set(ws, member);
  ws.send(JSON.stringify({
    type: 'welcome', id: player.id, level: room.levelId, ...snapshot(room, online),
  }));
  return member;
}

function control(ws, member, room, data) {
  const { player, input } = member;
  const { level } = room;
  if (data.type === 'name') {
    player.name = cleanNickname(data.name) || 'Игрок ' + (player.color + 1);
    if (member.finish) member.finish.name = player.name;
    return;
  }
  if (data.type === 'skin') {
    if (level.training) {
      if (!['dash','spider'].includes(data.skin) || data.skin===player.skin) return;
      resetParkour(player.state);
    } else if (!SKINS.has(data.skin)&&!(level.sphere&&data.skin==='dash')) return reject(ws, 'Неизвестный персонаж.');
    if (player.skin === data.skin) return;
    player.skin = data.skin;
    if(level.sphere)resetParkour(player.state);
    member.input = idle(input.seq);
    clearAbility(player.state);
    return;
  }
  if (data.type === 'pause') {
    if (typeof data.paused !== 'boolean') return reject(ws, 'Некорректная команда паузы.');
    if (player.state.paused !== data.paused) {
      member.input = idle(input.seq);
      player.state.paused = data.paused;
      clearAbility(player.state);
    }
    return;
  }
  if (data.type === 'reset' || data.type === 'respawn') {
    member.input = idle(input.seq);
    if (data.type === 'reset') resetPlayer(player.state, level);
    else respawn(player.state, level);
    updateFinish(room, member, CAPACITY);
    return;
  }
  const { x, z, jump = false, jumpDown = true, web = false, ability = false, aim = player.state.yaw, seq = input.seq } = data;
  if (data.type !== 'input' || !Number.isFinite(x) || !Number.isFinite(z) ||
      typeof ability !== 'boolean' || typeof web !== 'boolean' || !Number.isFinite(aim) ||
      typeof jump !== 'boolean' || typeof jumpDown !== 'boolean' || !Number.isSafeInteger(seq) || seq < 0) {
    return reject(ws, 'Некорректная команда.');
  }
  input.seq = seq;
  if (player.state.paused || player.state.finished) return;
  input.x = Math.max(-1, Math.min(1, x));
  input.z = Math.max(-1, Math.min(1, z));
  // Preserve both presses if a double tap arrives between physics steps.
  input.ability = ability;
  // Legacy clients only send jump impulses, which use the original full arc.
  input.jumpDown = jumpDown;
  if (jump && !input.held) input.presses = Math.min(player.skin === 'rabbit' ? 3 : 2, input.presses + 1);
  input.held = jump;
  // Remember the original aim even if a short tap ends before the next tick.
  input.aim = aim;
  if (web && player.skin === 'spider') {
    if (!input.webDown || !sameWebPoint(data.point, input.point)) input.pressAim = aim;
    // Keep this world-space hit through a release packet before the next tick.
    input.point = data.point;
  }
  input.webDown = web && player.skin === 'spider';
  member.lastInput = performance.now();
}

export function attachRooms(http, getLevel, verify) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 16384 });
  const rooms = new Map();
  let online = 0;

  function findRoom(levelId, code, level, preferredRoom) {
    const automatic = code === 'OPEN';
    if (automatic) {
      if (typeof preferredRoom === 'string' && /^[A-Z0-9]{4,10}$/.test(preferredRoom)) {
        const previous = rooms.get(levelId + ':' + preferredRoom);
        if (previous?.automatic && previous.members.size < CAPACITY) return previous;
      }
      for (const room of rooms.values()) {
        if (room.automatic && room.levelId === levelId && room.members.size < CAPACITY) return room;
      }
      // The matchmaking alias is never an invitation code, including for the first room.
      do { code = randomBytes(4).toString('hex').toUpperCase(); }
      while (rooms.has(levelId + ':' + code));
    }
    const key = levelId + ':' + code;
    if (!rooms.has(key)) {
      rooms.set(key, { key, code, levelId, level, automatic, members: new Map(), finishers: [] });
    }
    return rooms.get(key);
  }

  function connect(ws) {
    let room, member;
    let count = 0, rateStart = performance.now();
    const deadline = setTimeout(() => ws.terminate(), 8000);
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => {
      clearTimeout(deadline);
      if (room?.members.delete(ws)) {
        online--;
        if (!room.members.size) rooms.delete(room.key);
      }
    });
    ws.on('message', (bytes, binary) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const now = performance.now();
      if (now - rateStart >= 1000) {
        rateStart = now;
        count = 0;
      }
      if (++count > 150) return reject(ws, 'Слишком много команд.');
      let packet;
      try { if (!binary) packet = JSON.parse(bytes.toString()); }
      catch { return reject(ws, 'Некорректный JSON.'); }
      if (!packet || typeof packet !== 'object') return reject(ws, 'Неизвестное сообщение.');
      if (member) return control(ws, member, room, packet);
      const { type, room: code = 'OPEN', level: id, initData, skin = 'cat' } = packet;
      if (type !== 'join' || typeof code !== 'string' || !/^[A-Z0-9]{4,10}$/.test(code)) {
        return reject(ws, 'Проверьте код комнаты.');
      }
      if (!verify(initData)) return reject(ws, 'Откройте игру заново в Telegram.');
      if (id !== '4' && !(id==='5'&&skin==='dash') && !SKINS.has(skin)) return reject(ws, 'Неизвестный персонаж.');
      let level;
      try { level = getLevel(id); }
      catch { return reject(ws, 'Не удалось загрузить карту.'); }
      if (!level) return reject(ws, 'Карта не найдена.');
      room = findRoom(id, code, playableLevel(level), packet.preferredRoom);
      if (room.members.size >= CAPACITY) return reject(ws, 'В комнате уже 8 игроков.');
      clearTimeout(deadline);
      online++;
      member = addPlayer(ws, room, level.training && skin !== 'spider' ? 'dash' : skin, online, packet.name);
    });
  }

  http.on('upgrade', (req, socket, head) => {
    if (!canUpgrade(req) || sockets.clients.size >= 256) return socket.destroy();
    sockets.handleUpgrade(req, socket, head, connect);
  });

  const heartbeat = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!ws.alive) ws.terminate();
      else {
        ws.alive = false;
        ws.ping();
      }
    }
  }, 15000);

  let previous = performance.now(), pending = 0, frame = 0;
  const clock = setInterval(() => {
    const now = performance.now();
    // Limit catch-up work after a stall and send only the newest snapshot.
    pending += Math.min(0.2, (now - previous) / 1000);
    previous = now;
    let broadcast = false;
    while (pending >= TICK) {
      pending -= TICK;
      for (const room of rooms.values()) {
        for (const member of room.members.values()) {
          const { player, input } = member;
          if (now - member.lastInput > 1000) {
            input.x = input.z = 0;
            input.webDown = input.ability = input.jumpDown = false;
          }
          // A release tick separates two queued impulses for the shared physics.
          input.jump = input.presses > 0 && !player.state.jumpHeld;
          if (input.jump) input.presses--;
          // Re-aiming fires immediately. Only another press on the same point
          // needs a release tick before the next cast.
          input.web = input.pressAim !== null
            ? !player.state.webHeld || !sameWebPoint(input.point, player.state.webLast)
            : input.webDown;
          if (input.web && input.pressAim !== null) {
            input.aim = input.pressAim;
            input.pressAim = null;
          }
          stepPlayer(player.state, input, room.level, TICK, player.skin);
          updateFinish(room, member, CAPACITY);
          if (!input.presses && input.pressAim === null && input.web === input.webDown) player.ack = input.seq;
        }
      }
      if (++frame % 3 === 0) broadcast = true;
    }
    if (!broadcast) return;
    for (const room of rooms.values()) {
      const bytes = JSON.stringify({ type: 'state', ...snapshot(room, online) });
      for (const ws of room.members.keys()) {
        if (ws.readyState !== WebSocket.OPEN) continue;
        if (ws.bufferedAmount > 131072) ws.terminate();
        else ws.send(bytes);
      }
    }
  }, 1000 * TICK);

  return () => {
    clearInterval(clock);
    clearInterval(heartbeat);
    for (const ws of sockets.clients) ws.terminate();
    sockets.close();
  };
}
