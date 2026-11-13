const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const E = require('../miniprogram/utils/game-engine');
const extraFactory = require('../miniprogram/utils/party-extras');
function loadPage(saved) {
  let definition;
  let storage = saved;
  const pending = new Map();
  let timerId = 0;
  const paintCalls = [];
  const context = Object.fromEntries(['scale', 'fillRect', 'beginPath', 'arc', 'fill', 'moveTo', 'lineTo', 'stroke'].map(name => [name, (...args) => paintCalls.push({ name, args })]));
  const canvas = { getContext: () => context };
  const wx = { getStorageSync: () => storage, setStorageSync: (_, value) => { storage = structuredClone(value); }, getWindowInfo: () => ({ statusBarHeight: 24, pixelRatio: 2 }), vibrateShort() {}, pageScrollTo() {}, showToast() {}, showModal: o => o.success({ confirm: true }), nextTick: fn => fn(), createSelectorQuery: () => {
    const query = { select() { return query; }, fields() { return query; }, exec(callback) { callback([{ node: canvas, width: 300, height: 260, left: 10, top: 20 }]); } }; return query;
  } };
  vm.runInNewContext(fs.readFileSync(require.resolve('../miniprogram/pages/index/index.js'), 'utf8'), {
    require: id => id.includes('party-extras') ? extraFactory : E, Page: p => { definition = p; }, wx,
    setTimeout: fn => { pending.set(++timerId, fn); return timerId; }, clearTimeout: id => pending.delete(id)
  });
  const page = { ...definition, data: structuredClone(definition.data), setData(patch) { Object.assign(this.data, patch); } };
  page.onLoad();
  return { page, paintCalls, canvas, flush() { const callbacks = [...pending.values()]; pending.clear(); callbacks.forEach(fn => fn()); }, storage: () => storage };
}
const event = dataset => ({ currentTarget: { dataset } });

