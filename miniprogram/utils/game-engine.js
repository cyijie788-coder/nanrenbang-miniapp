const wheelPrompts = require('./wheel-prompts');
const promptFilters = [{ id: 'all', name: '全部词条' }, { id: 'today', name: '今日状态' }, { id: 'social', name: '微信社交' }, { id: 'life', name: '生活近况' }, { id: 'phone', name: '手机习惯' }];
const games = [
  { id: 'dice', name: '欢乐摇骰子', english: 'SHAKE IT UP', desc: '摇盅、开盅、拼手气，今晚谁是骰王？', category: 'luck', people: '2–12 人', time: '约 3 分钟', min: 2, tag: '人气 TOP 1', color: 'orange', art: 'dice', rule: '选择 1、3 或 5 颗骰子，轮流摇骰比总点数。五颗模式使用骰盅：盖盅摇动，停稳后点击开盅，点数在开盅后揭晓。同一盅可不限次数开盖查看，盖上再开保持点数不变，只有重新摇盅才更新点数。开盅后点一下骰子可以锁定，再摇时保留点数。也可以由大家约定自己的玩法。', hint: '手机放桌上，手气见分晓。' },
  { id: 'promptwheel', name: '幸运大转盘', english: 'SPIN & FIND YOUR PEOPLE', desc: '转中一句话，看看谁和你一样。', category: 'luck', people: '2–12 人', time: '约 5 分钟', min: 2, tag: `${wheelPrompts.length} 条生活判定`, color: 'lime', art: 'promptwheel', rule: `从 ${wheelPrompts.length} 条生活判定词条中随机选出最多 8 条放上转盘。转动后，指针指向的词条就是本次结果，符合条件的朋友举手。已抽中的词条在本局不再出现，切换分类也保留去重记录。可以按今日状态、微信社交、生活近况、手机习惯筛选，重新洗牌会开启新的一局。`, hint: '纯生活判定，符合的朋友举个手。' },
  { id: 'truth', name: '真心话大冒险', english: 'TRUTH OR DARE', desc: '一点点勇气，拉近一点点距离。', category: 'ice', people: '2–12 人', time: '约 10 分钟', min: 2, tag: '破冰首选', color: 'pink', art: 'truth', rule: '按照玩家顺序，每人选择真心话或大冒险。回答问题或完成小挑战后交给下一位。不想回答或完成的题目，随时可以跳过。', hint: '放轻松，任何题目都可以跳过。' },
  { id: 'wheel', name: '幸运点名', english: 'WHO IS THE LUCKY ONE', desc: '下一个主角，让转盘来决定。', category: 'luck', people: '2–12 人', time: '约 1 分钟', min: 2, tag: '手气对决', color: 'orange', art: 'wheel', rule: '转盘上每个玩家的区域大小相同。按下开始后，指针停在哪个区域，谁就是这一轮的幸运主角。每轮独立随机。', hint: '讲个笑话，还是选首歌？你们决定。' },
  { id: 'king', name: '国王游戏', english: 'ALL HAIL THE KING', desc: '谁抽到国王，谁来安排这一局。', category: 'ice', people: '3–12 人', time: '约 8 分钟', min: 3, tag: '气氛担当', color: 'purple', art: 'king', rule: '把手机依次交给每位玩家，私下查看身份。每局有一位国王，其他玩家获得不同号码。国王亮明身份，给指定号码安排一个大家愿意参加的小任务。', hint: '国王也要尊重每位玩家的意愿。' },
  { id: 'seven', name: '逢 7 必过', english: 'MIND THE SEVEN', desc: '嘴要快，脑子更要快。别说出 7！', category: 'brain', people: '2–12 人', time: '约 5 分钟', min: 2, tag: '反应挑战', color: 'blue', art: 'seven', rule: '从 1 开始，大家依次报数。遇到 7 的倍数，或数字中含有 7 时，选择「喊过」；其余数字选择「报数」。答错会显示原因，之后继续下一位。', hint: '7、14、17、21……想好了再出手。' },
  { id: 'undercover', name: '谁是卧底', english: 'FIND THE IMPOSTER', desc: '同一句描述，藏着不一样的身份。', category: 'brain', people: '4–12 人', time: '约 15 分钟', min: 4, tag: '烧脑经典', color: 'yellow', art: 'undercover', rule: '依次私下查看自己的词语，不要说出原词。每轮每人描述一次，再讨论并投票选出一人。4–7 人有 1 位卧底，8–12 人有 2 位。找出全部卧底，平民获胜；卧底人数达到平民人数，卧底获胜。', hint: '看完身份先隐藏，再把手机传出去。' },
  { id: 'draw', name: '你画我猜', english: 'DRAW IT. GUESS IT.', desc: '画技不够，脑洞来凑。谁懂你的画？', category: 'brain', people: '2–12 人', time: '约 10 分钟', min: 2, tag: '灵魂画手', color: 'pink', art: 'draw', rule: '轮流由一位玩家私下看题，再在手机画板上画出来，其余人面对面猜。不能写出题目原字。支持画笔、橡皮、撤销、清空和 60 / 90 / 120 秒计时。有人猜中后，由画手选择猜中的玩家，双方各得 1 分，再交给下一位画手。题目在用完一副前不重复。', hint: '一位画，大家猜。猜中后由画手确认。' },
  { id: 'shark', name: '咬手鲨鱼', english: 'WATCH YOUR FINGERS', desc: '十二颗牙齿，谁会叫醒这条鲨鱼？', category: 'luck', people: '2–12 人', time: '约 3 分钟', min: 2, tag: '心跳挑战', color: 'blue', art: 'shark', rule: '玩家依次按下一颗尚未按过的牙齿。每局随机设置一颗机关牙，按到普通牙齿就安全换人；碰到机关牙，鲨鱼会咬合，这位玩家成为本轮主角。机关牙在开局时确定，不会因为按牙而改变。', hint: '一人一颗牙，看看谁的手气更稳。' },
  { id: 'finger', name: '指尖轮盘', english: 'FINGERS DOWN. LUCK UP.', desc: '手指一起按住，下一位主角马上揭晓。', category: 'luck', people: '2–10 指', time: '约 1 分钟', min: 2, tag: '多人同屏', color: 'purple', art: 'finger', rule: '两人或更多人把手指同时按在触控区，保持按住。倒计时三秒后，系统从仍按住的手指中随机选一根。增加或移开手指会重新倒计时。松开所有手指后可开始下一轮，支持人数以设备实际多点触控能力为准。电脑可使用三指演示查看效果。', hint: '请用手机触屏，至少两根手指同时按住。' }
];

