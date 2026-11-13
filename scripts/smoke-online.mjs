// End-to-end API acceptance with independent synthetic players; credentials stay in memory.
import assert from 'node:assert/strict';
const base = process.argv[2];
if (!base || !/^https?:\/\//.test(base)) throw new Error('用法：node scripts/smoke-online.mjs http://localhost:8787');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let room, sessions = [];
async function request(path, data, session, expected = 200) {
  const body = data ? JSON.stringify(data) : undefined;
  for (let retry = 0; ; retry++) {
    const response = await fetch(base.replace(/\/$/, '') + '/api' + path, {
      method: data ? 'POST' : 'GET', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(session ? { Authorization: 'Bearer ' + session.token, 'X-Player-ID': session.playerId } : {}) },
      ...(body ? { body } : {}), signal: AbortSignal.timeout(20000)
    });
    let result; try { result = await response.json(); } catch { throw new Error(`接口返回了非 JSON 内容（${response.status}）`); }
    if (response.status === 429 && retry < 3) { await delay(1100); continue; }
    assert.equal(response.status, expected, result.error || path);
    if (result.room) room = result.room; return result;
  }
}
async function action(session, type, data = {}, expected = 200) {
  return request(`/rooms/${session.code}/actions`, { type, data: { ...(room?.game ? { gameId: room.game.id, instance: room.game.instance, round: room.game.round } : {}), ...data }, requestId: crypto.randomUUID() }, session, expected);
}
async function state(session) { return (await request(`/rooms/${session.code}/state`, null, session)).room; }
async function resultAfterSpin() {
  for (let i = 0; i < 12; i++) { await delay(400); await state(sessions[0]); if (room.game.result) return; }
  throw new Error('转盘未在预期时间揭晓');
}
try {
  const health = await request('/health'); assert.equal(health.games.length, 10);
  const first = await request('/rooms', { name: '验收房主' + String(Date.now()).slice(-4) }, null, 201); sessions.push(first.session);
  for (let i = 1; i < 4; i++) sessions.push((await request(`/rooms/${first.session.code}/join`, { name: '验收朋友' + i })).session);
  const h = sessions[0];
  for (const game of health.games) {
    if (room.status === 'playing') await action(h, 'lobby');
    await action(h, 'select', { gameId: game.id });
    for (const s of sessions.slice(1)) await action(s, 'ready', { ready: true });
    await action(h, 'start'); assert.equal(room.game.id, game.id);
    if (game.id === 'dice') {
      await action(h, 'dice.roll'); await state(sessions[1]); assert.equal(room.game.ownDice, null); assert.equal(room.game.results, undefined);
      for (const [index, s] of sessions.entries()) { if (index) await action(s, 'dice.roll'); await action(s, 'dice.ready'); }
      assert.equal(room.game.results.length, 4); assert.equal(room.game.phase, 'result');
    }
    if (game.id === 'truth') {
      await action(sessions[1], 'truth.draw', { kind: 'truth' }, 403);
      await action(h, 'truth.draw', { kind: 'truth' }); assert.ok(room.game.prompt); await action(h, 'truth.next'); assert.equal(room.game.currentId, sessions[1].playerId);
    }
    if (game.id === 'promptwheel') {
      await action(h, 'wheel.filter', { filter: 'today' }); assert.ok(room.game.candidates.every(p => p.category === 'today'));
      await action(h, 'wheel.spin', { filter: 'today' }); assert.equal(room.game.result, null); await resultAfterSpin();
      const id = room.game.result.id; await action(sessions[1], 'wheel.match', { promptId: id, matches: true }); await state(h); assert.equal(room.game.matches[sessions[1].playerId], true);
    }
    if (game.id === 'wheel') { await action(h, 'wheel.spin'); await resultAfterSpin(); assert.ok(sessions.some(s => s.playerId === room.game.result)); }
    if (game.id === 'king') {
      let king;
      for (const s of sessions) { await state(s); if (room.game.ownSecret === 'KING') king = s; assert.equal(room.game.roles, undefined); await action(s, 'secret.ack'); }
      assert.equal(room.game.kingId, king.playerId); await action(king, 'king.command'); assert.ok(room.game.command);
    }
    if (game.id === 'seven') { await action(h, 'seven.answer', { pass: false }); assert.equal(room.game.number, 2); assert.equal(room.game.currentId, sessions[1].playerId); }
    if (game.id === 'undercover') {
      const words = [];
      for (const s of sessions) { await state(s); words.push({ session: s, word: room.game.ownWord }); assert.equal(room.game.revealed, undefined); await action(s, 'secret.ack'); }
      const spy = words.find(w => words.filter(x => x.word === w.word).length === 1).session;
      for (const s of sessions) await action(s, 'undercover.vote', { targetId: spy.playerId });
      assert.equal(room.game.victory, 'civilian'); assert.equal(room.game.revealed.length, 4);
    }
    if (game.id === 'draw') {
      await state(h); const answer = room.game.word; await state(sessions[1]); assert.equal(room.game.word, undefined);
      await action(h, 'draw.start'); await action(h, 'draw.stroke', { strokeId: crypto.randomUUID(), color: '#182016', width: 5, points: [[.1,.1],[.7,.8]] });
      await state(sessions[1]); assert.equal(room.game.strokes.length, 1); await action(sessions[1], 'draw.guess', { answer });
      assert.equal(room.game.phase, 'result'); assert.equal(room.players.find(p => p.id === h.playerId).score, 1);
    }
    if (game.id === 'shark') {
      assert.equal(room.game.trap, undefined);
      for (let tooth = 0; tooth < 12 && room.game.phase !== 'result'; tooth++) { const s = sessions.find(s => s.playerId === room.game.currentId); await action(s, 'shark.press', { tooth }); }
      assert.equal(room.game.phase, 'result'); assert.ok(room.game.loserId);
    }
    if (game.id === 'finger') {
      for (let i = 0; i < 16 && !room.game.winnerId; i++) {
        await Promise.all(sessions.slice(0, 2).map(s => action(s, 'finger.hold', { holding: true })));
        await delay(400); await state(h);
      }
      assert.ok(sessions.slice(0, 2).some(s => s.playerId === room.game.winnerId));
    }
    console.log(`通过：${game.name}`);
  }
  console.log('实际联机接口验收通过：10 款游戏，4 位独立玩家。');
} finally {
  for (const s of [...sessions].reverse()) { try { await action(s, 'leave'); } catch {} }
}
