const E = require('../../utils/game-engine');
const extraGames = require('../../utils/party-extras')(E, wx);
const STORAGE_KEY = 'nanrenbang-v1';
const filters = [{ id: 'all', name: '全部游戏' }, { id: 'ice', name: '热场破冰' }, { id: 'luck', name: '手气对决' }, { id: 'brain', name: '脑力挑战' }];
const homePhotos = [
  { id: 0, src: '/assets/crew-beach.jpg', title: '海边的我们', label: 'DAY ONES', style: 'beach', note: '有些快乐，一起才完整。' },
  { id: 1, src: '/assets/crew-night.jpg', title: '今晚一起玩', label: 'NIGHT CREW', style: 'night', note: '把时间，留给眼前的人。' }
];

Page({
  ...extraGames.methods,
  data: {
    ...extraGames.data,
    screen: 'home', filter: 'all', filters, games: [], visibleGames: [], players: [], favorites: [], sessions: 0,
    haptics: true, topInset: 0, showPlayers: false, editingPlayers: [], showRules: false,
    homePhotos, showHomePhoto: false, activeHomePhoto: homePhotos[0], homePhotoIndex: 0,
    selected: E.games[0], phase: 'setup', round: 1, playerIndex: 0, currentPlayer: '', diceCount: 5,
    dice: [], diceTotal: 0, rolling: false, hasRolled: false, cupState: 'closed', cupHasResult: false, prompt: '', promptType: '',
    wheelLabels: [], wheelRotation: 0, wheelStyle: '', spinning: false, wheelWinner: '',
    promptFilter: 'all', promptFilters: E.promptFilters, promptEntries: [], promptRemaining: E.wheelPrompts.length,
    promptTotal: E.wheelPrompts.length, promptDrawn: 0, promptResult: null, promptHistory: [], wheelCount: 8, showCandidates: false,
    revealIndex: 0, secretVisible: false, secretWord: '', secretCaption: '', kingCommand: '',
    number: 1, streak: 0, bestStreak: 0, sevenFeedback: '', sevenCorrect: true,
    votePlayers: [], voteId: '', eliminatedName: '', eliminatedRole: '', victory: '', finalRoles: []
  },
  onLoad() {
    let raw;
    try { raw = wx.getStorageSync(STORAGE_KEY) || wx.getStorageSync('tipsy-club-v1'); } catch (_) {}
    const saved = E.cleanSaved(raw);
    const topInset = wx.getWindowInfo ? wx.getWindowInfo().statusBarHeight || 0 : 24;
    this.setData({ ...saved, topInset });
    this.refreshGames();
    this._bags = {};
    this._timers = [];
  },
  onUnload() { this.clearTimers(); this.stopExtraGames(); },
  onShareAppMessage() { return { title: '男人帮｜人齐了，快乐就开场。一起玩一局！', path: '/pages/index/index' }; },
  setTimer(fn, delay) { const id = setTimeout(fn, delay); this._timers.push(id); return id; },
  clearTimers() { (this._timers || []).forEach(clearTimeout); this._timers = []; },
  cancelTimer(id) { if (id) clearTimeout(id); },
  buzz() { if (this.data.haptics) wx.vibrateShort({ type: 'light' }); },
  toast(title) { wx.showToast({ title, icon: 'none' }); },
  persist() {
    const { players, favorites, sessions, haptics } = this.data;
    try { wx.setStorageSync(STORAGE_KEY, { players, favorites, sessions, haptics }); } catch (_) { this.toast('本机存储不可用，本次仍可继续玩'); }
  },
  refreshGames() {
    const games = E.games.map(g => ({ ...g, favorite: this.data.favorites.includes(g.id) }));
    const visibleGames = games.filter(g => (this.data.screen !== 'favorites' || g.favorite) && (this.data.filter === 'all' || g.category === this.data.filter));
    this.setData({ games, visibleGames });
  },
  navigate(event) {
    const screen = event.currentTarget.dataset.screen;
    if (!screen) return;
    this.clearTimers();
    this.stopExtraGames();
    this.setData({ screen, filter: 'all', showRules: false, rolling: false, spinning: false, secretWord: '', secretVisible: false, cupState: 'closed', cupHasResult: false, hasRolled: false });
    this._cupDice = null;
    this._roles = [];
    this.refreshGames();
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },
  home() { this.navigate({ currentTarget: { dataset: { screen: 'home' } } }); },
  previewHomePhoto(event) {
    const index = Number(event.currentTarget.dataset.index);
    if (!homePhotos[index]) return;
    this.setData({ showHomePhoto: true, homePhotoIndex: index, activeHomePhoto: homePhotos[index] });
  },
  closeHomePhoto() { this.setData({ showHomePhoto: false }); },
  nextHomePhoto(event) {
    const step = Number(event.currentTarget.dataset.step) || 1;
    const index = (this.data.homePhotoIndex + step + homePhotos.length) % homePhotos.length;
    this.setData({ homePhotoIndex: index, activeHomePhoto: homePhotos[index] });
  },
  changeFilter(event) { this.setData({ filter: event.currentTarget.dataset.id }); this.refreshGames(); },
  toggleFavorite(event) {
    const id = event.currentTarget.dataset.id;
    const favorites = this.data.favorites.includes(id) ? this.data.favorites.filter(v => v !== id) : [...this.data.favorites, id];
    this.setData({ favorites }); this.persist(); this.refreshGames(); this.buzz();
  },
  randomGame() { this.openGameById(E.pick(E.games).id); },
  openGame(event) { this.openGameById(event.currentTarget.dataset.id); },
  openGameById(id) {
    const selected = E.games.find(g => g.id === id);
    if (!selected) return;
    this.clearTimers();
    this.stopExtraGames();
    this._roles = [];
    this._cupDice = null;
    this.setData({ selected, screen: 'game', phase: 'setup', round: 1, playerIndex: 0, currentPlayer: this.data.players[0].name, rolling: false, spinning: false, secretVisible: false, secretWord: '', showRules: false, diceCount: 5, cupState: 'closed', cupHasResult: false, hasRolled: false });
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },
  openPlayers() { this.setData({ showPlayers: true, editingPlayers: this.data.players.map(p => ({ ...p })) }); },
  closePlayers() { this.setData({ showPlayers: false }); },
  editPlayer(event) {
    const index = Number(event.currentTarget.dataset.index);
    const editingPlayers = this.data.editingPlayers.map((p, i) => i === index ? { ...p, name: event.detail.value.slice(0, 12) } : p);
    this.setData({ editingPlayers });
  },
  addPlayer() {
    const list = this.data.editingPlayers;
    if (list.length >= 12) return this.toast('最多支持 12 位玩家');
    this.setData({ editingPlayers: [...list, { id: `p${Date.now()}-${list.length}`, name: `玩家 ${list.length + 1}` }] });
  },
  removePlayer(event) {
    if (this.data.editingPlayers.length <= 2) return this.toast('至少保留 2 位玩家');
    this.setData({ editingPlayers: this.data.editingPlayers.filter(p => p.id !== event.currentTarget.dataset.id) });
  },
  savePlayers() {
    const players = this.data.editingPlayers.map((p, i) => ({ ...p, name: p.name.trim() || `玩家 ${i + 1}` }));
    this.setData({ players, showPlayers: false, currentPlayer: players[0].name }); this.persist(); this.buzz();
  },
  toggleHaptics() { this.setData({ haptics: !this.data.haptics }); this.persist(); this.buzz(); },
  resetData() {
    wx.showModal({ title: '清空本机数据？', content: '玩家名单、收藏和开局记录会恢复初始状态。', confirmText: '确认清空', confirmColor: '#e87640', success: result => {
      if (!result.confirm) return;
      this.setData({ ...E.cleanSaved(null) }); this.persist(); this.refreshGames(); this.toast('已恢复初始设置');
    } });
  },
  rules() { this.setData({ showRules: true }); },
  closeRules() { this.setData({ showRules: false }); },
  noop() {},
  chooseDiceCount(event) { this.setData({ diceCount: Number(event.currentTarget.dataset.count) }); },
  startGame() {
    const { selected, players, diceCount } = this.data;
    if (players.length < selected.min) { this.toast(`这个游戏至少需要 ${selected.min} 位玩家`); return this.openPlayers(); }
    this.clearTimers();
    this.stopExtraGames();
    this.setData({ sessions: this.data.sessions + 1, round: 1, playerIndex: 0, currentPlayer: players[0].name, victory: '', voteId: '', secretVisible: false, secretWord: '' });
    this.persist(); this.buzz();
    if (selected.id === 'dice') {
      this._cupDice = null;
      this.setData({ phase: 'playing', dice: Array.from({ length: diceCount }, () => E.createDice(1)), diceTotal: diceCount, hasRolled: false, rolling: false, cupState: 'closed', cupHasResult: false });
    }
    if (selected.id === 'truth') this.setData({ phase: 'choose', prompt: '' });
    if (selected.id === 'wheel') this.setData({ phase: 'playing', wheelLabels: E.wheelLabels(players), wheelRotation: 0, wheelStyle: 'transform:rotate(0deg);', wheelWinner: '', spinning: false });
    if (selected.id === 'promptwheel') {
      this._promptSeen = [];
      this.setData({ phase: 'playing', promptFilter: 'all', promptHistory: [], spinning: false, wheelRotation: 0, wheelStyle: 'transform:rotate(0deg);' });
      this.preparePromptWheel();
    }
    if (selected.id === 'king' || selected.id === 'undercover') {
      this._roles = selected.id === 'king' ? E.dealKing(players) : E.dealUndercover(players);
      this.setData({ phase: 'reveal', revealIndex: 0, currentPlayer: players[0].name, secretVisible: false, secretWord: '', kingCommand: '' });
    }
    if (selected.id === 'seven') this.setData({ phase: 'playing', number: 1, streak: 0, bestStreak: 0, sevenFeedback: '' });
    if (['draw', 'shark', 'finger'].includes(selected.id)) this.startExtraGame(selected.id);
  },
  rollDice() {
    if (this.data.rolling || this.data.cupState === 'opening' || this.data.cupState === 'covering') return;
    if (this.data.dice.every(d => d.held)) return this.toast('先点一下骰子，解锁后再摇');
    if (this.data.diceCount === 5) {
      this._cupDice = E.rollDice(this.data.dice);
      this.setData({ rolling: true, hasRolled: false, cupHasResult: false, cupState: 'shaking' }); this.buzz();
      [180, 390, 620].forEach(delay => this.setTimer(() => this.buzz(), delay));
      this.setTimer(() => { this.setData({ rolling: false, cupHasResult: true, cupState: 'ready' }); this.buzz(); }, 950);
      return;
    }
    this.setData({ rolling: true }); this.buzz();
    this.setTimer(() => {
      const dice = E.rollDice(this.data.dice);
      this.setData({ dice, diceTotal: dice.reduce((s, d) => s + d.value, 0), rolling: false, hasRolled: true }); this.buzz();
    }, 600);
  },
  tapDiceCup() {
    if (this.data.cupState === 'ready') return this.revealDiceCup();
    if (this.data.cupState === 'closed') this.rollDice();
  },
  revealDiceCup() {
    if (this.data.diceCount !== 5 || this.data.cupState !== 'ready' || !this.data.cupHasResult || !this._cupDice) return;
    const dice = this._cupDice;
    this.setData({ cupState: 'opening' }); this.buzz();
    this.setTimer(() => this.setData({ dice, diceTotal: dice.reduce((s, d) => s + d.value, 0), hasRolled: true }), 120);
    this.setTimer(() => this.setData({ cupState: 'open' }), 560);
  },
  coverDiceCup() {
    if (this.data.diceCount !== 5 || this.data.cupState !== 'open' || this.data.rolling) return;
    this.setData({ cupState: 'covering' }); this.buzz();
    this.setTimer(() => this.setData({ hasRolled: false }), 230);
    this.setTimer(() => this.setData({ cupState: 'ready' }), 460);
  },
  toggleDiceCup() {
    if (this.data.cupState === 'open') return this.coverDiceCup();
    if (this.data.cupState === 'ready') this.revealDiceCup();
  },
  holdDie(event) {
    if (this.data.rolling || !this.data.hasRolled || (this.data.diceCount === 5 && this.data.cupState !== 'open')) return;
    const index = Number(event.currentTarget.dataset.index);
    const dice = this.data.dice.map((d, i) => i === index ? { ...d, held: !d.held } : d);
    this.setData({ dice });
    if (this.data.diceCount === 5) this._cupDice = dice;
    this.buzz();
  },
  nextDicePlayer() {
    if (this.data.rolling || this.data.cupState === 'opening' || this.data.cupState === 'covering' || (this.data.diceCount === 5 && !this.data.cupHasResult)) return;
    const index = (this.data.playerIndex + 1) % this.data.players.length;
    this._cupDice = null;
    this.setData({ playerIndex: index, currentPlayer: this.data.players[index].name, round: this.data.round + (index === 0 ? 1 : 0), dice: this.data.dice.map(() => E.createDice(1)), diceTotal: this.data.diceCount, hasRolled: false, cupState: 'closed', cupHasResult: false });
  },
  drawPrompt(event) {
    const type = event.currentTarget.dataset.type;
    if (!['truth', 'dare'].includes(type)) return;
    if (!this._bags[type] || !this._bags[type].length) this._bags[type] = E.shuffle(type === 'truth' ? E.truths : E.dares);
    const prompt = this._bags[type].pop();
    this.setData({ phase: 'prompt', promptType: type, prompt }); this.buzz();
  },
  nextTruth() {
    const index = (this.data.playerIndex + 1) % this.data.players.length;
    this.setData({ phase: 'choose', playerIndex: index, currentPlayer: this.data.players[index].name, round: this.data.round + 1, prompt: '' });
  },
  spinWheel() {
    if (this.data.spinning) return;
    const index = E.int(this.data.players.length);
    const wheelRotation = E.wheelLanding(this.data.players.length, index, this.data.wheelRotation);
    this.setData({ spinning: true, wheelWinner: '', wheelRotation, wheelStyle: `transform:rotate(${wheelRotation}deg);transition:transform 3.2s cubic-bezier(.15,.75,.12,1);` }); this.buzz();
    this.setTimer(() => { this.setData({ spinning: false, wheelWinner: this.data.players[index].name, round: this.data.round + 1 }); this.buzz(); }, 3250);
  },
  preparePromptWheel() {
    const promptEntries = E.promptCandidates(this._promptSeen, this.data.promptFilter);
    const promptRemaining = E.promptPool(this._promptSeen, this.data.promptFilter).length;
    const promptTotal = E.promptPool([], this.data.promptFilter).length;
    const labels = promptEntries.map((p, index) => ({ id: p.id, name: `${index + 1}. ${p.text.length > 6 ? p.text.slice(0, 6) + '…' : p.text}` }));
    this.setData({ promptEntries, promptRemaining, promptTotal, promptDrawn: promptTotal - promptRemaining, promptResult: null, wheelCount: promptEntries.length, wheelLabels: E.wheelLabels(labels), showCandidates: false });
  },
  changePromptFilter(event) {
    if (this.data.spinning) return;
    const id = event.currentTarget.dataset.id;
    if (!E.promptFilters.some(f => f.id === id)) return;
    this.setData({ promptFilter: id }); this.preparePromptWheel();
  },
  toggleCandidates() { this.setData({ showCandidates: !this.data.showCandidates }); },
  spinPromptWheel() {
    if (this.data.spinning || !this.data.promptRemaining) return;
    if (this.data.promptResult) this.preparePromptWheel();
    const entries = this.data.promptEntries;
    if (!entries.length) return;
    const index = E.int(entries.length);
    const result = entries[index];
    const wheelRotation = E.wheelLanding(entries.length, index, this.data.wheelRotation);
    this.setData({ spinning: true, promptResult: null, wheelRotation, wheelStyle: `transform:rotate(${wheelRotation}deg);transition:transform 3.2s cubic-bezier(.15,.75,.12,1);` }); this.buzz();
    this.setTimer(() => {
      this._promptSeen.push(result.id);
      const promptRemaining = E.promptPool(this._promptSeen, this.data.promptFilter).length;
      this.setData({ spinning: false, promptResult: result, promptRemaining, promptDrawn: this.data.promptTotal - promptRemaining, promptHistory: [result, ...this.data.promptHistory].slice(0, 5), round: this.data.round + 1 }); this.buzz();
    }, 3250);
  },
  revealSecret() {
    const person = this._roles[this.data.revealIndex];
    if (!person) return;
    const isKing = this.data.selected.id === 'king';
    this.setData({ secretVisible: true, secretWord: isKing ? (person.role === 'KING' ? '你是国王' : `${person.role} 号`) : person.word, secretCaption: isKing ? (person.role === 'KING' ? '记住身份，稍后由你发令' : '记住号码，稍后听国王发令') : '只描述，不要直接说出这个词' }); this.buzz();
  },
  nextSecret() {
    const next = this.data.revealIndex + 1;
    this.setData({ secretVisible: false, secretWord: '', secretCaption: '' });
    if (next < this._roles.length) { this.setData({ revealIndex: next, currentPlayer: this._roles[next].name }); return; }
    if (this.data.selected.id === 'king') this.setData({ phase: 'command', kingCommand: '' });
    else { this.setData({ phase: 'discussion', round: 1 }); this.refreshVotes(); }
  },
  generateCommand() { this.setData({ kingCommand: E.kingTask(this._roles.length) }); this.buzz(); },
  refreshVotes() { this.setData({ votePlayers: this._roles.filter(p => p.alive).map(p => ({ id: p.id, name: p.name })), voteId: '' }); },
  selectVote(event) { this.setData({ voteId: event.currentTarget.dataset.id }); },
  confirmVote() {
    const person = this._roles.find(p => p.id === this.data.voteId && p.alive);
    if (!person) return this.toast('请先选择大家投票最多的玩家');
    person.alive = false;
    const victory = E.winner(this._roles);
    this.setData({ phase: 'eliminated', eliminatedName: person.name, eliminatedRole: person.role === 'undercover' ? '卧底' : '平民', victory: victory ? (victory === 'civilian' ? '平民阵营获胜' : '卧底阵营获胜') : '', finalRoles: victory ? this._roles.map(p => ({ id: p.id, name: p.name, word: p.word, roleName: p.role === 'undercover' ? '卧底' : '平民' })) : [] }); this.buzz();
  },
  continueDiscussion() { this.setData({ phase: 'discussion', round: this.data.round + 1 }); this.refreshVotes(); },
  answerSeven(event) {
    if (this.data.sevenFeedback) return;
    const pass = event.currentTarget.dataset.answer === 'pass';
    const correct = pass === E.isSeven(this.data.number);
    const streak = correct ? this.data.streak + 1 : 0;
    this.setData({ sevenCorrect: correct, sevenFeedback: `${correct ? '接得漂亮！' : '哎呀，没接住。'}${E.sevenReason(this.data.number)}`, streak, bestStreak: Math.max(streak, this.data.bestStreak) }); this.buzz();
  },
  nextSeven() {
    const index = (this.data.playerIndex + 1) % this.data.players.length;
    this.setData({ number: this.data.number + 1, playerIndex: index, currentPlayer: this.data.players[index].name, sevenFeedback: '', round: this.data.round + (index === 0 ? 1 : 0) });
  },
  restartGame() {
    wx.showModal({ title: '重新开始这一局？', content: '当前进度会结束，并重新随机发牌或重置游戏。', confirmText: '重新开始', confirmColor: '#e87640', success: result => { if (result.confirm) this.startGame(); } });
  }
});
