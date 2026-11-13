import { PeerRoomTransport } from '../../online/peer-room-transport.mjs';
import roomSource from '../../online/room-engine.cjs?raw';
import gameSource from '../../miniprogram/utils/game-engine.js?raw';
import prompts from '../../miniprogram/utils/wheel-prompts.js?raw';
import words from '../../miniprogram/utils/drawing-words.js?raw';
import { loadModule } from '../../preview/wxml-adapter';
const E = loadModule(gameSource, { './wheel-prompts': loadModule(prompts) });
const engine = loadModule(roomSource, { '../miniprogram/utils/game-engine': E, '../miniprogram/utils/drawing-words': loadModule(words) });
const output = document.querySelector('#results'), button = document.querySelector('#run');
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const log = text => { output.textContent += text + '\n'; };
button.onclick = async () => {
  button.disabled = true; output.textContent = ''; let room;
  const clients = Array.from({ length: 4 }, () => new PeerRoomTransport({ engine })), sessions = [];
  const action = async (index, type, data = {}, expected = 200) => {
    const body = { type, data: { ...(room?.game ? { gameId: room.game.id, instance: room.game.instance, round: room.game.round } : {}), ...data }, requestId: crypto.randomUUID() };
    for (let retry = 0; ; retry++) {
      try { const result = await clients[index].request(`/rooms/${sessions[index].code}/actions`, { method: 'POST', body, session: sessions[index] }); assert(expected === 200, '本应被拒绝的操作成功'); if (result.room) room = result.room; return result; }
      catch (error) { if (error.status === 429 && retry < 3) { await delay(1100); continue; } if (error.status === expected) return; throw error; }
    }
  };
  const state = async index => { room = (await clients[index].request(`/rooms/${sessions[index].code}/state`, { session: sessions[index] })).room; return room; };
  try {
    const first = await clients[0].create('验收房主'); sessions.push(first.session); room = first.room; log('通过：房主连接公共信令服务，房间 ' + room.code);
    for (let i = 1; i < 4; i++) { const joined = await clients[i].request(`/rooms/${room.code}/join`, { method: 'POST', body: { name: '验收朋友' + i } }); sessions.push(joined.session); room = joined.room; log('通过：第 ' + (i + 1) + ' 位独立连接加入'); }
    for (const game of engine.GAMES) {
      if (room.status === 'playing') await action(0, 'lobby');
      await action(0, 'select', { gameId: game.id });
      for (let i = 1; i < 4; i++) await action(i, 'ready', { ready: true });
      await action(0, 'start'); assert(room.game.id === game.id, '开局类型不一致');
      if (game.id === 'dice') {
        await action(0, 'dice.roll'); await state(1); assert(room.game.ownDice === null && room.game.results === undefined, '骰子保密失败');
        for (let i = 0; i < 4; i++) { if (i) await action(i, 'dice.roll'); await action(i, 'dice.ready'); }
        assert(room.game.phase === 'result' && room.game.results.length === 4, '统一开盅失败');
      }
      if (game.id === 'truth') { await action(1, 'truth.draw', { kind: 'truth' }, 403); await action(0, 'truth.draw', { kind: 'truth' }); assert(room.game.prompt, '题目缺失'); await action(0, 'truth.next'); assert(room.game.currentId === sessions[1].playerId, '回合没有推进'); }
      if (game.id === 'promptwheel' || game.id === 'wheel') {
        if (game.id === 'promptwheel') await action(0, 'wheel.filter', { filter: 'today' });
        await action(0, 'wheel.spin', { filter: 'today' }); assert(room.game.result === null, '提前泄漏结果'); await delay(2100); await state(1); assert(room.game.result, '没有转盘结果');
        if (game.id === 'promptwheel') { await action(1, 'wheel.match', { promptId: room.game.result.id, matches: true }); await state(0); assert(room.game.matches[sessions[1].playerId], '举手未同步'); }
      }
      if (game.id === 'king') { let king; for (let i = 0; i < 4; i++) { await state(i); if (room.game.ownSecret === 'KING') king = i; assert(!room.game.roles, '国王身份泄漏'); await action(i, 'secret.ack'); } await action(king, 'king.command'); assert(room.game.command, '国王指令缺失'); }
      if (game.id === 'seven') { await action(0, 'seven.answer', { pass: false }); assert(room.game.number === 2 && room.game.currentId === sessions[1].playerId, '报数回合错误'); }
      if (game.id === 'undercover') { const items = []; for (let i = 0; i < 4; i++) { await state(i); items.push({ i, word: room.game.ownWord }); assert(!room.game.revealed, '卧底身份提前泄漏'); await action(i, 'secret.ack'); } const spy = items.find(x => items.filter(y => y.word === x.word).length === 1).i; for (let i = 0; i < 4; i++) await action(i, 'undercover.vote', { targetId: sessions[spy].playerId }); assert(room.game.victory === 'civilian', '卧底结算失败'); }
      if (game.id === 'draw') { await state(0); const word = room.game.word; await state(1); assert(room.game.word === undefined, '画题泄漏'); await action(0, 'draw.start'); await action(0, 'draw.stroke', { strokeId: crypto.randomUUID(), color: '#182016', width: 5, points: [[.1,.1],[.8,.8]] }); await state(1); assert(room.game.strokes.length === 1, '画板没有同步'); await action(1, 'draw.guess', { answer: word }); assert(room.game.phase === 'result' && room.players[0].score === 1 && room.players[1].score === 1, '猜词计分失败'); }
      if (game.id === 'shark') { assert(room.game.trap === undefined, '机关泄漏'); for (let tooth = 0; tooth < 12 && room.game.phase !== 'result'; tooth++) await action(sessions.findIndex(s => s.playerId === room.game.currentId), 'shark.press', { tooth }); assert(room.game.loserId, '鲨鱼没有结算'); }
      if (game.id === 'finger') { for (let i = 0; i < 16 && !room.game.winnerId; i++) { await Promise.all([0, 1].map(index => action(index, 'finger.hold', { holding: true }))); await delay(400); await state(0); } assert([sessions[0].playerId, sessions[1].playerId].includes(room.game.winnerId), '指尖轮盘没有选中按住的人'); }
      log('通过：' + game.name);
    }
    log('全部通过：10 款游戏、4 个实际 WebRTC 数据连接。');
  } catch (error) { log('失败：' + error.message); }
  finally {
    if (sessions[0]) { try { await action(0, 'leave'); await delay(200); } catch {} }
    for (const client of clients) client.close(); button.disabled = false;
  }
};