test('大厅分类、收藏持久化、重载恢复', () => {
  const { page, storage } = loadPage(); assert.equal(page.data.visibleGames.length, 10);
  page.changeFilter(event({ id: 'brain' })); assert.equal(page.data.visibleGames.length, 3);
  page.toggleFavorite(event({ id: 'dice' })); page.navigate(event({ screen: 'favorites' }));
  assert.equal(page.data.visibleGames.length, 1); assert.equal(page.data.visibleGames[0].id, 'dice');
  assert.equal(loadPage(storage()).page.data.favorites[0], 'dice');
});
test('玩家设置取消不影响现有名单；保存空昵称有兜底', () => {
  const { page } = loadPage(); page.openPlayers();
  page.editPlayer({ currentTarget: { dataset: { index: 0 } }, detail: { value: '小陈' } });
  page.closePlayers(); assert.equal(page.data.players[0].name, '玩家 1');
  page.openPlayers(); page.editPlayer({ currentTarget: { dataset: { index: 0 } }, detail: { value: '  ' } });
  page.savePlayers(); assert.equal(page.data.players[0].name, '玩家 1');
});
test('不满四人时卧底停留准备页并打开玩家设置', () => {
  const saved = E.cleanSaved(null); saved.players = saved.players.slice(0, 2);
  const { page } = loadPage(saved); page.openGameById('undercover'); page.startGame();
  assert.equal(page.data.phase, 'setup'); assert.equal(page.data.showPlayers, true); assert.equal(page.data.sessions, 0);
});
test('骰子防重复点击，摇完才能锁定，切换玩家解锁', () => {
  const { page, flush } = loadPage(); page.openGameById('dice'); page.chooseDiceCount(event({ count: 3 })); page.startGame();
  page.rollDice(); page.rollDice(); assert.equal(page.data.rolling, true); flush();
  assert.equal(page.data.rolling, false); assert.equal(page.data.hasRolled, true);
  page.holdDie(event({ index: 0 })); const held = page.data.dice[0].value;
  page.rollDice(); flush(); assert.equal(page.data.dice[0].value, held);
  page.nextDicePlayer(); assert.equal(page.data.playerIndex, 1); assert.ok(page.data.dice.every(d => !d.held));
});
test('五颗默认使用骰盅，摇完后仍隐藏点数，必须开盅才能看到五颗骰子', () => {
  const { page, flush } = loadPage(); page.openGameById('dice'); page.startGame();
  assert.equal(page.data.diceCount, 5); assert.equal(page.data.cupState, 'closed');
  page.revealDiceCup(); assert.equal(page.data.cupState, 'closed');
  page.tapDiceCup(); assert.equal(page.data.cupState, 'shaking');
  const pending = page._cupDice;
  page.rollDice(); assert.equal(page._cupDice, pending);
  page.revealDiceCup(); assert.equal(page.data.cupState, 'shaking');
  flush(); assert.equal(page.data.cupState, 'ready'); assert.equal(page.data.hasRolled, false);
  assert.ok(page.data.dice.every(d => d.value === 1));
  assert.equal(page.data.playerIndex, 0);
  page.tapDiceCup(); assert.equal(page.data.cupState, 'opening');
  page.rollDice(); assert.equal(page.data.cupState, 'opening');
  flush(); assert.equal(page.data.cupState, 'open'); assert.equal(page.data.hasRolled, true);
  assert.equal(page.data.dice.length, 5); assert.deepEqual(page.data.dice, pending);
  assert.equal(page.data.diceTotal, pending.reduce((sum, d) => sum + d.value, 0));
});
test('五颗开盅后可以锁定再摇，下一位会重新盖盅且清空上一位点数', () => {
  const { page, flush } = loadPage(); page.openGameById('dice'); page.startGame();
  page.rollDice(); flush(); page.revealDiceCup(); flush();
  page.holdDie(event({ index: 0 })); const value = page.data.dice[0].value;
  page.rollDice(); flush(); assert.equal(page.data.hasRolled, false);
  page.revealDiceCup(); flush(); assert.equal(page.data.dice[0].value, value);
  page.nextDicePlayer(); assert.equal(page.data.playerIndex, 1); assert.equal(page.data.cupState, 'closed');
  assert.equal(page.data.hasRolled, false); assert.ok(page.data.dice.every(d => d.value === 1 && !d.held));
});
test('同一盅可以不限次数开盖，点数和锁定状态不变，盖住后视图不显示结果', () => {
  const { page, flush } = loadPage(); page.openGameById('dice'); page.startGame();
  page.rollDice(); flush(); page.revealDiceCup(); flush(); page.holdDie(event({ index: 0 }));
  const dice = page.data.dice; const total = page.data.diceTotal;
  for (let i = 0; i < 50; i++) {
    page.toggleDiceCup(); assert.equal(page.data.cupState, 'covering');
    const result = page._cupDice; page.rollDice(); assert.equal(page._cupDice, result);
    flush(); assert.equal(page.data.cupState, 'ready'); assert.equal(page.data.hasRolled, false);
    assert.equal(page.data.cupHasResult, true);
    page.toggleDiceCup(); flush();
    assert.equal(page.data.cupState, 'open'); assert.equal(page.data.hasRolled, true);
    assert.equal(page.data.diceTotal, total); assert.deepEqual(page.data.dice, dice);
    assert.equal(page.data.dice[0].held, true);
  }
  page.coverDiceCup(); flush(); page.nextDicePlayer();
  assert.equal(page.data.playerIndex, 1); assert.equal(page.data.cupHasResult, false);
});
test('只有明确再摇才创建新的一盅，盖盅过程中离开也取消回调', () => {
  const { page, flush } = loadPage(); page.openGameById('dice'); page.startGame();
  page.rollDice(); flush(); page.revealDiceCup(); flush(); const first = page._cupDice;
  page.coverDiceCup(); flush(); assert.equal(page._cupDice, first);
  page.rollDice(); assert.notEqual(page._cupDice, first); assert.equal(page.data.cupHasResult, false);
  flush(); page.revealDiceCup(); flush(); page.coverDiceCup(); page.home(); flush();
  assert.equal(page.data.screen, 'home'); assert.equal(page.data.cupState, 'closed');
  assert.equal(page.data.cupHasResult, false); assert.equal(page.data.hasRolled, false);
});
test('离开摇盅或开盅过程会取消回调，不会在其他页面揭晓结果', () => {
  const { page, flush } = loadPage(); page.openGameById('dice'); page.startGame();
  page.rollDice(); page.home(); flush();
  assert.equal(page.data.cupState, 'closed'); assert.equal(page._cupDice, null);
  page.openGameById('dice'); page.startGame(); page.rollDice(); flush(); page.revealDiceCup();
  page.home(); flush(); assert.equal(page.data.screen, 'home'); assert.equal(page.data.hasRolled, false);
});
test('真心话完整题组用完前不重复，跳过后轮到下一位', () => {
  const { page } = loadPage(); page.openGameById('truth'); page.startGame();
  const prompts = new Set();
  for (let i = 0; i < E.truths.length; i++) { page.drawPrompt(event({ type: 'truth' })); prompts.add(page.data.prompt); page.nextTruth(); }
  assert.equal(prompts.size, E.truths.length); assert.equal(page.data.phase, 'choose');
  assert.equal(page.data.playerIndex, E.truths.length % page.data.players.length);
});
test('逐人看牌时身份不提前出现在视图数据，隐藏后再传递', () => {
  const { page } = loadPage(); page.openGameById('undercover'); page.startGame();
  assert.equal(page.data.secretWord, ''); assert.equal(page.data.roles, undefined);
  for (let i = 0; i < page.data.players.length; i++) {
    assert.equal(page.data.revealIndex, i); assert.equal(page.data.secretVisible, false);
    page.revealSecret(); assert.ok(page.data.secretWord); page.nextSecret(); assert.equal(page.data.secretWord, '');
  }
  assert.equal(page.data.phase, 'discussion'); assert.equal(page.data.votePlayers.length, 4);
  const spy = page._roles.find(p => p.role === 'undercover');
  page.selectVote(event({ id: spy.id })); page.confirmVote();
  assert.equal(page.data.victory, '平民阵营获胜'); assert.equal(page.data.finalRoles.length, 4);
});
test('国王查看全部身份后才能进入发令阶段', () => {
  const { page } = loadPage(); page.openGameById('king'); page.startGame();
  for (const _ of page.data.players) { page.revealSecret(); page.nextSecret(); }
  assert.equal(page.data.phase, 'command'); page.generateCommand(); assert.ok(page.data.kingCommand);
});
test('转盘结果在动画结束后显示，离开游戏取消未完成回调', () => {
  const { page, flush } = loadPage(); page.openGameById('wheel'); page.startGame();
  page.spinWheel(); assert.equal(page.data.wheelWinner, ''); assert.equal(page.data.spinning, true);
  flush(); assert.ok(page.data.players.some(p => p.name === page.data.wheelWinner));
  page.spinWheel(); page.home(); flush(); assert.equal(page.data.screen, 'home'); assert.equal(page.data.spinning, false);
});
test('逢七答错不跳人，确认后推进，连续正确数和最佳数分开计算', () => {
  const { page } = loadPage(); page.openGameById('seven'); page.startGame();
  page.answerSeven(event({ answer: 'number' })); assert.equal(page.data.streak, 1);
  page.nextSeven(); page.answerSeven(event({ answer: 'pass' }));
  assert.equal(page.data.number, 2); assert.equal(page.data.streak, 0); assert.equal(page.data.bestStreak, 1);
  page.nextSeven(); assert.equal(page.data.number, 3); assert.equal(page.data.playerIndex, 2);
});
test('判定大转盘抽中结果来自当前盘面，切换分类也不重复', () => {
  const { page, flush } = loadPage(); page.openGameById('promptwheel'); page.startGame();
  assert.equal(page.data.promptTotal, 469); assert.equal(page.data.promptEntries.length, 8);
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    if (i % 5 === 0) page.changePromptFilter(event({ id: i % 10 === 0 ? 'social' : 'all' }));
    page.spinPromptWheel();
    const candidates = page.data.promptEntries.map(p => p.id);
    const filterBefore = page.data.promptFilter;
    page.changePromptFilter(event({ id: 'today' })); assert.equal(page.data.promptFilter, filterBefore);
    page.spinPromptWheel(); flush();
    const result = page.data.promptResult;
    assert.ok(candidates.includes(result.id)); assert.ok(!seen.has(result.id)); seen.add(result.id);
    assert.equal(page.data.promptHistory.length, Math.min(i + 1, 5));
  }
});
test('判定词条最后一条仍可转，耗尽后停止，再洗牌才允许重抽', () => {
  const { page, flush } = loadPage(); page.openGameById('promptwheel'); page.startGame();
  page._promptSeen = E.wheelPrompts.slice(1).map(p => p.id); page.preparePromptWheel();
  assert.equal(page.data.wheelCount, 1); assert.equal(page.data.promptRemaining, 1);
  page.spinPromptWheel(); flush(); assert.equal(page.data.promptResult.id, E.wheelPrompts[0].id);
  assert.equal(page.data.promptRemaining, 0); page.spinPromptWheel(); assert.equal(page.data.spinning, false);
  page.restartGame(); assert.equal(page.data.promptRemaining, 469); assert.equal(page.data.promptHistory.length, 0);
});
test('你画我猜先私密看题，画板按像素比初始化，笔触可撤销和清空', () => {
  const { page, canvas, paintCalls } = loadPage(); page.openGameById('draw'); page.startGame();
  assert.equal(page.data.phase, 'draw-word'); assert.equal(page.data.drawWordLabel, '');
  page.peekDrawWord(); assert.equal(page.data.drawWordLabel, page._drawWord.text);
  page.beginDrawing(); assert.equal(page.data.phase, 'drawing'); assert.equal(page.data.drawReady, true);
  assert.equal(page.data.drawWordLabel, ''); assert.equal(canvas.width, 600); assert.equal(canvas.height, 520);
  page.startDrawing({ touches: [{ x: 10, y: 20 }] }); page.moveDrawing({ touches: [{ x: 40, y: 70 }] }); page.endDrawing();
  assert.equal(page.data.drawStrokeCount, 1); assert.ok(paintCalls.some(c => c.name === 'lineTo' && c.args[0] === 40));
  page.undoDrawing(); assert.equal(page.data.drawStrokeCount, 0);
  page.startDrawing({ touches: [{ x: 100, y: 70 }] }); page.endDrawing(); page.clearDrawing(); assert.equal(page.data.drawStrokeCount, 0);
});
test('你画我猜确认猜中者才记分，画手和猜中者各加一分且不能重复记分', () => {
  const { page } = loadPage(); page.openGameById('draw'); page.startGame(); page.peekDrawWord(); page.beginDrawing();
  const firstWord = page._drawWord.text;
  page.finishDrawRound(event({ outcome: 'guessed' })); assert.equal(page.data.phase, 'draw-assign');
  page.assignDrawGuesser(event({ id: page.data.players[0].id })); assert.equal(page.data.phase, 'draw-assign');
  page.assignDrawGuesser(event({ id: page.data.players[1].id }));
  assert.deepEqual(page.data.drawScores.map(p => p.score), [1, 1, 0, 0]);
  page.assignDrawGuesser(event({ id: page.data.players[1].id })); assert.equal(page.data.drawScores[1].score, 1);
  page.nextDrawRound(); assert.equal(page.data.playerIndex, 1); assert.equal(page.data.drawWordLabel, ''); assert.notEqual(page._drawWord.text, firstWord);
});
test('你画我猜时间到自动揭晓，跳过和超时不加分，离开后倒计时取消', () => {
  const { page, flush } = loadPage(); page.openGameById('draw'); page.chooseDrawLimit(event({ seconds: 60 })); page.startGame(); page.peekDrawWord(); page.beginDrawing();
  for (let i = 0; i < 60; i++) flush();
  assert.equal(page.data.phase, 'draw-result'); assert.equal(page.data.drawOutcome, 'timeout');
  assert.ok(page.data.drawScores.every(p => p.score === 0));
  page.nextDrawRound(); page.peekDrawWord(); page.beginDrawing(); page.home(); flush(); assert.equal(page.data.screen, 'home'); assert.equal(page._drawWord, null);
});
test('鲨鱼一局只有一颗固定机关牙，安全按牙换人且不能重复按同一颗', () => {
  const { page, flush } = loadPage(); page.openGameById('shark'); page.startGame();
  const trap = page._sharkTrap; const safe = (trap + 1) % 12;
  page.pressSharkTooth(event({ id: safe })); assert.equal(page.data.playerIndex, 1); assert.equal(page._sharkTrap, trap);
  page.pressSharkTooth(event({ id: safe })); assert.equal(page.data.playerIndex, 1); assert.equal(page.data.sharkRemaining, 11);
  page.pressSharkTooth(event({ id: trap })); assert.equal(page.data.sharkState, 'biting');
  page.pressSharkTooth(event({ id: (safe + 2) % 12 })); assert.equal(page.data.sharkRemaining, 10);
  flush(); assert.equal(page.data.sharkState, 'bitten'); assert.equal(page.data.sharkLoser, '玩家 2');
  page.nextSharkRound(); assert.equal(page.data.sharkState, 'ready'); assert.equal(page.data.sharkRemaining, 12); assert.ok(page.data.sharkTeeth.every(t => !t.pressed));
});
test('指尖轮盘三秒后只从当前按住的手指中选择，松开后才可重开', () => {
  const { page, flush } = loadPage(); page.openGameById('finger'); page.startGame();
  const touches = [{ identifier: 101, clientX: 60, clientY: 70 }, { identifier: 202, clientX: 190, clientY: 120 }];
  page.fingerTouch({ touches }); assert.equal(page.data.fingerState, 'countdown');
  flush(); assert.equal(page.data.fingerCountdown, 2); flush(); flush();
  assert.equal(page.data.fingerState, 'chosen'); assert.ok(['101', '202'].includes(page.data.fingerWinner));
  page.resetFingerRoulette(); assert.equal(page.data.fingerState, 'chosen');
  page.fingerTouch({ touches: [] }); page.resetFingerRoulette(); assert.equal(page.data.fingerState, 'waiting');
});
test('指尖轮盘增减手指重置计时，不会选中提前松开的手指，移动不会重置', () => {
  const { page, flush } = loadPage(); page.openGameById('finger'); page.startGame();
  const a = { identifier: 1, x: 50, y: 50 }, b = { identifier: 2, x: 100, y: 100 }, c = { identifier: 3, x: 200, y: 100 };
  page.fingerTouch({ touches: [a, b] }); flush(); assert.equal(page.data.fingerCountdown, 2);
  page.fingerTouch({ touches: [a, b, c] }); assert.equal(page.data.fingerCountdown, 3);
  page.fingerTouch({ touches: [a] }); flush(); assert.equal(page.data.fingerState, 'waiting'); assert.equal(page.data.fingerWinner, '');
  page.fingerTouch({ touches: [a, c] }); flush(); page.fingerTouch({ touches: [{ ...a, x: 60 }, c] }); assert.equal(page.data.fingerCountdown, 2);
  flush(); flush(); assert.ok(['1', '3'].includes(page.data.fingerWinner));
});
test('指尖轮盘电脑演示可重置，离开游戏取消选人', () => {
  const { page, flush } = loadPage(); page.openGameById('finger'); page.startGame(); page.demoFingerRoulette();
  assert.equal(page.data.fingerDemoMode, true); flush(); flush(); flush(); assert.equal(page.data.fingerState, 'chosen');
  page.resetFingerRoulette(); assert.equal(page.data.fingerState, 'waiting');
  page.demoFingerRoulette(); page.home(); flush(); assert.equal(page.data.screen, 'home'); assert.equal(page._fingerTimer, null);
});
