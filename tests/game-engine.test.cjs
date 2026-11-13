const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../miniprogram/utils/game-engine');
const players = n => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `朋友 ${i + 1}` }));

test('骰子只产生 1–6 点，锁定的骰子保留原值', () => {
  for (let i = 0; i < 500; i++) {
    const rolled = E.rollDice([E.createDice(4, true), E.createDice(1), E.createDice(6)]);
    assert.deepEqual(rolled[0], E.createDice(4, true));
    for (const die of rolled) { assert.ok(die.value >= 1 && die.value <= 6); assert.equal(die.pips.length, die.value); }
  }
});
test('逢七判断覆盖倍数、包含七、零以外的正常数', () => {
  for (const n of [7, 14, 17, 21, 27, 35, 70, 71, 77, 107, 700]) assert.equal(E.isSeven(n), true, `${n}`);
  for (const n of [1, 6, 8, 13, 16, 20, 26, 69, 80, 106]) assert.equal(E.isSeven(n), false, `${n}`);
});
test('国王分发始终恰好一位国王、其余号码唯一且连续', () => {
  for (let n = 3; n <= 12; n++) for (let i = 0; i < 50; i++) {
    const roles = E.dealKing(players(n));
    assert.equal(roles.filter(p => p.role === 'KING').length, 1);
    assert.deepEqual(roles.filter(p => p.role !== 'KING').map(p => Number(p.role)).sort((a, b) => a - b), Array.from({ length: n - 1 }, (_, i) => i + 1));
    assert.deepEqual(roles.map(p => p.id), players(n).map(p => p.id));
  }
});
test('卧底数量随人数变化，同一阵营词语一致，两阵营不同', () => {
  for (let n = 4; n <= 12; n++) for (let i = 0; i < 50; i++) {
    const roles = E.dealUndercover(players(n));
    const spies = roles.filter(p => p.role === 'undercover');
    const civilians = roles.filter(p => p.role === 'civilian');
    assert.equal(spies.length, n >= 8 ? 2 : 1);
    assert.equal(new Set(spies.map(p => p.word)).size, 1);
    assert.equal(new Set(civilians.map(p => p.word)).size, 1);
    assert.notEqual(spies[0].word, civilians[0].word);
    assert.equal(E.winner(roles), null);
  }
});
test('卧底胜负只按仍在场的玩家判定', () => {
  const roles = [{ role: 'undercover', alive: true }, { role: 'civilian', alive: true }, { role: 'civilian', alive: true }, { role: 'civilian', alive: true }];
  assert.equal(E.winner(roles), null);
  roles[1].alive = roles[2].alive = false;
  assert.equal(E.winner(roles), 'undercover');
  roles[0].alive = false;
  assert.equal(E.winner(roles), 'civilian');
});
test('人数不足时不发牌', () => {
  assert.throws(() => E.dealKing(players(2)));
  assert.throws(() => E.dealUndercover(players(3)));
  assert.throws(() => E.dealUndercover(players(13)));
  const invalid = players(4); invalid[1].id = invalid[0].id;
  assert.throws(() => E.dealUndercover(invalid));
});
test('转盘视觉停靠区域始终对应选中的玩家，跨多次旋转仍正确', () => {
  for (let n = 2; n <= 12; n++) {
    let rotation = 0;
    for (let cycle = 0; cycle < 10; cycle++) for (let index = 0; index < n; index++) {
      const next = E.wheelLanding(n, index, rotation);
      assert.ok(next - rotation >= 1800);
      const underPointer = ((360 - (next % 360)) % 360) / (360 / n);
      assert.equal(Math.floor(underPointer), index, `n=${n}, index=${index}, rotation=${next}`);
      rotation = next;
    }
  }
});
test('国王指令两个号码不同且不超出牌组', () => {
  for (let n = 3; n <= 12; n++) for (let i = 0; i < 100; i++) {
    const numbers = E.kingTask(n).match(/\d+/g).map(Number);
    assert.equal(numbers.length, 2); assert.notEqual(numbers[0], numbers[1]);
    assert.ok(numbers.every(v => v >= 1 && v < n));
  }
});
test('本地旧数据和损坏数据安全恢复', () => {
  for (const raw of [null, '', {}, [], { players: [] }, { players: [null] }, { players: players(13) }]) assert.equal(E.cleanSaved(raw).players.length, 4);
  const saved = E.cleanSaved({ players: players(6), favorites: ['dice', 'dice', 'bad'], sessions: -4, haptics: false });
  assert.equal(saved.players.length, 6); assert.deepEqual(saved.favorites, ['dice']); assert.equal(saved.sessions, 0); assert.equal(saved.haptics, false);
});
test('洗牌不修改原始牌组，每副题目无重复', () => {
  for (const deck of [E.truths, E.dares]) { const original = deck.slice(); const mixed = E.shuffle(deck); assert.deepEqual(deck, original); assert.deepEqual([...mixed].sort(), [...deck].sort()); assert.equal(new Set(mixed).size, deck.length); }
});
test('判定词库精确保留已提供的 469 个编号、正文无重复', () => {
  assert.equal(E.wheelPrompts.length, 469);
  const expected = [...Array.from({ length: 166 }, (_, i) => i + 1), ...Array.from({ length: 303 }, (_, i) => i + 198)];
  assert.deepEqual(E.wheelPrompts.map(p => p.id), expected);
  assert.equal(new Set(E.wheelPrompts.map(p => p.text)).size, 469);
  assert.equal(E.wheelPrompts.find(p => p.id === 106).text, '今天穿了板鞋/皮鞋');
  assert.equal(E.wheelPrompts.find(p => p.id === 198).text, '今天心情很放松');
  assert.equal(E.wheelPrompts.find(p => p.id === 500).text, '近期懂得知足常乐');
  assert.ok(E.wheelPrompts.every(p => !/喝酒|惩罚|罚酒/.test(p.text)));
});
test('完整词库抽完前不重复，所有分类共用去重集合', () => {
  const seen = [];
  while (seen.length < E.wheelPrompts.length) {
    const candidates = E.promptCandidates(seen);
    assert.equal(candidates.length, Math.min(8, 469 - seen.length));
    assert.equal(new Set(candidates.map(p => p.id)).size, candidates.length);
    assert.ok(candidates.every(p => !seen.includes(p.id)));
    seen.push(E.pick(candidates).id);
  }
  assert.equal(new Set(seen).size, 469); assert.equal(E.promptCandidates(seen).length, 0);
  for (const filter of E.promptFilters) {
    if (filter.id !== 'all') assert.ok(E.promptPool([], filter.id).every(p => p.category === filter.id));
    assert.equal(E.promptPool(seen, filter.id).length, 0);
  }
});