const truths = [
  '如果明天可以免费飞去任何地方，你想去哪？', '最近一次让你笑到停不下来的事是什么？', '现场谁最适合一起去旅行？为什么？', '分享一件别人不知道的小爱好。', '如果能重来一天，你会选哪一天？', '手机相册里最近拍的一张照片是什么？可以描述，不用展示。', '你做过最临时起意的一件事是什么？', '你最想拥有哪种没什么用的超能力？', '你听过最离谱的夸奖是什么？', '用三个词形容你的周末。', '如果给自己开一家店，会卖什么？', '童年最想得到的一件东西是什么？', '你心中的快乐，可以用哪道菜代表？', '最近被哪首歌洗脑了？', '如果今晚是一部电影，你会给它起什么名字？', '说一件你一直想尝试、还没开始的事。', '你最拿手的一道菜是什么？', '现场谁给你的第一印象和现在最不一样？', '你最想和哪位虚构人物做朋友？', '你买过最值得的一件小东西是什么？', '你最独特的一个习惯是什么？', '什么小事可以立刻治愈你？', '用一句话安利一部你喜欢的电影。', '你做过最有成就感的一件事是什么？'
];
const dares = [
  '用新闻主播的语气，播报一下今晚的聚会。', '用三个动作，让大家猜出一种动物。', '即兴为你左边的朋友写一句广告词。', '用一句绕口令挑战自己，说三遍。', '模仿一个表情包，让大家猜。', '用夸张的口吻，介绍你手边的一件物品。', '哼一小段歌，让大家猜歌名。', '用方言或机器人语气做一次自我介绍。', '给现场每个人起一个友善的综艺艺名。', '用慢动作表演一次冲过终点线。', '给这次聚会设计一个专属手势。', '对着空气演一段 15 秒的美食探店。', '用歌名串成一句话。', '为今天的天气写一句诗。', '做一个最有自信的登场动作。', '用五个字夸一夸你右边的朋友。', '不用说话，表演“周一早上起床”。', '把一句普通的话，用三种情绪说出来。', '模仿导航语音，指引大家走向快乐。', '给今晚的聚会想一个响亮的口号。', '在十秒内说出五种水果。', '为桌上的一件东西配一段内心独白。', '用你的方式，演绎一次帅气转身。', '即兴表演一个没有实物的魔术。'
];
const wordPairs = [['豆浆', '牛奶'], ['火锅', '烧烤'], ['咖啡', '奶茶'], ['西瓜', '哈密瓜'], ['高铁', '地铁'], ['耳机', '音箱'], ['月亮', '太阳'], ['饺子', '馄饨'], ['外卖', '快递'], ['露营', '野餐'], ['篮球', '足球'], ['沙发', '躺椅'], ['围巾', '领带'], ['冰箱', '空调'], ['蛋糕', '面包'], ['海豚', '鲸鱼'], ['相机', '望远镜'], ['牙膏', '洗面奶'], ['春联', '福字'], ['吉他', '尤克里里']];
const kingTasks = ['请 {a} 号和 {b} 号一起给今晚的聚会想一个口号。', '请 {a} 号用三个词夸一夸 {b} 号。', '请 {a} 号和 {b} 号不说话，合作表演一种运动。', '请 {a} 号哼一首歌，{b} 号来猜歌名。', '请 {a} 号为 {b} 号设计一个综艺登场介绍。', '请 {a} 号和 {b} 号各讲一个冷笑话。', '请 {a} 号和 {b} 号一起摆一个有创意的合照姿势。', '请 {a} 号用播音腔说一句话，{b} 号用机器人语气接话。'];

