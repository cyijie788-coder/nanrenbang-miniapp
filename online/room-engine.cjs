const E = require('../miniprogram/utils/game-engine');
const WORDS = require('../miniprogram/utils/drawing-words');

const GAMES = E.games.map(({ id, name, min, art, desc }) => ({ id, name, min, art, desc }));
const DRAW_WORDS = Object.entries(WORDS).flatMap(([category, words]) => words.map(word => ({ category, word })));
const COLORS = ['#182016', '#f04e42', '#3976c6', '#388d48', '#a46bc0', '#f3f0e4'];
class GameError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
function check(condition, message, status) { if (!condition) throw new GameError(message, status); }
function secureInt(max) {
  check(Number.isInteger(max) && max > 0 && max <= 4294967296, '随机范围无效');
  const ceiling = 4294967296 - (4294967296 % max); const value = new Uint32Array(1);
  do { crypto.getRandomValues(value); } while (value[0] >= ceiling);
  return value[0] % max;
}
const rng = () => secureInt(4294967296) / 4294967296;
const pick = items => items[secureInt(items.length)];
const shuffled = items => E.shuffle(items, rng);
const player = (r, id) => r.players.find(p => p.id === id);
const host = (r, id) => check(r.hostId === id, '只有房主可以进行这个操作', 403);
const name = (r, id) => player(r, id)?.name || '一位朋友';
const current = r => r.players[r.game.turn % r.players.length];
const turn = (r, id) => check(current(r)?.id === id, '还没轮到你，请等当前玩家操作', 403);
function message(r, text, now, from = '') {
  r.messages.push({ id: crypto.randomUUID(), text, from, at: now }); r.messages = r.messages.slice(-40);
}
function nextTurn(r) { r.game.turn = (r.game.turn + 1) % r.players.length; r.game.round++; }
function bagDraw(g, key, values) {
  if (!g.bags[key]?.length) g.bags[key] = shuffled(values);
  return g.bags[key].pop();
}
function startDrawingRound(r, now) {
  const g = r.game; const item = bagDraw(g, 'drawing', DRAW_WORDS);
  g.word = item.word; g.category = item.category; g.phase = 'word'; g.strokes = []; g.endAt = 0;
  g.guesser = null; g.outcome = ''; g.guessAt = {}; g.pointCount = 0; g.drawerId = current(r).id;
}
function startShark(g) { g.trap = secureInt(12); g.pressed = []; g.loserId = null; g.phase = 'playing'; }
function startGame(r, id, gameId, now) {
  host(r, id); check(r.status === 'lobby', '请先返回房间大厅');
  const info = GAMES.find(g => g.id === gameId); check(info, '请选择游戏');
  check(r.players.length >= info.min, `这个游戏至少需要 ${info.min} 人`);
  check(r.players.every(p => p.ready), '还有朋友没有准备好');
  check(r.players.every(p => now - p.lastSeen < 45000), '有朋友暂时掉线，请等待重连或移出房间');
  r.status = 'playing'; r.selected = gameId;
  r.players.forEach(p => { p.score = 0; });
  r.game = { id: gameId, instance: crypto.randomUUID(), phase: 'playing', round: 1, turn: 0, bags: {}, seen: [], rotation: 0 };
  const g = r.game;
  if (gameId === 'dice') { g.phase = 'rolling'; g.dice = {}; }
  if (gameId === 'truth') { g.phase = 'choose'; g.prompt = ''; }
  if (gameId === 'wheel' || gameId === 'promptwheel') { g.result = null; g.revealAt = 0; g.matches = {}; }
  if (gameId === 'promptwheel') { g.filter = 'all'; g.candidates = E.promptCandidates([], 'all', rng); }
  if (gameId === 'king') { g.phase = 'secret'; g.roles = E.dealKing(r.players, rng).map(p => ({ id: p.id, role: p.role })); g.ack = []; g.command = ''; }
  if (gameId === 'seven') { g.number = 1; g.streak = 0; g.feedback = ''; g.phase = 'answer'; }
  if (gameId === 'undercover') { g.phase = 'secret'; g.roles = E.dealUndercover(r.players, rng).map(({ id, role, word, alive }) => ({ id, role, word, alive })); g.ack = []; g.votes = {}; g.eliminated = null; g.victory = null; }
  if (gameId === 'draw') startDrawingRound(r, now);
  if (gameId === 'shark') startShark(g);
  if (gameId === 'finger') { g.holds = {}; g.holdIds = ''; g.until = 0; g.winnerId = null; }
  message(r, `开场了：${info.name}`, now);
}
function settle(r, now) {
  const g = r.game; if (r.status !== 'playing' || !g) return false;
  let changed = false;
  if (g.id === 'draw' && g.phase === 'drawing' && now >= g.endAt) { g.phase = 'result'; g.outcome = 'timeout'; changed = true; }
  if (g.id === 'finger' && !g.winnerId) {
    for (const [id, at] of Object.entries(g.holds)) if (now - at > 2200 || !player(r, id)) { delete g.holds[id]; changed = true; }
    const ids = Object.keys(g.holds).sort().join(',');
    if (ids !== g.holdIds) { g.holdIds = ids; g.until = Object.keys(g.holds).length >= 2 ? now + 3000 : 0; changed = true; }
    if (g.until && now >= g.until) { g.winnerId = pick(Object.keys(g.holds)); g.until = 0; changed = true; }
  }
  return changed;
}
function apply(r, actor, type, data = {}, now = Date.now()) {
  const me = player(r, actor); check(me, '你已离开这个房间，请重新加入', 401);
  settle(r, now);
  if (type === 'ping') { me.lastSeen = now; return; }
  me.lastSeen = now;
  if (type === 'ready') { check(r.status === 'lobby', '游戏已开始'); me.ready = !!data.ready; return; }
  if (type === 'chat') {
    const text = String(data.text || '').trim().slice(0, 160); check(text, '先写一句话吧');
    check(now - (me.chatAt || 0) >= 500, '说慢一点，等一下再发'); me.chatAt = now; message(r, text, now, me.id); return;
  }
  if (type === 'select') {
    host(r, actor); check(r.status === 'lobby', '请先结束当前游戏'); check(GAMES.some(g => g.id === data.gameId), '游戏不存在');
    r.selected = data.gameId; r.players.forEach(p => { p.ready = p.id === r.hostId; }); return;
  }
  if (type === 'settings') {
    host(r, actor); check(r.status === 'lobby', '游戏中不能更改设置');
    if (data.diceCount !== undefined) { check([1, 3, 5].includes(data.diceCount), '骰子数量无效'); r.settings.diceCount = data.diceCount; }
    if (data.drawSeconds !== undefined) { check([60, 90, 120].includes(data.drawSeconds), '时长无效'); r.settings.drawSeconds = data.drawSeconds; }
    r.players.forEach(p => { p.ready = p.id === r.hostId; }); return;
  }
  if (type === 'start') { startGame(r, actor, r.selected, now); return; }
  if (type === 'lobby') { host(r, actor); r.status = 'lobby'; r.game = null; r.players.forEach(p => { p.ready = p.id === r.hostId; }); message(r, '回到房间大厅，可以换个游戏继续玩。', now); return; }
  if (type === 'kick' || type === 'leave') {
    if (type === 'kick') { host(r, actor); check(r.status === 'lobby', '游戏中请先返回房间大厅'); check(data.playerId !== actor, '不能移出自己'); }
    const target = type === 'leave' ? actor : data.playerId; check(player(r, target), '玩家已离开');
    const leavingName = name(r, target); r.players = r.players.filter(p => p.id !== target);
    if (r.hostId === target) r.hostId = r.players[0]?.id || '';
    if (r.status === 'playing') { r.status = 'lobby'; r.game = null; }
    r.players.forEach(p => { p.ready = p.id === r.hostId; }); message(r, `${leavingName} 离开了房间。`, now); return;
  }
  check(r.status === 'playing' && r.game, '请先开始一局');
  const g = r.game;
  // Stale controls from a previous game or round must not affect the new one.
  check(data.gameId === g.id && data.instance === g.instance && data.round === g.round, '这一轮已经变化，页面已刷新，请重新操作', 409);
  if (type === 'again') {
    host(r, actor); const gameId = g.id;
    r.status = 'lobby'; r.players.forEach(p => { p.ready = true; }); startGame(r, actor, gameId, now); return;
  }
  if (g.id === 'dice') {
    check(g.phase === 'rolling', '这一轮已经统一开盅');
    const dice = g.dice[actor];
    if (type === 'dice.roll') {
      check(!dice?.ready, '已经准备开盅，等待其他朋友');
      const held = dice?.held || [];
      g.dice[actor] = { values: Array.from({ length: r.settings.diceCount }, (_, i) => held[i] ? dice.values[i] : secureInt(6) + 1), held, ready: false };
    } else if (type === 'dice.hold') {
      check(dice && !dice.ready && Number.isInteger(data.index) && data.index >= 0 && data.index < dice.values.length, '骰子不可锁定');
      dice.held[data.index] = !!data.held;
    } else if (type === 'dice.ready') {
      check(dice, '请先摇一盅'); dice.ready = true;
      if (r.players.every(p => g.dice[p.id]?.ready)) { g.phase = 'result'; const highest = Math.max(...Object.values(g.dice).map(d => d.values.reduce((a, b) => a + b, 0))); g.winners = r.players.filter(p => g.dice[p.id].values.reduce((a, b) => a + b, 0) === highest).map(p => p.id); }
    } else throw new GameError('当前操作不适用');
    return;
  }
  if (g.id === 'truth') {
    if (type === 'truth.draw') { turn(r, actor); check(g.phase === 'choose', '本轮已有题目'); check(['truth', 'dare'].includes(data.kind), '题目类型无效'); g.kind = data.kind; g.prompt = bagDraw(g, data.kind, data.kind === 'truth' ? E.truths : E.dares); g.phase = 'prompt'; }
    else if (type === 'truth.next') { check(current(r).id === actor || r.hostId === actor, '请等当前玩家完成', 403); nextTurn(r); g.phase = 'choose'; g.prompt = ''; }
    else throw new GameError('当前操作不适用'); return;
  }
  if (g.id === 'wheel' || g.id === 'promptwheel') {
    if (type === 'wheel.filter') {
      host(r, actor); check(g.id === 'promptwheel' && now >= g.revealAt, '请等转盘停下来'); check(E.promptFilters.some(f => f.id === data.filter), '分类不存在');
      g.filter = data.filter; g.candidates = E.promptCandidates(g.seen, data.filter, rng); g.result = null; g.matches = {}; g.revealAt = 0;
    } else if (type === 'wheel.spin') {
      host(r, actor); check(now >= g.revealAt, '转盘还在转动');
      if (g.id === 'promptwheel') {
        check(E.promptFilters.some(f => f.id === data.filter), '分类不存在');
        const candidates = !g.result && g.filter === data.filter && g.candidates?.length ? g.candidates : E.promptCandidates(g.seen, data.filter, rng); check(candidates.length, '这个分类已抽完，换个分类或重新开局');
        const index = secureInt(candidates.length); g.result = candidates[index]; g.candidates = candidates; g.seen.push(g.result.id); g.rotation = E.wheelLanding(candidates.length, index, g.rotation); g.filter = data.filter;
      } else { const index = secureInt(r.players.length); g.result = r.players[index].id; g.rotation = E.wheelLanding(r.players.length, index, g.rotation); }
      g.matches = {}; g.revealAt = now + 2000;
    } else if (type === 'wheel.match') {
      check(g.id === 'promptwheel' && g.result && now >= g.revealAt && data.promptId === g.result.id, '请等本次结果揭晓'); g.matches[actor] = !!data.matches;
    } else throw new GameError('当前操作不适用'); return;
  }
  if (g.id === 'king' || g.id === 'undercover') {
    const role = g.roles.find(p => p.id === actor);
    if (type === 'secret.ack') {
      check(g.phase === 'secret', '看牌阶段已经结束'); if (!g.ack.includes(actor)) g.ack.push(actor);
      if (g.ack.length === r.players.length) g.phase = g.id === 'king' ? 'command' : 'discussion';
    } else if (g.id === 'king' && type === 'king.command') {
      check(g.phase === 'command' && role.role === 'KING', '本轮由国王发令', 403); g.command = E.kingTask(r.players.length, rng);
    } else if (g.id === 'king' && type === 'king.next') {
      check(g.phase === 'command' && (role.role === 'KING' || r.hostId === actor), '请等国王操作', 403);
      g.round++; g.roles = E.dealKing(r.players, rng).map(p => ({ id: p.id, role: p.role })); g.ack = []; g.command = ''; g.phase = 'secret';
    } else if (g.id === 'undercover' && type === 'undercover.vote') {
      check(g.phase === 'discussion' && role.alive, '本轮不能投票'); check(g.roles.some(p => p.id === data.targetId && p.alive), '请选择仍在场的玩家'); check(!g.votes[actor], '投票已提交，不能重复投票');
      g.votes[actor] = data.targetId;
      const alive = g.roles.filter(p => p.alive);
      if (Object.keys(g.votes).length === alive.length) {
        const counts = {}; Object.values(g.votes).forEach(id => { counts[id] = (counts[id] || 0) + 1; });
        const max = Math.max(...Object.values(counts)); const top = Object.keys(counts).filter(id => counts[id] === max);
        g.eliminated = null;
        if (top.length === 1) { const out = g.roles.find(p => p.id === top[0]); out.alive = false; g.eliminated = { id: out.id, role: out.role }; }
        g.victory = E.winner(g.roles); g.phase = g.victory ? 'result' : 'vote-result';
      }
    } else if (g.id === 'undercover' && type === 'undercover.next') {
      host(r, actor); check(g.phase === 'vote-result', '请先完成投票'); g.round++; g.phase = 'discussion'; g.votes = {}; g.eliminated = null;
    } else throw new GameError('当前操作不适用'); return;
  }
  if (g.id === 'seven') {
    if (type === 'seven.answer') {
      turn(r, actor); check(g.phase === 'answer', '请先确认上一题'); check(typeof data.pass === 'boolean', '操作无效');
      const correct = E.isSeven(g.number) === data.pass; g.feedback = `${name(r, actor)}：${correct ? '答对了' : '答错了'}。${E.sevenReason(g.number)}`;
      if (correct) { me.score++; g.streak++; g.number++; nextTurn(r); } else { g.phase = 'feedback'; g.streak = 0; }
    } else if (type === 'seven.next') { check(current(r).id === actor || r.hostId === actor, '请等当前玩家确认', 403); check(g.phase === 'feedback', '当前可直接答题'); g.phase = 'answer'; g.number++; nextTurn(r); }
    else throw new GameError('当前操作不适用'); return;
  }
  if (g.id === 'shark') {
    if (type === 'shark.press') {
      turn(r, actor); check(g.phase === 'playing', '这局已经结束'); check(Number.isInteger(data.tooth) && data.tooth >= 0 && data.tooth < 12 && !g.pressed.includes(data.tooth), '请选择尚未按过的牙齿');
      g.pressed.push(data.tooth);
      if (data.tooth === g.trap) { g.loserId = actor; g.phase = 'result'; } else nextTurn(r);
    } else if (type === 'shark.next') { host(r, actor); check(g.phase === 'result', '这一局还没结束'); nextTurn(r); startShark(g); }
    else throw new GameError('当前操作不适用'); return;
  }
  if (g.id === 'finger') {
    if (type === 'finger.hold') {
      check(typeof data.holding === 'boolean', '按住状态无效');
      // A final in-flight heartbeat can arrive just after the draw. It is harmless.
      if (g.winnerId) return;
      if (data.holding) g.holds[actor] = now; else delete g.holds[actor]; settle(r, now);
    } else if (type === 'finger.next') { host(r, actor); check(g.winnerId, '请先完成这一轮'); g.round++; g.holds = {}; g.holdIds = ''; g.until = 0; g.winnerId = null; }
    else throw new GameError('当前操作不适用'); return;
  }
  if (g.id === 'draw') {
    const drawer = actor === g.drawerId;
    if (type === 'draw.start') { check(drawer && g.phase === 'word', '请等本轮画手开始', 403); g.phase = 'drawing'; g.endAt = now + r.settings.drawSeconds * 1000; }
    else if (type === 'draw.change') { check(drawer && g.phase === 'word', '当前不能换题', 403); startDrawingRound(r, now); }
    else if (type === 'draw.stroke') {
      check(drawer && g.phase === 'drawing', '只有本轮画手可以画画', 403);
      check(typeof data.strokeId === 'string' && /^[a-zA-Z0-9-]{1,64}$/.test(data.strokeId), '笔画编号无效');
      check(COLORS.includes(data.color) && [3, 5, 10, 22].includes(data.width), '画笔无效');
      check(Array.isArray(data.points) && data.points.length > 0 && data.points.length <= 120, '笔画过长');
      check(data.points.every(p => Array.isArray(p) && p.length === 2 && p.every(v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1)), '笔画坐标无效');
      check(g.pointCount + data.points.length <= 10000, '画板内容较多，可以撤销或清空后继续');
      let stroke = g.strokes.find(s => s.id === data.strokeId);
      if (!stroke) { check(g.strokes.length < 500, '笔画过多，请清空后继续'); stroke = { id: data.strokeId, color: data.color, width: data.width, points: [] }; g.strokes.push(stroke); }
      check(stroke.color === data.color && stroke.width === data.width, '一笔中不能改变画笔'); stroke.points.push(...data.points); g.pointCount += data.points.length;
    } else if (type === 'draw.undo' || type === 'draw.clear') {
      check(drawer && g.phase === 'drawing', '只有画手可以修改画板', 403);
      if (type === 'draw.clear') { g.strokes = []; g.pointCount = 0; }
      else { const stroke = g.strokes.pop(); g.pointCount -= stroke?.points.length || 0; }
    } else if (type === 'draw.guess') {
      check(!drawer && g.phase === 'drawing', '现在不能提交答案'); const answer = String(data.answer || '').normalize('NFKC').trim().slice(0, 40); check(answer, '先输入答案');
      check(now - (g.guessAt[actor] || 0) > 500, '等一下再猜'); g.guessAt[actor] = now;
      if (answer.replace(/\s/g, '').toLowerCase() === g.word.replace(/\s/g, '').toLowerCase()) {
        g.guesser = actor; g.phase = 'result'; g.outcome = 'guessed'; me.score++; player(r, g.drawerId).score++; message(r, `${me.name} 猜中了！`, now);
      } else message(r, `猜：${answer}`, now, actor);
    } else if (type === 'draw.skip') { check(drawer && g.phase === 'drawing', '只有画手可以跳过', 403); g.phase = 'result'; g.outcome = 'skipped'; }
    else if (type === 'draw.next') { check(drawer || actor === r.hostId, '请等画手操作', 403); check(g.phase === 'result', '这一轮还没结束'); nextTurn(r); startDrawingRound(r, now); }
    else throw new GameError('当前操作不适用'); return;
  }
  throw new GameError('这个操作暂不可用');
}

