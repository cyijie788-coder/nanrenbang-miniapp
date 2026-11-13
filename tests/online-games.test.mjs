import { test } from 'node:test';
import assert from 'node:assert/strict';
import engine from '../online/room-engine.cjs';
import E from '../miniprogram/utils/game-engine.js';
const NOW = 1_800_000_000_000;
function room(game = 'dice', count = 4) {
  const r = { code: 'ABC234', hostId: 'p0', status: 'lobby', version: 1, expiresAt: NOW + 43200000, selected: game, settings: { diceCount: 5, drawSeconds: 60 }, messages: [], players: Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: `朋友${i}`, ready: true, lastSeen: NOW, score: 0, tokenHash: `secret-${i}` })) };
  engine.apply(r, 'p0', 'start', {}, NOW); return r;
}
function act(r, actor, type, data = {}, now = NOW) { return engine.apply(r, actor, type, { gameId: r.game.id, instance: r.game.instance, round: r.game.round, ...data }, now); }
test('十款游戏都能创建真实联机局，房主与准备状态校验生效', () => {
  for (const g of engine.GAMES) { const r = room(g.id); assert.equal(r.game.id, g.id); assert.equal(r.status, 'playing'); assert.equal(engine.view(r, 'p0', NOW).game.id, g.id); }
  const r = room(); engine.apply(r, 'p0', 'lobby', {}, NOW); r.players[1].ready = false;
  assert.throws(() => engine.apply(r, 'p0', 'start', {}, NOW), /没有准备/);
  assert.throws(() => engine.apply(r, 'p1', 'start', {}, NOW), /房主/);
  r.players.forEach(p => { p.ready = true; }); r.players[1].lastSeen = NOW - 50000;
  assert.throws(() => engine.apply(r, 'p0', 'start', {}, NOW), /掉线/);
});
test('联机骰子只向本人发送点数，全部确认才公开，锁定值保留', () => {
  const r = room(); act(r, 'p0', 'dice.roll');
  const value = r.game.dice.p0.values[0]; act(r, 'p0', 'dice.hold', { index: 0, held: true }); act(r, 'p0', 'dice.roll');
  assert.equal(r.game.dice.p0.values[0], value);
  const other = engine.view(r, 'p1', NOW); assert.equal(other.game.ownDice, null); assert.equal(other.game.results, undefined); assert.equal(other.players[0].tokenHash, undefined);
  for (const p of r.players) { if (p.id !== 'p0') act(r, p.id, 'dice.roll'); act(r, p.id, 'dice.ready'); }
  const result = engine.view(r, 'p1', NOW).game; assert.equal(result.phase, 'result'); assert.equal(result.results.length, 4);
  assert.ok(result.results.every(p => p.values.length === 5 && p.values.every(n => n >= 1 && n <= 6)));
  assert.ok(result.winners.length >= 1);
});
test('旧一局的操作不能落在新一局，轮次变化也拒绝陈旧按钮', () => {
  const r = room(); const instance = r.game.instance; act(r, 'p0', 'again');
  assert.notEqual(r.game.instance, instance);
  assert.throws(() => act(r, 'p0', 'dice.roll', { instance }), /已经变化/);
  const seven = room('seven'); const old = seven.game.round; act(seven, 'p0', 'seven.answer', { pass: false });
  assert.throws(() => act(seven, 'p1', 'seven.answer', { round: old, pass: false }), /已经变化/);
});
test('真心话只允许当前玩家抽题，用完一副前不重复，可跳过并换人', () => {
  const r = room('truth'); const seen = new Set();
  assert.throws(() => act(r, 'p1', 'truth.draw', { kind: 'truth' }), /没轮到/);
  for (let i = 0; i < E.truths.length; i++) { const id = r.players[r.game.turn].id; act(r, id, 'truth.draw', { kind: 'truth' }); assert.ok(!seen.has(r.game.prompt)); seen.add(r.game.prompt); act(r, id, 'truth.next'); }
  assert.equal(seen.size, E.truths.length);
});
test('两种联机转盘由服务器抽取，结果延时揭晓，判定词同局不重复', () => {
  const r = room('promptwheel'); const seen = new Set();
  assert.equal(engine.view(r, 'p1', NOW).game.candidates.length, 8);
  for (let i = 0; i < 20; i++) {
    const now = NOW + i * 3000; act(r, 'p0', 'wheel.spin', { filter: 'all' }, now);
    assert.equal(engine.view(r, 'p1', now).game.result, null);
    const result = engine.view(r, 'p1', now + 2100).game.result; assert.ok(!seen.has(result.id)); seen.add(result.id);
    act(r, 'p1', 'wheel.match', { promptId: result.id, matches: true }, now + 2200); assert.equal(engine.view(r, 'p0', now + 2200).game.matches.p1, true);
  }
  assert.throws(() => act(r, 'p1', 'wheel.spin', { filter: 'all' }, NOW + 100000), /房主/);
  act(r, 'p0', 'wheel.filter', { filter: 'today' }, NOW + 100000);
  assert.ok(engine.view(r, 'p1', NOW + 100000).game.candidates.every(p => p.category === 'today'));
  const wheel = room('wheel'); act(wheel, 'p0', 'wheel.spin'); assert.ok(wheel.players.some(p => p.id === engine.view(wheel, 'p1', NOW + 2100).game.result));
});
test('国王与卧底不把别人的身份或词语广播给客户端', () => {
  const king = room('king');
  for (const p of king.players) {
    const snapshot = engine.view(king, p.id, NOW).game;
    assert.equal(snapshot.ownSecret, king.game.roles.find(r => r.id === p.id).role);
    assert.equal(snapshot.roles, undefined); assert.equal(snapshot.kingId, undefined);
    act(king, p.id, 'secret.ack');
  }
  const kingId = king.game.roles.find(p => p.role === 'KING').id;
  const otherId = king.players.find(p => p.id !== kingId).id;
  assert.throws(() => act(king, otherId, 'king.command'), /国王/);
  act(king, kingId, 'king.command'); assert.ok(king.game.command); act(king, kingId, 'king.next'); assert.equal(king.game.phase, 'secret');
  const undercover = room('undercover', 8);
  assert.equal(undercover.game.roles.filter(r => r.role === 'undercover').length, 2);
  for (const p of undercover.players) { const v = engine.view(undercover, p.id, NOW).game; assert.equal(v.ownWord, undercover.game.roles.find(x => x.id === p.id).word); assert.equal(v.roles, undefined); assert.equal(v.revealed, undefined); }
});
test('卧底每人一票，全部投完才结算，平票继续，找出卧底后才公开身份', () => {
  const r = room('undercover'); r.players.forEach(p => act(r, p.id, 'secret.ack'));
  const spy = r.game.roles.find(p => p.role === 'undercover');
  for (const p of r.players) act(r, p.id, 'undercover.vote', { targetId: spy.id });
  assert.equal(r.game.victory, 'civilian'); assert.equal(engine.view(r, 'p0', NOW).game.revealed.length, 4);
  const tie = room('undercover'); tie.players.forEach(p => act(tie, p.id, 'secret.ack'));
  act(tie, 'p0', 'undercover.vote', { targetId: 'p1' });
  assert.throws(() => act(tie, 'p0', 'undercover.vote', { targetId: 'p2' }), /重复投票/);
  act(tie, 'p1', 'undercover.vote', { targetId: 'p2' }); act(tie, 'p2', 'undercover.vote', { targetId: 'p1' }); act(tie, 'p3', 'undercover.vote', { targetId: 'p2' });
  assert.equal(tie.game.phase, 'vote-result'); assert.equal(tie.game.eliminated, null); act(tie, 'p0', 'undercover.next'); assert.equal(tie.game.phase, 'discussion');
});
test('联机逢七有回合归属、正确推进与错误原因，不允许别人代答', () => {
  const r = room('seven'); assert.throws(() => act(r, 'p1', 'seven.answer', { pass: false }), /没轮到/);
  act(r, 'p0', 'seven.answer', { pass: true }); assert.equal(r.game.phase, 'feedback'); assert.equal(r.game.number, 1);
  act(r, 'p0', 'seven.next'); assert.equal(r.game.number, 2); act(r, 'p1', 'seven.answer', { pass: false }); assert.equal(r.game.number, 3); assert.equal(r.players[1].score, 1);
});
test('鲨鱼机关牙开局固定，轮到的玩家只能按未按过的牙，其他人不知道机关位置', () => {
  const r = room('shark'); const trap = r.game.trap;
  assert.equal(engine.view(r, 'p0', NOW).game.trap, undefined);
  assert.throws(() => act(r, 'p1', 'shark.press', { tooth: trap }), /没轮到/);
  const safe = (trap + 1) % 12; act(r, 'p0', 'shark.press', { tooth: safe }); assert.equal(r.game.trap, trap);
  assert.throws(() => act(r, 'p1', 'shark.press', { tooth: safe }), /尚未按过/);
  act(r, 'p1', 'shark.press', { tooth: trap }); assert.equal(r.game.phase, 'result'); assert.equal(r.game.loserId, 'p1');
});
test('远程指尖轮盘需两人持续按住，掉线租约过期不能被选中，结果由服务器决定', () => {
  const r = room('finger'); act(r, 'p0', 'finger.hold', { holding: true }); act(r, 'p1', 'finger.hold', { holding: true });
  assert.equal(r.game.until, NOW + 3000);
  engine.settle(r, NOW + 2300); assert.equal(r.game.until, 0); assert.equal(r.game.winnerId, null);
  for (let ms = 3000; ms <= 6500; ms += 500) { act(r, 'p0', 'finger.hold', { holding: true }, NOW + ms); if (!r.game.winnerId) act(r, 'p1', 'finger.hold', { holding: true }, NOW + ms); }
  assert.ok(['p0', 'p1'].includes(r.game.winnerId));
});
test('在线画题只给画手，其他人同步笔画与猜词，正确答案仅记分一次', () => {
  const r = room('draw'); const word = r.game.word;
  assert.equal(engine.view(r, 'p0', NOW).game.word, word); assert.equal(engine.view(r, 'p1', NOW).game.word, undefined);
  act(r, 'p0', 'draw.start');
  assert.throws(() => act(r, 'p1', 'draw.stroke', { strokeId: 'x', points: [[.1,.1]], color: '#182016', width: 5 }), /画手/);
  act(r, 'p0', 'draw.stroke', { strokeId: 'drawing-123', points: [[.1,.1],[.8,.8]], color: '#182016', width: 5 });
  assert.equal(engine.view(r, 'p1', NOW).game.strokes[0].points.length, 2);
  assert.throws(() => act(r, 'p0', 'draw.stroke', { strokeId: 'bad', points: [[Infinity,0]], color: '#182016', width: 5 }), /坐标/);
  act(r, 'p1', 'draw.guess', { answer: word }, NOW + 2000); assert.equal(r.players[0].score, 1); assert.equal(r.players[1].score, 1);
  assert.throws(() => act(r, 'p2', 'draw.guess', { answer: word }, NOW + 2100), /不能提交/);
  assert.equal(engine.view(r, 'p2', NOW + 2100).game.word, word);
  act(r, 'p0', 'draw.next', {}, NOW + 2200); assert.equal(r.game.drawerId, 'p1');
});
test('画画超时自动揭晓，离开房间会结束本局并转移房主，避免卡死', () => {
  const r = room('draw'); act(r, 'p0', 'draw.start'); engine.settle(r, NOW + 60001);
  assert.equal(r.game.phase, 'result'); assert.equal(r.game.outcome, 'timeout'); assert.ok(r.players.every(p => p.score === 0));
  engine.apply(r, 'p0', 'leave', {}, NOW + 60001); assert.equal(r.hostId, 'p1'); assert.equal(r.status, 'lobby'); assert.equal(r.game, null);
});
