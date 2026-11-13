import { nextTick } from 'vue';
import { RoomClient, savedSession, previousSession } from './room-client';
import { PeerRoomClient } from './peer-room-client';
import OnlineCanvas from './online-canvas';
import './online.css';

export default {
  components: { OnlineCanvas },
  props: { games: Array, assetBase: String },
  data() { return {
    peerMode: import.meta.env.VITE_ROOM_TRANSPORT !== 'http', room: null, name: '', joinCode: new URL(location.href).searchParams.get('room')?.toUpperCase() || '',
    error: '', notice: '', busy: false, connection: 'idle', previous: previousSession(), now: Date.now(), offset: 0,
    secretVisible: false, diceVisible: false, rolling: false, filter: 'all', chat: '', answer: '', shareLink: '',
    penColor: '#182016', penWidth: 5, holding: false, confirmLeave: false,
    colors: [{ value: '#182016', label: '黑色' }, { value: '#f04e42', label: '红色' }, { value: '#3976c6', label: '蓝色' }, { value: '#388d48', label: '绿色' }, { value: '#a46bc0', label: '紫色' }],
    filters: [{ id: 'all', name: '全部词条' }, { id: 'today', name: '今日状态' }, { id: 'social', name: '微信社交' }, { id: 'life', name: '生活近况' }, { id: 'phone', name: '手机习惯' }]
  }; },
  computed: {
    game() { return this.room?.game; }, me() { return this.room?.players.find(p => p.id === this.room.me); },
    isHost() { return this.room && this.room.me === this.room.hostId; },
    selected() { return this.games.find(g => g.id === this.room?.selected); },
    isTurn() { return this.game?.currentId === this.room?.me; },
    readyCount() { return this.room?.players.filter(p => p.ready).length || 0; },
    canStart() { return this.isHost && this.room.players.length >= (this.selected?.min || 2) && this.room.players.every(p => p.ready && p.online); },
    canAct() { return this.connection === 'connected' && !this.busy; },
    ownDice() { return this.game?.ownDice; },
    isDrawer() { return this.game?.drawerId === this.room?.me; },
    clock() { return this.now - this.offset; },
    drawSeconds() { return Math.min(this.room?.settings.drawSeconds || 120, Math.max(0, Math.ceil(((this.game?.endAt || 0) - this.clock) / 1000))); },
    fingerSeconds() { return this.game?.until ? Math.min(3, Math.max(0, Math.ceil((this.game.until - this.clock) / 1000))) : 3; },
    spinning() { return this.clock < (this.game?.revealAt || 0); },
    roundKey() { return this.game ? `${this.game.instance || this.game.id}:${this.game.round}` : ''; },
    wheelEntries() { return this.game?.id === 'promptwheel' ? (this.game.candidates || []).map(p => ({ id: p.id, text: p.text })) : (this.room?.players || []).map(p => ({ id: p.id, text: p.name })); },
    matched() { return this.room?.players.filter(p => this.game?.matches?.[p.id]) || []; },
    alivePlayers() { return this.room?.players.filter(p => this.game?.alive?.includes(p.id)) || []; }
  },
  mounted() {
    const Client = this.peerMode ? PeerRoomClient : RoomClient;
    this.client = new Client(room => this.receive(room), (status, error) => { this.connection = status; if (status === 'expired') this.error = error; });
    this.clockTimer = setInterval(() => { this.now = Date.now(); }, 200);
    this.onVisibility = () => { if (document.hidden) this.releaseFinger(); };
    document.addEventListener('visibilitychange', this.onVisibility);
    this.onPageHide = () => this.client.dispose?.(); window.addEventListener('pagehide', this.onPageHide);
    this.onPageShow = event => { if (event.persisted && this.peerMode) { const session = savedSession(); if (session) this.resume(session); } }; window.addEventListener('pageshow', this.onPageShow);
    const session = savedSession(); if (session && (!this.joinCode || session.code === this.joinCode)) this.resume(session);
  },
  beforeUnmount() { this.releaseFinger(); this.client.dispose ? this.client.dispose() : this.client.stop(); clearInterval(this.clockTimer); clearInterval(this.holdTimer); clearTimeout(this.rollTimer); document.removeEventListener('visibilitychange', this.onVisibility); window.removeEventListener('pagehide', this.onPageHide); window.removeEventListener('pageshow', this.onPageShow); },
  methods: {
    image(asset) { return `${this.assetBase}assets/${asset}.png`; },
    playerName(id) { return this.room?.players.find(p => p.id === id)?.name || '一位朋友'; },
    receive(room) {
      if (!room) { this.room = null; this.connection = 'idle'; this.previous = previousSession(); return; }
      const oldKey = this.roundKey; this.offset = Date.now() - room.serverNow; this.room = room;
      if (room.game?.id === 'promptwheel') this.filter = room.game.filter;
      if (oldKey !== this.roundKey) { this.secretVisible = false; this.diceVisible = false; this.holding = false; clearInterval(this.holdTimer); this.answer = ''; }
      if (room.game?.winnerId) { this.holding = false; clearInterval(this.holdTimer); }
      nextTick(() => { const box = this.$refs.messages; if (box && document.activeElement !== this.$refs.chatInput) box.scrollTop = box.scrollHeight; });
    },
    async enter(kind) {
      if (this.busy) return; this.error = ''; this.busy = true;
      try { await this.client.enter(kind, this.name, this.joinCode); this.shareLink = ''; }
      catch (error) { this.error = error.message; } finally { this.busy = false; }
    },
    async resume(session = this.previous) {
      if (!session || this.busy) return; this.error = ''; this.busy = true;
      try { await this.client.resume(session); } catch (error) { this.error = error.message; this.client.stop(); if (error.status === 401 || error.status === 404) { this.client.forget(); this.previous = null; } }
      finally { this.busy = false; }
    },
    async send(type, data = {}, quiet = false) {
      if (!quiet && this.busy) return; if (!quiet) { this.busy = true; this.error = ''; }
      try { return await this.client.action(type, { ...(this.game ? { gameId: this.game.id, instance: this.game.instance, round: this.game.round } : {}), ...data }); }
      catch (error) { this.error = error.message; if (quiet) throw error; }
      finally { if (!quiet) this.busy = false; }
    },
    async rollDice() { if (!this.canAct) return; this.diceVisible = false; this.rolling = true; await this.send('dice.roll'); this.rollTimer = setTimeout(() => { this.rolling = false; }, 650); },
    async share() {
      const url = new URL(location.href); const version = url.searchParams.get('v'); url.search = ''; if (version) url.searchParams.set('v', version); url.searchParams.set('room', this.room.code); url.hash = ''; this.shareLink = url.href;
      try { await navigator.clipboard.writeText(this.shareLink); this.notice = '房间链接已复制，发给朋友就能加入'; }
      catch { this.notice = '长按下方链接复制，发给朋友'; }
    },
    async leave() { await this.send('leave'); this.confirmLeave = false; this.shareLink = ''; const url = new URL(location.href); url.searchParams.delete('room'); history.replaceState(null, '', url.href); },
    async postChat() { const value = this.chat.trim(); if (!value) return; this.chat = ''; await this.send('chat', { text: value }); },
    async guess() { const value = this.answer.trim(); if (!value) return; this.answer = ''; await this.send('draw.guess', { answer: value }); },
    async sendStroke(chunk) { if (chunk.roundKey !== this.roundKey) return; return this.send('draw.stroke', chunk, true); },
    labelPosition(index) { const a = ((index + .5) * 360 / Math.max(1, this.wheelEntries.length) - 90) * Math.PI / 180; return { left: `${50 + Math.cos(a) * 34}%`, top: `${50 + Math.sin(a) * 34}%` }; },
    toothPosition(index) { const a = (185 - index * 190 / 11) * Math.PI / 180; return { left: `${50 + Math.cos(a) * 36}%`, top: `${53 + Math.sin(a) * 29}%` }; },
    startFinger(event) {
      if (this.holding || !this.canAct || this.game?.winnerId) return; event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
      this.holding = true; const pulse = () => { if (this.holding) this.send('finger.hold', { holding: true }, true).catch(error => { if (![409, 429].includes(error.status)) this.releaseFinger(); }); };
      pulse(); this.holdTimer = setInterval(pulse, 650);
    },
    releaseFinger() { if (!this.holding) return; this.holding = false; clearInterval(this.holdTimer); if (this.game?.id === 'finger' && !this.game.winnerId) this.send('finger.hold', { holding: false }, true).catch(() => {}); },
    async acknowledge() { this.secretVisible = false; await this.send('secret.ack'); }
  },
  template: `
  <main class="online-party">
    <header class="online-header"><button class="online-brand" @click="$emit('single')">男人帮<span>.</span><small>MEN’S CLUB</small></button><span class="online-tag">联机模式</span></header>
    <div v-if="error" class="online-error" role="alert">{{error}}<button @click="error = ''" aria-label="关闭提示">×</button></div>
    <template v-if="!room">
      <section class="online-intro"><span class="online-eyebrow">TOGETHER, FROM ANYWHERE.</span><h1>各用手机，<br><em>一起开场。</em></h1><p>创建一个房间，把房间号或链接发给朋友。<br>同场聚会，或者隔着屏幕，都能一起玩。</p><p v-if="peerMode">无需注册。由房主手机同步，电脑可以关机。<br>房主请保持游戏页面在前台，锁屏会暂停连接。</p></section>
      <section class="online-entry" aria-label="创建或加入房间">
        <label for="online-name">你的昵称</label><input id="online-name" v-model="name" maxlength="12" placeholder="朋友们怎么称呼你？" autocomplete="nickname" @keyup.enter="enter(joinCode ? 'join' : 'create')">
        <button class="online-primary" :disabled="busy || !name.trim()" @click="enter('create')">{{busy ? '正在连接…' : '创建房间 ↗'}}</button>
        <div class="online-entry-divider">已经有房间号？</div>
        <label for="online-code">6 位房间号</label><input id="online-code" class="room-code-input" v-model="joinCode" maxlength="6" placeholder="例如 AB3D7K" autocapitalize="characters" autocomplete="off" spellcheck="false" @keyup.enter="enter('join')">
        <button class="online-outline" :disabled="busy || !name.trim() || joinCode.trim().length !== 6" @click="enter('join')">加入朋友的房间</button>
        <button v-if="previous" class="online-text" :disabled="busy" @click="resume(previous)">回到上次的房间 {{previous.code}} ↗</button>
      </section>
      <section class="online-available"><h2>十款游戏，都能联机</h2><div><span v-for="item in games" :key="item.id">{{item.name}}</span></div><p>进入房间后再选游戏。需要聊天时，也可以使用房间里的文字消息。</p></section>
    </template>
    <template v-else>
      <section class="online-room-heading"><div><span class="online-eyebrow">ROOM CODE</span><h1 class="online-room-code">{{room.code}}</h1><p>{{room.players.length}} / 12 人 <span class="connection-state" :class="connection">{{connection === 'connected' ? '已连接' : connection === 'expired' ? '房间连接已失效' : '连接中断，正在重连…'}}</span></p></div><button class="online-outline" @click="share">邀请朋友 ↗</button></section>
      <div v-if="shareLink" class="online-share"><p>{{notice}}</p><input readonly :value="shareLink" aria-label="房间分享链接" @focus="$event.target.select()"></div>
      <div v-if="connection === 'expired'" class="online-warning">{{error || '这个房间已过期或你已被移出。'}}<button class="online-text" @click="client.forget()">重新创建或加入</button></div>
      <ul class="online-members" aria-label="房间玩家"><li v-for="p in room.players" :key="p.id" :class="{'is-me':p.id === room.me, offline:!p.online}"><span class="member-avatar">{{p.name.slice(0,1)}}</span><div><strong>{{p.name}}<small v-if="p.id === room.me">你</small></strong><span>{{p.id === room.hostId ? '房主' : p.online ? '在线' : '暂时离线'}}<template v-if="room.status === 'lobby'"> / {{p.ready ? '已准备' : '未准备'}}</template><template v-if="p.score"> / {{p.score}} 分</template></span></div><button v-if="isHost && room.status === 'lobby' && p.id !== room.me" @click="send('kick',{playerId:p.id})" :disabled="!canAct" :aria-label="'移出'+p.name">×</button></li></ul>

      <section v-if="room.status === 'lobby'" class="online-lobby">
        <div class="online-section-heading"><h2>{{isHost ? '今晚玩什么？' : '等待房主选择游戏'}}</h2><span>{{readyCount}} / {{room.players.length}} 人已准备</span></div>
        <div class="online-game-grid"><button v-for="item in games" :key="item.id" :class="{selected:room.selected === item.id}" @click="send('select',{gameId:item.id})" :disabled="!isHost || !canAct" :aria-label="'选择'+item.name"><img :src="image(item.art)" alt=""><span>{{item.name}}<small>{{item.min}} 人起</small></span><b v-if="room.selected === item.id">已选择</b></button></div>
        <div class="online-settings" v-if="room.selected === 'dice'"><label for="online-dice-count">每人几颗骰子</label><select id="online-dice-count" :value="room.settings.diceCount" :disabled="!isHost || !canAct" @change="send('settings',{diceCount:Number($event.target.value)})"><option :value="1">1 颗</option><option :value="3">3 颗</option><option :value="5">5 颗，使用骰盅</option></select></div>
        <div class="online-settings" v-if="room.selected === 'draw'"><label for="online-draw-time">每轮画多久</label><select id="online-draw-time" :value="room.settings.drawSeconds" :disabled="!isHost || !canAct" @change="send('settings',{drawSeconds:Number($event.target.value)})"><option :value="60">60 秒</option><option :value="90">90 秒</option><option :value="120">120 秒</option></select></div>
        <p class="online-hint">{{selected?.desc}} 本游戏至少 {{selected?.min}} 人。</p>
        <div class="online-actions"><button class="online-outline" :disabled="!canAct" @click="send('ready',{ready:!me.ready})">{{me.ready ? '取消准备' : '我准备好了 ✓'}}</button><button v-if="isHost" class="online-primary" :disabled="!canAct || !canStart" @click="send('start')">{{room.players.length < selected?.min ? '再叫几位朋友' : readyCount < room.players.length ? '等所有人准备好' : '开始这一局 ↗'}}</button></div>
      </section>

      <section v-else-if="game" class="online-game" :key="game.id">
        <div class="online-section-heading"><h2>{{selected?.name}}</h2><span>第 {{game.round}} 轮</span></div>
        <template v-if="game.id === 'dice'">
          <p class="online-hint">每个人在自己的手机摇盅、查看。全部确认后，才统一展示结果。</p>
          <template v-if="game.phase === 'rolling'">
            <div class="online-dice-stage" :class="{shaking:rolling}">
              <button v-if="room.settings.diceCount === 5 && (!diceVisible || !ownDice)" class="online-cup" :disabled="rolling || !ownDice" @click="diceVisible=true" aria-label="打开自己的骰盅"><img :src="image('dice-cup')" alt="骰盅"><span>{{rolling ? '好运酝酿中…' : ownDice ? '点击开盅，只给自己看' : '先摇一盅，好运藏在里面'}}</span></button>
              <div v-else-if="ownDice" class="online-dice-list"><button v-for="(value,i) in ownDice.values" :key="i" class="online-die" :class="{held:ownDice.held[i]}" :disabled="!canAct || ownDice.ready" @click="send('dice.hold',{index:i,held:!ownDice.held[i]})" :aria-label="'骰子'+(i+1)+'，'+value+'点，'+(ownDice.held[i]?'已锁定':'未锁定')"><span>{{['','⚀','⚁','⚂','⚃','⚄','⚅'][value]}}</span><small>{{ownDice.held[i]?'已锁定':'点我锁定'}}</small></button><strong>{{ownDice.values.reduce((a,b)=>a+b,0)}} <small>总点数</small></strong></div>
              <div v-else class="online-placeholder">摇一下，看看今天的手气。</div>
            </div>
            <div class="online-actions"><button class="online-primary" :disabled="!canAct || rolling || ownDice?.ready" @click="rollDice">{{rolling ? '正在摇盅…' : ownDice ? '再摇一盅 ↻' : '摇骰盅 ↻'}}</button><button v-if="ownDice && room.settings.diceCount===5" class="online-outline" :disabled="rolling" @click="diceVisible=!diceVisible">{{diceVisible?'盖上骰盅 ↓':'开盅看点数 ↑'}}</button><button v-if="ownDice" class="online-outline" :disabled="!canAct || ownDice.ready || rolling" @click="send('dice.ready')">{{ownDice.ready?'已确认，等待朋友':'确认点数，准备统一开盅'}}</button></div>
            <ul class="online-progress"><li v-for="p in game.progress" :key="p.id">{{playerName(p.id)}}<span>{{p.ready?'已确认 ✓':p.rolled?'正在看自己的骰子':'还没摇盅'}}</span></li></ul>
          </template>
          <div v-else class="online-result"><h3>{{game.winners.map(playerName).join('、')}} 手气领先！</h3><ul class="online-progress"><li v-for="r in game.results" :key="r.id">{{playerName(r.id)}}<span>{{r.values.join(' + ')}} = <b>{{r.total}}</b></span></li></ul></div>
        </template>

        <template v-else-if="game.id === 'truth'">
          <p class="online-hint">现在轮到 {{playerName(game.currentId)}}。任何题目都可以跳过。</p>
          <div v-if="game.phase==='choose'" class="online-choice"><button class="online-primary" :disabled="!canAct || !isTurn" @click="send('truth.draw',{kind:'truth'})">♡ 真心话</button><button class="online-outline" :disabled="!canAct || !isTurn" @click="send('truth.draw',{kind:'dare'})">ϟ 大冒险</button></div>
          <div v-else class="online-prompt"><span>{{game.kind==='truth'?'真心话':'大冒险'}}</span><h3>{{game.prompt}}</h3><div class="online-actions" v-if="isTurn || isHost"><button class="online-primary" :disabled="!canAct" @click="send('truth.next')">完成，下一位</button><button class="online-text" :disabled="!canAct" @click="send('truth.next')">这题跳过</button></div></div>
        </template>

        <template v-else-if="game.id === 'wheel' || game.id === 'promptwheel'">
          <div v-if="game.id==='promptwheel'" class="online-filters"><button v-for="f in filters" :key="f.id" :class="{selected:filter===f.id}" :disabled="!isHost || !canAct || spinning" @click="send('wheel.filter',{filter:f.id})">{{f.name}}</button></div>
          <div class="online-wheel"><div class="online-wheel-pointer"></div><div class="online-wheel-disc" :style="{transform:'rotate('+game.rotation+'deg)'}"><img :src="image('wheel-'+(wheelEntries.length || 8))" alt="转盘盘面"><span v-for="(e,i) in wheelEntries" :key="e.id" :style="labelPosition(i)">{{e.text.length>8?e.text.slice(0,7)+'…':e.text}}</span></div><b class="online-wheel-center">✳</b></div>
          <div class="online-result" aria-live="polite"><template v-if="game.result && !spinning"><h3>{{game.id==='promptwheel'?game.result.text:playerName(game.result)+'，就是你！'}}</h3><template v-if="game.id==='promptwheel'"><p>符合这一条的朋友，点一下：</p><button class="online-outline" :disabled="!canAct" @click="send('wheel.match',{promptId:game.result.id,matches:!game.matches[room.me]})">{{game.matches[room.me]?'我符合 ✓（再点取消）':'这条说的就是我'}}</button><p>{{matched.length ? matched.map(p=>p.name).join('、')+' 符合这一条' : '等朋友举手中…'}}</p></template></template><h3 v-else>{{spinning?'好运正在转动…':'大家看同一个转盘，一起等结果。'}}</h3></div>
          <button v-if="isHost" class="online-primary" :disabled="!canAct || spinning || game.id==='promptwheel' && !game.remaining" @click="send('wheel.spin',{filter})">{{spinning?'转动中…':game.result?'再转一次 ↻':'开始转动 ↗'}}</button><p v-else class="online-hint">等待房主转动</p>
          <details v-if="game.id==='promptwheel' && wheelEntries.length" class="online-details"><summary>展开本次盘面 / {{game.remaining}} 条未抽中</summary><p v-for="p in game.candidates" :key="p.id">{{p.id}}. {{p.text}}</p></details>
        </template>

        <template v-else-if="game.id==='king' || game.id==='undercover'">
          <div class="online-secret"><p>{{game.id==='undercover'?'你的词语只有你自己能查看':'你的身份只有你自己能查看'}}</p><h3 v-if="secretVisible">{{game.id==='undercover'?game.ownWord:game.ownSecret==='KING'?'你是国王 👑':game.ownSecret+' 号'}}</h3><div v-else class="online-secret-back">?</div><button class="online-outline" @click="secretVisible=!secretVisible">{{secretVisible?'隐藏起来':'查看我的'+(game.id==='undercover'?'词语':'身份')}}</button></div>
          <template v-if="game.phase==='secret'"><p class="online-hint">{{game.ackCount}} / {{room.players.length}} 人看完牌，等所有人确认后开始。</p><button class="online-primary" :disabled="!canAct || game.acknowledged" @click="acknowledge">{{game.acknowledged?'已确认，等朋友看完':'看完了，准备开始'}}</button></template>
          <template v-else-if="game.id==='king'"><h3 class="online-big-result">{{playerName(game.kingId)}} 是本轮国王</h3><p class="online-hint">国王按号码安排大家愿意参加的小任务。</p><div v-if="game.command" class="online-prompt"><h3>{{game.command}}</h3></div><div class="online-actions"><button v-if="game.kingId===room.me" class="online-primary" :disabled="!canAct" @click="send('king.command')">{{game.command?'换个指令':'给我一个指令'}}</button><button v-if="isHost || game.kingId===room.me" class="online-outline" :disabled="!canAct" @click="send('king.next')">下一轮，重新发牌</button></div></template>
          <template v-else-if="game.phase==='discussion'"><p class="online-hint">每人描述一次，再讨论、投票。还在场的玩家：{{alivePlayers.map(p=>p.name).join('、')}}。</p><template v-if="game.alive.includes(room.me)"><h3>你认为谁是卧底？</h3><div class="online-votes"><button v-for="p in alivePlayers" :key="p.id" class="online-outline" :class="{selected:game.ownVote===p.id}" :disabled="!canAct || !!game.ownVote" @click="send('undercover.vote',{targetId:p.id})">{{p.name}}{{game.ownVote===p.id?' ✓':''}}</button></div><p class="online-hint">{{game.ownVote?'投票已提交，等待其他朋友。':'点击名字即提交，提交后不可更改。'}} {{game.voteCount}} / {{game.alive.length}} 票</p></template><p v-else class="online-hint">你已出局，继续围观朋友们的推理吧。</p></template>
          <template v-else><div class="online-result"><h3 v-if="game.victory">{{game.victory==='civilian'?'平民阵营获胜！':'卧底阵营获胜！'}}</h3><h3 v-else>{{game.eliminated ? playerName(game.eliminated.id)+' 被投出，身份是'+(game.eliminated.role==='undercover'?'卧底':'平民') : '平票，本轮没有人出局'}}</h3><ul v-if="game.revealed" class="online-progress"><li v-for="p in game.revealed" :key="p.id">{{playerName(p.id)}}<span>{{p.role==='undercover'?'卧底':'平民'}} / {{p.word}}</span></li></ul></div><button v-if="isHost && !game.victory" class="online-primary" :disabled="!canAct" @click="send('undercover.next')">下一轮讨论</button></template>
        </template>

        <template v-else-if="game.id==='seven'"><p class="online-hint">轮到 {{playerName(game.currentId)}}。7 的倍数，或者数字中含 7，记得喊过。</p><div class="online-seven-number">{{game.number}}</div><div class="online-actions" v-if="game.phase==='answer'"><button class="online-primary" :disabled="!canAct || !isTurn" @click="send('seven.answer',{pass:false})">报数 {{game.number}}</button><button class="online-outline" :disabled="!canAct || !isTurn" @click="send('seven.answer',{pass:true})">喊“过”！</button></div><button v-else-if="isTurn || isHost" class="online-primary" :disabled="!canAct" @click="send('seven.next')">知道了，继续下一位</button><p class="online-feedback" aria-live="polite">{{game.feedback}}</p><p class="online-hint">当前连续答对 {{game.streak}} 次</p></template>

        <template v-else-if="game.id==='shark'"><p class="online-hint">{{game.phase==='result'?'鲨鱼醒了！':'轮到 '+playerName(game.currentId)+'，选一颗牙齿。'}} 每局一颗机关牙，大家按同一条鲨鱼。</p><div class="online-shark" :class="{bitten:game.phase==='result'}"><div class="online-shark-mouth"></div><img :src="image('shark-face')" alt="咬手鲨鱼"><button v-for="i in 12" :key="i" :style="toothPosition(i-1)" :class="{pressed:game.pressed.includes(i-1)}" :disabled="!canAct || !isTurn || game.phase!=='playing' || game.pressed.includes(i-1)" :aria-label="i+'号牙齿'" @click="send('shark.press',{tooth:i-1})"></button><strong v-if="game.phase==='result'">CHOMP!</strong></div><h3 v-if="game.loserId" class="online-big-result">{{playerName(game.loserId)}} 被鲨鱼逮住了！</h3><button v-if="game.phase==='result' && isHost" class="online-primary" :disabled="!canAct" @click="send('shark.next')">再来一局，重新张嘴</button></template>

        <template v-else-if="game.id==='finger'"><p class="online-hint">每个人按住自己手机上的按钮，至少 2 人稳定按住 3 秒，随机选出一位朋友。</p><div class="online-finger-stage"><div v-for="p in room.players" :key="p.id" class="online-finger-person" :class="{held:game.held.includes(p.id),chosen:game.winnerId===p.id}"><span>{{p.name.slice(0,1)}}</span><strong>{{p.name}}</strong><small>{{game.winnerId===p.id?'就是你！':game.held.includes(p.id)?'正按住':'等你按住'}}</small></div></div><h3 class="online-big-result" aria-live="polite">{{game.winnerId?playerName(game.winnerId)+'，就是你！':game.until?'保持按住，'+fingerSeconds+' 秒':game.held.length+' 人已按住'}}</h3><button class="online-hold-button" :class="{holding}" :disabled="!canAct || !!game.winnerId" @pointerdown="startFinger" @pointerup="releaseFinger" @pointercancel="releaseFinger" @lostpointercapture="releaseFinger" @contextmenu.prevent>{{game.winnerId?'本轮已选出':holding?'继续按住，别松手':'按住这里，一起参与'}}</button><button v-if="isHost && game.winnerId" class="online-outline" :disabled="!canAct" @click="send('finger.next')">下一轮，重新选择</button></template>

        <template v-else-if="game.id==='draw'">
          <p class="online-hint">{{playerName(game.drawerId)}} 是本轮画手。{{game.category}}，{{game.wordLength}} 个字。<strong v-if="game.phase==='drawing'">还剩 {{drawSeconds}} 秒</strong></p>
          <template v-if="game.phase==='word'"><div v-if="isDrawer" class="online-secret"><p>先看题，再开始画。其他人看不到这道题。</p><h3>{{secretVisible?game.word:'?'}}</h3><button class="online-outline" @click="secretVisible=!secretVisible">{{secretVisible?'隐藏题目':'查看本轮题目'}}</button><div class="online-actions"><button class="online-primary" :disabled="!canAct" @click="secretVisible=false;send('draw.start')">准备好了，开始画</button><button class="online-text" :disabled="!canAct" @click="send('draw.change')">换个题目</button></div></div><div v-else class="online-placeholder">等画手看完题，画面会实时出现在这里。</div></template>
          <template v-else><online-canvas :strokes="game.strokes" :can-draw="isDrawer && game.phase==='drawing' && connection==='connected'" :round-key="roundKey" :color="penColor" :pen-width="penWidth" :send-stroke="sendStroke" />
            <div v-if="isDrawer && game.phase==='drawing'" class="online-draw-tools"><div><button v-for="c in colors" :key="c.value" :aria-label="c.label+'画笔'" :class="{selected:penColor===c.value}" :style="{background:c.value}" @click="penColor=c.value"></button><button class="online-text" @click="penColor='#f3f0e4';penWidth=22">橡皮</button></div><div><button v-for="n in [3,5,10]" :key="n" class="online-text" :class="{selected:penWidth===n}" @click="penWidth=n;penColor=== '#f3f0e4' && (penColor='#182016')">{{n===3?'细':n===5?'中':'粗'}}</button><button class="online-text" :disabled="!canAct" @click="send('draw.undo')">撤销</button><button class="online-text" :disabled="!canAct" @click="send('draw.clear')">清空</button></div><button class="online-text" @click="secretVisible=!secretVisible">{{secretVisible?game.word+'（点击隐藏）':'查看题目'}}</button><button class="online-text" :disabled="!canAct" @click="send('draw.skip')">这题跳过</button></div>
            <form v-else-if="!isDrawer && game.phase==='drawing'" class="online-guess" @submit.prevent="guess"><input v-model="answer" maxlength="40" placeholder="猜到了？输入你的答案" aria-label="你画我猜答案"><button class="online-primary" :disabled="!canAct || !answer.trim()">提交答案</button></form>
            <div v-if="game.phase==='result'" class="online-result"><h3>答案：{{game.word}}</h3><p>{{game.outcome==='guessed'?playerName(game.guesser)+' 猜中了，画手和猜中者各加 1 分':game.outcome==='timeout'?'时间到了，这轮没有加分':'本题已跳过，没有加分'}}</p><button v-if="isDrawer || isHost" class="online-primary" :disabled="!canAct" @click="send('draw.next')">下一轮，换位画手</button></div>
          </template>
        </template>
        <div class="online-round-actions"><button v-if="isHost && (game.phase==='result' && ['dice','undercover'].includes(game.id))" class="online-primary" :disabled="!canAct" @click="send('again')">再来一局</button><button v-if="isHost" class="online-text" :disabled="!canAct" @click="send('lobby')">结束本局，回房间换游戏</button></div>
      </section>

      <section class="online-chat"><h2>房间消息</h2><div ref="messages" class="online-messages" role="log" aria-label="房间消息记录"><p v-for="m in room.messages" :key="m.id" :class="{system:!m.from}"><strong v-if="m.from">{{playerName(m.from)}}：</strong>{{m.text}}</p></div><form @submit.prevent="postChat"><input ref="chatInput" v-model="chat" maxlength="160" placeholder="和房间里的朋友说句话" aria-label="房间消息"><button class="online-outline" :disabled="!canAct || !chat.trim()">发送</button></form></section>
      <footer class="online-room-footer"><template v-if="confirmLeave"><p>{{peerMode && isHost ? '你是房主，离开会结束整个房间。' : '离开后会结束当前一局，其他朋友留在房间大厅。'}}</p><button class="online-outline" :disabled="busy" @click="leave">确定离开</button><button class="online-text" @click="confirmLeave=false">继续玩</button></template><button v-else class="online-text" @click="confirmLeave=true">离开房间</button><span>{{peerMode ? '房主手机负责同步，请保持游戏在前台。房主刷新后可以恢复，主动离开会结束房间。' : '房间有效期 12 小时。刷新页面可以回到本房间。'}}</span></footer>
    </template>
  </main>`
};
