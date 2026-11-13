module.exports = function createExtraGames(E, wx) {
  const words = require('./drawing-words');
  const wordDeck = Object.entries(words).flatMap(([category, list]) => list.map(text => ({ text, category })));
  const colors = ['#d7fa38', '#ff725f', '#9f92ff', '#62d3f0', '#ffb9da', '#f4cd65', '#d1e4bc', '#90aaff', '#ef9b65', '#8ce3c3'];
  return {
    data: {
      drawLimit: 90, drawTimeLeft: 90, drawReady: false, drawWordVisible: false, drawWordLabel: '', drawHint: '', drawAnswer: '', drawOutcome: '', drawScores: [], drawGuessers: [],
      drawColor: '#182016', drawTool: 'pen', drawWidth: 5, drawStrokeCount: 0,
      drawColors: [{ color: '#182016', name: '黑色' }, { color: '#f04e42', name: '红色' }, { color: '#3976c6', name: '蓝色' }, { color: '#388d48', name: '绿色' }, { color: '#a46bc0', name: '紫色' }],
      sharkState: 'ready', sharkTeeth: [], sharkFeedback: '', sharkLoser: '', sharkRemaining: 12,
      fingerState: 'waiting', fingerPoints: [], fingerCountdown: 3, fingerWinner: '', fingerWinnerLabel: '', fingerDemoMode: false
    },
    methods: {
      stopExtraGames() {
        this._drawingActive = false; this._drawContext = null; this._drawWord = null;
        this._fingerTouches = []; this._fingerTimer = null; this._drawTimer = null;
      },
      startExtraGame(id) {
        if (id === 'draw') {
          this._drawDeck = E.shuffle(wordDeck);
          this.setData({ drawScores: this.data.players.map(p => ({ ...p, score: 0 })) });
          this.prepareDrawWord();
        }
        if (id === 'shark') this.resetSharkRound();
        if (id === 'finger') this.resetFingerRoulette(true);
      },
      chooseDrawLimit(event) { const n = Number(event.currentTarget.dataset.seconds); if ([60, 90, 120].includes(n)) this.setData({ drawLimit: n }); },
      prepareDrawWord() {
        if (!this._drawDeck || !this._drawDeck.length) this._drawDeck = E.shuffle(wordDeck);
        this._drawWord = this._drawDeck.pop(); this._strokes = []; this._activeStroke = null; this._drawingActive = false;
        this.setData({ phase: 'draw-word', drawWordVisible: false, drawWordLabel: '', drawAnswer: '', drawOutcome: '', drawReady: false, drawStrokeCount: 0, drawHint: `${this._drawWord.category} · ${this._drawWord.text.length} 个字` });
      },
      peekDrawWord() { if (this._drawWord && ['draw-word', 'drawing'].includes(this.data.phase)) this.setData({ drawWordVisible: true, drawWordLabel: this._drawWord.text }); },
      hideDrawWord() { this.setData({ drawWordVisible: false, drawWordLabel: '' }); },
      changeDrawWord() { if (this.data.phase === 'draw-word') this.prepareDrawWord(); },
      beginDrawing() {
        if (!this._drawWord || this.data.phase !== 'draw-word') return;
        this.setData({ phase: 'drawing', drawWordVisible: false, drawWordLabel: '', drawTimeLeft: this.data.drawLimit, drawReady: false, drawTool: 'pen', drawColor: '#182016' });
        wx.nextTick(() => this.initDrawingCanvas());
      },
      initDrawingCanvas() {
        wx.createSelectorQuery().select('#drawingBoard').fields({ node: true, size: true }).exec(results => {
          if (this.data.screen !== 'game' || this.data.phase !== 'drawing') return;
          const result = results && results[0];
          if (!result || !result.node || !result.width || !result.height) return this.toast('画板未准备好，请返回后重新开局');
          const ratio = wx.getWindowInfo ? wx.getWindowInfo().pixelRatio || 1 : 1;
          result.node.width = Math.round(result.width * ratio); result.node.height = Math.round(result.height * ratio);
          this._drawContext = result.node.getContext('2d'); this._drawContext.scale(ratio, ratio);
          this._drawSize = { width: result.width, height: result.height }; this._strokes = [];
          this.paintDrawBoard(); this.setData({ drawReady: true }); this.tickDrawTimer();
        });
      },
      tickDrawTimer() {
        this._drawTimer = this.setTimer(() => {
          if (this.data.phase !== 'drawing') return;
          const left = Math.max(0, this.data.drawTimeLeft - 1); this.setData({ drawTimeLeft: left });
          if (!left) this.finishDrawRound({ currentTarget: { dataset: { outcome: 'timeout' } } });
          else this.tickDrawTimer();
        }, 1000);
      },
      drawPoint(event) {
        const point = event.touches && event.touches[0];
        if (!point || !this._drawSize) return null;
        return { x: Math.max(0, Math.min(this._drawSize.width, point.x)), y: Math.max(0, Math.min(this._drawSize.height, point.y)) };
      },
      startDrawing(event) {
        if (!this.data.drawReady || this.data.phase !== 'drawing' || this.data.drawWordVisible) return;
        const point = this.drawPoint(event); if (!point) return;
        this._drawingActive = true;
        this._activeStroke = { color: this.data.drawTool === 'eraser' ? '#f3f0e4' : this.data.drawColor, width: this.data.drawTool === 'eraser' ? 22 : this.data.drawWidth, points: [point] };
        this.paintStroke(this._activeStroke);
      },
      moveDrawing(event) {
        if (!this._drawingActive || !this._activeStroke) return;
        const point = this.drawPoint(event); if (!point) return;
        const previous = this._activeStroke.points[this._activeStroke.points.length - 1];
        this._activeStroke.points.push(point);
        this.paintStroke({ ...this._activeStroke, points: [previous, point] });
      },
      endDrawing() {
        if (this._drawingActive && this._activeStroke) this._strokes.push(this._activeStroke);
        this._drawingActive = false; this._activeStroke = null;
        this.setData({ drawStrokeCount: (this._strokes || []).length });
      },
      paintStroke(stroke) {
        const ctx = this._drawContext; if (!ctx || !stroke.points.length) return;
        ctx.strokeStyle = stroke.color; ctx.fillStyle = stroke.color; ctx.lineWidth = stroke.width; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
        const first = stroke.points[0];
        if (stroke.points.length === 1) { ctx.arc(first.x, first.y, stroke.width / 2, 0, Math.PI * 2); ctx.fill(); return; }
        ctx.moveTo(first.x, first.y); stroke.points.slice(1).forEach(p => ctx.lineTo(p.x, p.y)); ctx.stroke();
      },
      paintDrawBoard() {
        if (!this._drawContext || !this._drawSize) return;
        this._drawContext.fillStyle = '#f3f0e4'; this._drawContext.fillRect(0, 0, this._drawSize.width, this._drawSize.height);
        (this._strokes || []).forEach(stroke => this.paintStroke(stroke));
      },
      chooseDrawColor(event) { const color = event.currentTarget.dataset.color; if (this.data.drawColors.some(c => c.color === color)) this.setData({ drawColor: color, drawTool: 'pen' }); },
      chooseDrawWidth(event) { const width = Number(event.currentTarget.dataset.width); if ([3, 5, 10].includes(width)) this.setData({ drawWidth: width, drawTool: 'pen' }); },
      toggleEraser() { this.setData({ drawTool: this.data.drawTool === 'eraser' ? 'pen' : 'eraser' }); },
      undoDrawing() { if (!this._drawingActive && this._strokes && this._strokes.length) { this._strokes.pop(); this.paintDrawBoard(); this.setData({ drawStrokeCount: this._strokes.length }); } },
      clearDrawing() {
        if (!this._strokes || !this._strokes.length) return;
        wx.showModal({ title: '清空这张画？', content: '题目和倒计时会继续，画面将清空。', confirmText: '清空画板', success: r => { if (r.confirm && this.data.phase === 'drawing') { this._strokes = []; this._drawingActive = false; this._activeStroke = null; this.paintDrawBoard(); this.setData({ drawStrokeCount: 0 }); } } });
      },
      finishDrawRound(event) {
        if (this.data.phase !== 'drawing') return;
        this.endDrawing(); this.cancelTimer(this._drawTimer); this._drawTimer = null;
        const outcome = event.currentTarget.dataset.outcome;
        this.setData({ phase: outcome === 'guessed' ? 'draw-assign' : 'draw-result', drawReady: false, drawWordVisible: false, drawWordLabel: '', drawAnswer: this._drawWord.text, drawOutcome: outcome, drawGuessers: this.data.players.filter(p => p.id !== this.data.players[this.data.playerIndex].id) }); this.buzz();
      },
      assignDrawGuesser(event) {
        if (this.data.phase !== 'draw-assign') return;
        const id = event.currentTarget.dataset.id;
        if (!this.data.drawGuessers.some(p => p.id === id)) return;
        const drawer = this.data.players[this.data.playerIndex].id;
        this.setData({ phase: 'draw-result', drawScores: this.data.drawScores.map(p => ({ ...p, score: p.score + (p.id === drawer || p.id === id ? 1 : 0) })) });
      },
      nextDrawRound() {
        if (this.data.phase !== 'draw-result') return;
        const index = (this.data.playerIndex + 1) % this.data.players.length;
        this.setData({ playerIndex: index, currentPlayer: this.data.players[index].name, round: this.data.round + 1 });
        this.prepareDrawWord();
      },
      resetSharkRound() {
        this._sharkTrap = E.int(12);
        const sharkTeeth = Array.from({ length: 12 }, (_, index) => {
          const a = (185 - index * 190 / 11) * Math.PI / 180;
          return { id: index, pressed: false, hit: false, position: `left:${50 + Math.cos(a) * 36}%;top:${53 + Math.sin(a) * 29}%;` };
        });
        this.setData({ phase: 'playing', sharkState: 'ready', sharkTeeth, sharkFeedback: '选一颗牙，轻轻按下去。', sharkLoser: '', sharkRemaining: 12 });
      },
      pressSharkTooth(event) {
        if (this.data.sharkState !== 'ready') return;
        const id = Number(event.currentTarget.dataset.id);
        const tooth = this.data.sharkTeeth.find(t => t.id === id); if (!tooth || tooth.pressed) return;
        const hit = id === this._sharkTrap;
        const sharkTeeth = this.data.sharkTeeth.map(t => t.id === id ? { ...t, pressed: true, hit } : t);
        this.setData({ sharkTeeth, sharkRemaining: this.data.sharkRemaining - 1 }); this.buzz();
        if (hit) {
          const sharkLoser = this.data.currentPlayer;
          this.setData({ sharkState: 'biting', sharkFeedback: '咔哒！鲨鱼醒了…', sharkLoser });
          this.setTimer(() => { this.setData({ sharkState: 'bitten', sharkFeedback: `${sharkLoser} 被鲨鱼逮住了！` }); this.buzz(); }, 650);
        } else {
          const index = (this.data.playerIndex + 1) % this.data.players.length;
          this.setData({ playerIndex: index, currentPlayer: this.data.players[index].name, sharkFeedback: '安全过关！换下一位试试手气。' });
        }
      },
      nextSharkRound() {
        if (this.data.sharkState !== 'bitten') return;
        const index = (this.data.playerIndex + 1) % this.data.players.length;
        this.setData({ playerIndex: index, currentPlayer: this.data.players[index].name, round: this.data.round + 1 }); this.resetSharkRound();
      },
      resetFingerRoulette(force) {
        if (force !== true && !this.data.fingerDemoMode && (this._fingerTouches || []).length) return this.toast('先松开所有手指，再开始下一轮');
        if (this._fingerTimer) this.cancelTimer(this._fingerTimer);
        this._fingerTimer = null; this._fingerTouches = [];
        this.setData({ phase: 'playing', fingerState: 'waiting', fingerPoints: [], fingerCountdown: 3, fingerWinner: '', fingerDemoMode: false });
        wx.nextTick(() => wx.createSelectorQuery().select('#fingerBoard').fields({ size: true, rect: true }).exec(results => { if (results && results[0]) this._fingerRect = results[0]; }));
      },
      fingerTouch(event) {
        if (!this._fingerRect || this.data.fingerDemoMode) return;
        const r = this._fingerRect;
        const touches = (event.touches || []).map((p, i) => ({ id: String(p.identifier === undefined ? i : p.identifier), x: typeof p.x === 'number' ? p.x : p.clientX - r.left, y: typeof p.y === 'number' ? p.y : p.clientY - r.top })).filter(p => p.x >= 0 && p.y >= 0 && p.x <= r.width && p.y <= r.height).slice(0, 10);
        this._fingerTouches = touches;
        if (this.data.fingerState === 'chosen') return;
        this.applyFingerTouches(touches);
      },
      applyFingerTouches(touches) {
        const previousIds = this.data.fingerPoints.map(p => p.id).sort().join(',');
        const nextIds = touches.map(p => p.id).sort().join(',');
        const fingerPoints = touches.map((p, index) => ({ ...p, label: index + 1, color: colors[index], position: `left:${p.x}px;top:${p.y}px;border-color:${colors[index]};background:${colors[index]}22;` }));
        this.setData({ fingerPoints });
        if (touches.length < 2 || previousIds !== nextIds) {
          if (this._fingerTimer) this.cancelTimer(this._fingerTimer);
          this._fingerTimer = null; this.setData({ fingerState: touches.length >= 2 ? 'countdown' : 'waiting', fingerCountdown: 3 });
        }
        if (touches.length >= 2 && !this._fingerTimer) this.tickFingerTimer();
      },
      tickFingerTimer() {
        this._fingerTimer = this.setTimer(() => {
          this._fingerTimer = null;
          if (this.data.fingerState !== 'countdown' || (this._fingerTouches || []).length < 2) return;
          const left = this.data.fingerCountdown - 1;
          if (left > 0) { this.setData({ fingerCountdown: left }); this.buzz(); this.tickFingerTimer(); }
          else { const chosen = E.pick(this._fingerTouches); const selected = this.data.fingerPoints.find(p => p.id === chosen.id); this.setData({ fingerState: 'chosen', fingerCountdown: 0, fingerWinner: chosen.id, fingerWinnerLabel: selected ? selected.label : '' }); this.buzz(); }
        }, 1000);
      },
      demoFingerRoulette() {
        if ((this._fingerTouches || []).length || this.data.fingerState !== 'waiting' || !this._fingerRect) return;
        const { width, height } = this._fingerRect;
        const points = [{ id: 'demo-a', x: width * .25, y: height * .34 }, { id: 'demo-b', x: width * .7, y: height * .4 }, { id: 'demo-c', x: width * .48, y: height * .72 }];
        this._fingerTouches = points; this.setData({ fingerDemoMode: true }); this.applyFingerTouches(points);
      }
    },
    wordDeck
  };
};
