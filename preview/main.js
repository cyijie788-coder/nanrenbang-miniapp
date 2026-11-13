import { createApp, nextTick } from 'vue';
import wxml from '../miniprogram/pages/index/index.wxml?raw';
import appStyle from '../miniprogram/app.wxss?raw';
import pageStyle from '../miniprogram/pages/index/index.wxss?raw';
import pageSource from '../miniprogram/pages/index/index.js?raw';
import engineSource from '../miniprogram/utils/game-engine.js?raw';
import promptSource from '../miniprogram/utils/wheel-prompts.js?raw';
import extraSource from '../miniprogram/utils/party-extras.js?raw';
import drawingWordsSource from '../miniprogram/utils/drawing-words.js?raw';
import OnlineParty from './online-app';
import { savedSession } from './room-client';
import { wxmlToVue, wxssToCss, loadModule, withAssetBase } from './wxml-adapter';
import './web.css';

const style = document.createElement('style');
style.textContent = wxssToCss(appStyle + '\n' + pageStyle);
document.head.appendChild(style);
function setScale() { document.documentElement.style.setProperty('--rpx', `${Math.min(window.innerWidth, 540) / 750}px`); }
setScale();
window.addEventListener('resize', setScale);
// Keep the mobile page at app scale. Pointer events on the drawing and finger
// surfaces remain available; only the browser's default page zoom is cancelled.
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, event => event.preventDefault(), { passive: false });
}
document.addEventListener('touchmove', event => {
  if (event.touches.length > 1) event.preventDefault();
}, { passive: false });

const platform = {
  getStorageSync: key => JSON.parse(localStorage.getItem(key) || 'null'),
  setStorageSync: (key, value) => localStorage.setItem(key, JSON.stringify(value)),
  getWindowInfo: () => ({ statusBarHeight: 0, pixelRatio: devicePixelRatio || 1 }),
  nextTick: callback => nextTick(callback),
  createSelectorQuery: () => {
    let selector; let requested = {};
    const query = {
      select(value) { selector = value; return query; },
      fields(value) { requested = value; return query; },
      exec(callback) {
        const element = document.querySelector(selector);
        if (!element) { callback([null]); return; }
        const rect = element.getBoundingClientRect();
        callback([{ width: rect.width, height: rect.height, left: rect.left, top: rect.top, ...(requested.node ? { node: element } : {}) }]);
      }
    };
    return query;
  },
  vibrateShort: () => { try { if (navigator.vibrate) navigator.vibrate(12); } catch (_) {} },
  pageScrollTo: ({ scrollTop }) => window.scrollTo({ top: scrollTop, behavior: 'instant' }),
  showToast: ({ title }) => {
    document.querySelector('.web-toast')?.remove();
    const toast = document.createElement('div'); toast.className = 'web-toast'; toast.textContent = title;
    toast.setAttribute('role', 'status'); document.body.appendChild(toast); setTimeout(() => toast.remove(), 2600);
  },
  showModal: ({ title, content, confirmText, success }) => {
    const dialog = document.createElement('dialog'); dialog.className = 'web-confirm';
    const heading = document.createElement('h2'); heading.textContent = title;
    const body = document.createElement('p'); body.textContent = content;
    const actions = document.createElement('div');
    const cancel = document.createElement('button'); cancel.textContent = '取消';
    const confirm = document.createElement('button'); confirm.textContent = confirmText || '确认'; confirm.className = 'confirm-action';
    const finish = confirmed => { dialog.close(); dialog.remove(); success?.({ confirm: confirmed, cancel: !confirmed }); };
    cancel.onclick = () => finish(false); confirm.onclick = () => finish(true);
    dialog.oncancel = event => { event.preventDefault(); finish(false); };
    actions.append(cancel, confirm); dialog.append(heading, body, actions); document.body.append(dialog); dialog.showModal(); cancel.focus();
  }
};
let config;
const engine = loadModule(engineSource, { './wheel-prompts': loadModule(promptSource) });
const extraFactory = loadModule(extraSource, { './drawing-words': loadModule(drawingWordsSource) });
const browserSource = withAssetBase(pageSource, import.meta.env.BASE_URL);
new Function('Page', 'wx', 'require', browserSource)(definition => { config = definition; }, platform, id => id.includes('party-extras') ? extraFactory : engine);
const methods = Object.fromEntries(Object.entries(config).filter(([key, value]) => typeof value === 'function' && !['onLoad', 'onUnload', 'onShareAppMessage'].includes(key)));
const SinglePlayer = {
  data: () => JSON.parse(JSON.stringify(config.data)),
  computed: { data() { return this.$data; } },
  methods: {
    ...methods,
    setData(patch) { Object.assign(this.$data, patch); },
    pointerSurface(event, handler) {
      const node = event.currentTarget;
      if (!node._partyPointers) node._partyPointers = new Map();
      const rect = node.getBoundingClientRect();
      const point = { identifier: event.pointerId, x: event.clientX - rect.left, y: event.clientY - rect.top };
      if (event.type === 'pointerdown') { node._partyPointers.set(event.pointerId, point); node.setPointerCapture?.(event.pointerId); }
      else if (event.type === 'pointermove') { if (!node._partyPointers.has(event.pointerId)) return; node._partyPointers.set(event.pointerId, point); }
      else { node._partyPointers.delete(event.pointerId); }
      this[handler]({ touches: [...node._partyPointers.values()], changedTouches: [point], currentTarget: { dataset: node.dataset } });
    }
  },
  template: wxmlToVue(withAssetBase(wxml, import.meta.env.BASE_URL)),
  mounted() { config.onLoad.call(this); },
  beforeUnmount() { config.onUnload.call(this); },
  watch: {
    showPlayers(value) { document.body.classList.toggle('modal-open', value || this.showRules); if (value) nextTick(() => document.querySelector('.player-editor input')?.focus()); },
    showRules(value) { document.body.classList.toggle('modal-open', value || this.showPlayers || this.showHomePhoto); },
    showHomePhoto(value) { document.body.classList.toggle('modal-open', value || this.showPlayers || this.showRules); }
  }
};
const app = createApp({
  components: { SinglePlayer, OnlineParty },
  data: () => {
    let mode = savedSession() ? 'online' : 'single';
    try { mode = sessionStorage.getItem('nanrenbang-play-mode') || mode; } catch {}
    if (new URL(location.href).searchParams.has('room')) mode = 'online';
    return { mode, games: engine.games, assetBase: import.meta.env.BASE_URL };
  },
  methods: { changeMode(mode) { this.mode = mode; try { sessionStorage.setItem('nanrenbang-play-mode', mode); } catch {} document.body.classList.remove('modal-open'); window.scrollTo({ top: 0, behavior: 'instant' }); } },
  template: `<div><nav class="play-mode-rail" aria-label="选择游玩模式"><button :class="{selected:mode==='single'}" :aria-pressed="mode==='single'" @click="changeMode('single')">单机模式<small>一部手机，面对面玩</small></button><button :class="{selected:mode==='online'}" :aria-pressed="mode==='online'" @click="changeMode('online')">联机模式<small>各用手机，加入同一房间</small></button></nav><single-player v-if="mode==='single'" ref="single"/><online-party v-else :games="games" :asset-base="assetBase" @single="changeMode('single')"/></div>`
});
const instance = app.mount('#app');
if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
nextTick(() => window.scrollTo({ top: 0, behavior: 'instant' }));
window.addEventListener('keydown', event => { if (event.key === 'Escape') { instance.$refs.single?.closePlayers(); instance.$refs.single?.closeRules(); instance.$refs.single?.closeHomePhoto(); } });