// Deliberate projection: secrets and auth credentials never share a public object.
function view(r, actor, now = Date.now()) {
  const me = player(r, actor); check(me, '你已离开房间', 401);
  const result = {
    code: r.code, version: r.version, hostId: r.hostId, me: actor, status: r.status, selected: r.selected,
    settings: r.settings, serverNow: now, expiresAt: r.expiresAt,
    players: r.players.map(({ id, name, ready, lastSeen, score }) => ({ id, name, ready, online: now - lastSeen < 45000, score })),
    messages: r.messages, game: null
  };
  if (r.status !== 'playing') return result;
  const g = r.game; const out = { id: g.id, instance: g.instance, phase: g.phase, round: g.round, currentId: current(r).id };
  if (g.id === 'dice') {
    out.ownDice = g.dice[actor] || null;
    out.progress = r.players.map(p => ({ id: p.id, rolled: !!g.dice[p.id], ready: !!g.dice[p.id]?.ready }));
    if (g.phase === 'result') { out.results = r.players.map(p => ({ id: p.id, values: g.dice[p.id].values, total: g.dice[p.id].values.reduce((a, b) => a + b, 0) })); out.winners = g.winners; }
  }
  if (g.id === 'truth') Object.assign(out, { prompt: g.prompt, kind: g.kind });
  if (g.id === 'wheel' || g.id === 'promptwheel') Object.assign(out, { rotation: g.rotation, revealAt: g.revealAt, result: now >= g.revealAt ? g.result : null, candidates: g.candidates || [], matches: now >= g.revealAt ? g.matches : {}, remaining: E.promptPool(g.seen, g.filter || 'all').length, filter: g.filter || 'all' });
  if (g.id === 'king') {
    out.ownSecret = g.roles.find(p => p.id === actor)?.role; out.acknowledged = g.ack.includes(actor); out.ackCount = g.ack.length; out.command = g.command;
    if (g.phase === 'command') out.kingId = g.roles.find(p => p.role === 'KING').id;
  }
  if (g.id === 'undercover') {
    const own = g.roles.find(p => p.id === actor);
    Object.assign(out, { ownWord: own.word, acknowledged: g.ack.includes(actor), ackCount: g.ack.length, alive: g.roles.filter(p => p.alive).map(p => p.id), ownVote: g.votes[actor] || null, voteCount: Object.keys(g.votes).length, eliminated: g.eliminated, victory: g.victory });
    if (g.phase === 'result') out.revealed = g.roles;
  }
  if (g.id === 'seven') Object.assign(out, { number: g.number, streak: g.streak, feedback: g.feedback });
  if (g.id === 'shark') Object.assign(out, { pressed: g.pressed, loserId: g.loserId });
  if (g.id === 'finger') Object.assign(out, { held: Object.keys(g.holds).filter(id => now - g.holds[id] <= 2200), until: g.until, winnerId: g.winnerId });
  if (g.id === 'draw') {
    Object.assign(out, { drawerId: g.drawerId, category: g.category, wordLength: [...g.word].length, endAt: g.endAt, strokes: g.strokes, guesser: g.guesser, outcome: g.outcome });
    if (actor === g.drawerId || g.phase === 'result') out.word = g.word;
  }
  result.game = out; return result;
}
module.exports = { GAMES, COLORS, GameError, check, secureInt, apply, settle, view, message };