function int(max, rng = Math.random) { return Math.min(max - 1, Math.floor(rng() * max)); }
function shuffle(items, rng = Math.random) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) { const j = int(i + 1, rng); [copy[i], copy[j]] = [copy[j], copy[i]]; }
  return copy;
}
function pick(items, rng = Math.random) { return items[int(items.length, rng)]; }
function validatePlayers(players, minimum) {
  if (!Array.isArray(players) || players.length < minimum || players.length > 12) throw new Error(`需要 ${minimum}–12 位玩家`);
  const ids = new Set(players.map(p => p.id));
  if (ids.size !== players.length || players.some(p => !p.id || !p.name)) throw new Error('玩家资料无效');
}
function createDice(value, held = false) {
  const positions = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  return { value, held, pips: positions[value] };
}
function rollDice(dice, rng = Math.random) { return dice.map(d => d.held ? d : createDice(int(6, rng) + 1)); }
function isSeven(number) { return number % 7 === 0 || String(number).includes('7'); }
function sevenReason(number) { return number % 7 === 0 ? `${number} 是 7 的倍数，要喊「过」` : String(number).includes('7') ? `${number} 含有数字 7，要喊「过」` : `${number} 不含 7，也不是 7 的倍数，应该报数`; }
function dealKing(players, rng = Math.random) {
  validatePlayers(players, 3);
  const roles = shuffle(['KING', ...players.slice(1).map((_, i) => String(i + 1))], rng);
  return players.map((p, i) => ({ ...p, role: roles[i] }));
}
function dealUndercover(players, rng = Math.random) {
  validatePlayers(players, 4);
  const pair = pick(wordPairs, rng);
  const count = players.length >= 8 ? 2 : 1;
  const roles = shuffle(players.map((_, i) => i < count ? 'undercover' : 'civilian'), rng);
  return players.map((p, i) => ({ ...p, role: roles[i], word: roles[i] === 'undercover' ? pair[1] : pair[0], alive: true }));
}
function winner(roles) {
  const alive = roles.filter(p => p.alive);
  const spies = alive.filter(p => p.role === 'undercover').length;
  if (spies === 0) return 'civilian';
  if (spies >= alive.length - spies) return 'undercover';
  return null;
}
function kingTask(playerCount, rng = Math.random) {
  const numbers = shuffle(Array.from({ length: playerCount - 1 }, (_, i) => i + 1), rng);
  return pick(kingTasks, rng).replace('{a}', numbers[0]).replace('{b}', numbers[1]);
}
function wheelLanding(count, index, previous = 0) {
  const target = (360 - (index + 0.5) * 360 / count) % 360;
  const current = ((previous % 360) + 360) % 360;
  return previous + 360 * 5 + (target - current + 360) % 360;
}
function wheelLabels(players) {
  return players.map((p, index) => {
    const angle = ((index + 0.5) * 360 / players.length - 90) * Math.PI / 180;
    return { ...p, position: `left:${50 + Math.cos(angle) * 34}%;top:${50 + Math.sin(angle) * 34}%;` };
  });
}
function promptPool(seen = [], filter = 'all') {
  const used = new Set(seen);
  return wheelPrompts.filter(p => (filter === 'all' || p.category === filter) && !used.has(p.id));
}
function promptCandidates(seen = [], filter = 'all', rng = Math.random) { return shuffle(promptPool(seen, filter), rng).slice(0, 8); }
function cleanSaved(raw) {
  const fallback = Array.from({ length: 4 }, (_, i) => ({ id: `p${i + 1}`, name: `玩家 ${i + 1}` }));
  const candidate = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  let players = fallback;
  try { validatePlayers(candidate.players, 2); players = candidate.players.map(p => ({ id: String(p.id).slice(0, 64), name: String(p.name).trim().slice(0, 12) || '玩家' })); validatePlayers(players, 2); } catch (_) {}
  return {
    players,
    favorites: Array.isArray(candidate.favorites) ? [...new Set(candidate.favorites.filter(id => games.some(g => g.id === id)))] : [],
    sessions: Number.isSafeInteger(candidate.sessions) && candidate.sessions >= 0 ? candidate.sessions : 0,
    haptics: candidate.haptics !== false
  };
}
module.exports = { games, truths, dares, wordPairs, shuffle, pick, int, createDice, rollDice, isSeven, sevenReason, dealKing, dealUndercover, winner, kingTask, wheelLanding, wheelLabels, cleanSaved, wheelPrompts, promptFilters, promptPool, promptCandidates };
