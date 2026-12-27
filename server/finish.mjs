// The order of server physics steps determines arrivals. Individual timers can
// start late or pause, and several crossings can occur between broadcasts.
export function updateFinish(room, member, capacity) {
  const { id, name, skin, state } = member.player;
  const arrived = state.finished || state.laps > 0;
  if (arrived === !!member.finish) return;
  if (!arrived) {
    room.finishers.splice(room.finishers.indexOf(member.finish), 1);
    member.finish = null;
    return;
  }
  member.finish = { id, name, skin };
  room.finishers.push(member.finish);

  // The winner can advance while friends are still running. Keep that row,
  // and bound history even in a long-lived matchmaking room with many guests.
  if (room.finishers.length > capacity) {
    const active = new Set(Array.from(room.members.values(), m => m.finish));
    const stale = room.finishers.findLastIndex((row, i) => i > 0 && !active.has(row));
    if (stale !== -1) room.finishers.splice(stale, 1);
  }
}
