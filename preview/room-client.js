const API = (import.meta.env.VITE_ROOM_API || '').replace(/\/$/, '');
const STORAGE = 'nanrenbang-online-session-v1';
export function savedSession() {
  try { return JSON.parse(sessionStorage.getItem(STORAGE) || 'null'); } catch { return null; }
}
export function previousSession() {
  try { return JSON.parse(localStorage.getItem(STORAGE) || 'null'); } catch { return null; }
}
function remember(session) {
  for (const key of ['sessionStorage', 'localStorage']) { try { const storage = window[key]; if (session) storage.setItem(STORAGE, JSON.stringify(session)); else storage.removeItem(STORAGE); } catch {} }
}
export class RoomClient {
  constructor(onRoom, onConnection) { this.onRoom = onRoom; this.onConnection = onConnection; this.session = null; this.running = false; this.generation = 0; this.version = 0; }
  async request(path, { method = 'GET', body, session = this.session } = {}) {
    const response = await fetch(`${API}/api${path}`, {
      method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(session ? { Authorization: `Bearer ${session.token}`, 'X-Player-Id': session.playerId } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}), cache: 'no-store', signal: AbortSignal.timeout(12000)
    });
    let payload; try { payload = await response.json(); } catch { throw new Error('联机服务暂未连接，请稍后重试'); }
    if (!response.ok) { const error = new Error(payload.error || '连接暂时中断，正在尝试重连'); error.status = response.status; throw error; }
    return payload;
  }
  receive(room) {
    if (room && room.version >= this.version) { this.version = room.version; this.onRoom(room); this.onConnection('connected'); }
  }
  async enter(kind, name, code) {
    const payload = await this.request(kind === 'create' ? '/rooms' : `/rooms/${encodeURIComponent(code.trim().toUpperCase())}/join`, { method: 'POST', body: { name }, session: null });
    this.stop(); this.session = payload.session; this.version = 0; remember(this.session); this.receive(payload.room); this.start(); return payload.room;
  }
  async resume(session) {
    this.stop(); this.session = session; this.version = 0;
    const payload = await this.request(`/rooms/${session.code}/state`); remember(session); this.receive(payload.room); this.start(); return payload.room;
  }
  start() {
    this.running = true; const generation = ++this.generation; let heartbeatAt = 0;
    const loop = async () => {
      if (!this.running || generation !== this.generation) return;
      try {
        if (Date.now() - heartbeatAt > 11000) { await this.action('ping'); heartbeatAt = Date.now(); }
        else { const payload = await this.request(`/rooms/${this.session.code}/state`); if (generation === this.generation) this.receive(payload.room); }
      } catch (error) {
        if (generation !== this.generation) return;
        this.onConnection(error.status === 401 || error.status === 404 ? 'expired' : 'reconnecting', error.message);
        if (error.status === 401 || error.status === 404) { this.stop(); remember(null); return; }
      }
      if (generation === this.generation && this.running) this.timer = setTimeout(loop, document.hidden ? 2500 : 650);
    };
    this.timer = setTimeout(loop, 650);
  }
  async action(type, data = {}) {
    if (!this.session) throw new Error('请先加入房间');
    const session = this.session; const body = { type, data, requestId: browserId() }; let payload;
    try { payload = await this.request(`/rooms/${session.code}/actions`, { method: 'POST', body, session }); }
    catch (error) {
      // One retry uses the same operation ID, so a lost response never applies an action twice.
      if (error.status) throw error;
      payload = await this.request(`/rooms/${session.code}/actions`, { method: 'POST', body, session });
    }
    if (this.session !== session) return;
    if (payload.left) { this.stop(); this.session = null; remember(null); this.onRoom(null); }
    else this.receive(payload.room);
    return payload;
  }
  forget() { this.stop(); this.session = null; remember(null); this.onRoom(null); }
  stop() { this.running = false; this.generation++; clearTimeout(this.timer); }
}
import { browserId } from './browser-id.mjs';
