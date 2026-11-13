import { createRoomService } from './service-core.mjs';

const PREFIX = 'nanrenbang-phone-v1-';
const HOST_STORAGE = 'nanrenbang-phone-host-v1:';
const connectionError = () => new Error('暂时无法与房主直连。请房主保持页面在前台，双方切换 Wi-Fi 或移动网络后重试');
const errorWithStatus = (message, status) => Object.assign(new Error(message), { status });
const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export class PhoneRoomStore {
  constructor(storage, initial = null) { this.storage = storage; this.room = clone(initial); }
  async get(code) { return this.room?.code === code ? clone(this.room) : null; }
  persist() { try { if (this.room) this.storage?.setItem(HOST_STORAGE + this.room.code, JSON.stringify(this.room)); } catch {} }
  async create(room) { if (this.room) return false; this.room = clone(room); this.persist(); return true; }
  async save(room, version) {
    if (this.room?.code !== room.code || this.room.version !== version) return false;
    this.room = clone(room); this.persist(); return true;
  }
  clear() { try { if (this.room) this.storage?.removeItem(HOST_STORAGE + this.room.code); } catch {} this.room = null; }
}

async function defaultPeer(id) {
  const { Peer } = await import('peerjs');
  return new Peer(id, { debug: 0, secure: true, config: { iceServers: [
    { urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:stun.l.google.com:19302' }
  ] } });
}

// Only the host runs the rule service. Every guest gets its own authenticated view.
// The public PeerServer brokers connections; no game records or secrets are sent there.
export class PeerRoomTransport {
  constructor({ engine, createPeer = defaultPeer, storage, onEnded = () => {}, timeoutMs = 16000 } = {}) {
    this.engine = engine; this.createPeer = createPeer; this.onEnded = onEnded; this.timeoutMs = timeoutMs;
    try { this.storage = storage || sessionStorage; } catch { this.storage = storage; }
    this.pending = new Map(); this.channels = new Set(); this.epoch = 0; this.serial = 0;
  }
  async openPeer(id) {
    const epoch = this.epoch;
    const peer = await this.createPeer(id);
    if (epoch !== this.epoch) { peer.destroy(); throw connectionError(); }
    this.peer = peer;
    await new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => finish(connectionError()), this.timeoutMs);
      const finish = error => { if (settled) return; settled = true; clearTimeout(timer); error ? reject(error) : resolve(); };
      peer.on('open', () => finish());
      peer.on('error', error => {
        if (!settled) finish(Object.assign(connectionError(), { type: error.type }));
        else if (error.type === 'peer-unavailable') this.failPending(connectionError());
      });
      peer.on('disconnected', () => {
        clearTimeout(this.signalTimer);
        this.signalTimer = setTimeout(() => { if (epoch === this.epoch && !peer.destroyed && peer.disconnected) { try { peer.reconnect(); } catch {} } }, 1500);
      });
    }).catch(error => { peer.destroy(); if (this.peer === peer) this.peer = null; throw error; });
    return peer;
  }
  async hostRequest(path, { method = 'GET', body, session = null } = {}) {
    const headers = { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(session ? { Authorization: 'Bearer ' + session.token, 'X-Player-ID': session.playerId } : {}) };
    const response = await this.handle(new Request('https://phone-room.invalid/api' + path, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) }));
    const payload = await response.json();
    if (!response.ok) throw errorWithStatus(payload.error, response.status);
    return payload;
  }
  serve(peer) {
    peer.on('connection', connection => {
      if (this.channels.size >= 18) { connection.close(); return; }
      this.channels.add(connection); let windowAt = 0, count = 0, running = 0;
      connection.on('close', () => this.channels.delete(connection));
      connection.on('error', () => { this.channels.delete(connection); connection.close(); });
      connection.on('data', async packet => {
        if (!packet || packet.kind !== 'rpc' || typeof packet.id !== 'string' || packet.id.length > 80) return;
        const reply = data => { if (connection.open) connection.send({ kind: 'reply', id: packet.id, ...data }); };
        if (running >= 8) { reply({ error: '房间正在同步，请稍后重试', status: 429 }); return; }
        const now = Date.now(); if (now - windowAt > 1000) { windowAt = now; count = 0; }
        if (++count > 40) { reply({ error: '操作较快，请稍后再试', status: 429 }); return; }
        const allowed = new RegExp('^/rooms/' + this.code + '/(join|state|actions)$');
        if (!allowed.test(packet.path) || !['GET', 'POST'].includes(packet.options?.method || 'GET')) { reply({ error: '接口不存在', status: 404 }); return; }
        if (new TextEncoder().encode(JSON.stringify(packet)).byteLength > 35000) { reply({ error: '提交内容太长', status: 413 }); return; }
        running++;
        try { reply({ payload: await this.hostRequest(packet.path, packet.options) }); }
        catch (error) { reply({ error: error.message, status: error.status || 500 }); }
        finally { running--; }
      });
    });
  }
  async create(name) {
    this.close();
    for (let attempt = 0; attempt < 3; attempt++) {
      this.store = new PhoneRoomStore(this.storage); this.handle = createRoomService(this.store, this.engine);
      const payload = await this.hostRequest('/rooms', { method: 'POST', body: { name } });
      this.code = payload.session.code;
      try {
        const peer = await this.openPeer(PREFIX + this.code); this.serve(peer); this.hostSession = payload.session;
        payload.session = { ...payload.session, transport: 'peer', role: 'host' }; return payload;
      } catch (error) { this.store.clear(); if (error.type !== 'unavailable-id' || attempt === 2) throw error; }
    }
  }
  async restoreHost(session) {
    let room;
    try { room = JSON.parse(this.storage?.getItem(HOST_STORAGE + session.code) || 'null'); } catch {}
    if (!room || room.hostId !== session.playerId || room.expiresAt <= Date.now()) throw errorWithStatus('房主的房间记录已过期，请重新创建', 404);
    this.code = session.code; this.store = new PhoneRoomStore(this.storage, room); this.handle = createRoomService(this.store, this.engine);
    const payload = await this.hostRequest(`/rooms/${this.code}/state`, { session });
    for (let attempt = 0; attempt < 5; attempt++) {
      try { const peer = await this.openPeer(PREFIX + this.code); this.serve(peer); this.hostSession = session; return payload; }
      catch (error) { if (error.type !== 'unavailable-id' || attempt === 4) throw error; await pause(1200); }
    }
  }
  async connect(code) {
    if (this.connection?.open && this.code === code) return;
    if (this.connecting) return this.connecting;
    this.code = code; const epoch = this.epoch;
    const connecting = this.connecting = (async () => {
      if (!this.peer || this.peer.destroyed || this.peer.disconnected) {
        this.peer?.destroy(); await this.openPeer(undefined);
      }
      if (epoch !== this.epoch) throw connectionError();
      const connection = this.peer.connect(PREFIX + code, { reliable: true, serialization: 'binary' });
      this.connection = connection;
      connection.on('data', packet => {
        if (packet?.kind === 'ended') { this.ended = true; this.failPending(errorWithStatus('房主已结束房间，请重新创建或加入', 404)); this.onEnded('房主已结束房间，请重新创建或加入'); return; }
        if (packet?.kind !== 'reply') return;
        const pending = this.pending.get(packet.id); if (!pending) return;
        clearTimeout(pending.timer); this.pending.delete(packet.id);
        packet.error ? pending.reject(errorWithStatus(packet.error, packet.status)) : pending.resolve(packet.payload);
      });
      connection.on('close', () => { if (this.connection === connection) this.connection = null; this.failPending(connectionError()); });
      connection.on('error', () => this.failPending(connectionError()));
      await new Promise((resolve, reject) => {
        let done = false;
        const timer = setTimeout(() => finish(connectionError()), this.timeoutMs);
        const finish = error => { if (done) return; done = true; clearTimeout(timer); error ? reject(error) : resolve(); };
        connection.on('open', () => finish()); connection.on('close', () => finish(connectionError())); connection.on('error', () => finish(connectionError()));
      }).catch(error => { connection.close(); if (this.connection === connection) this.connection = null; throw error; });
    })();
    try { await connecting; } finally { if (this.connecting === connecting) this.connecting = null; }
  }
  async request(path, options = {}) {
    if (path === '/rooms' && options.method === 'POST') return this.create(options.body?.name);
    const code = path.match(/^\/rooms\/([A-Z0-9]{6})\/(join|state|actions)$/)?.[1];
    if (!code) throw errorWithStatus('房间号格式不正确', 400);
    if (options.session?.transport && options.session.transport !== 'peer') throw errorWithStatus('请重新创建手机直连房间', 401);
    if (options.session?.role === 'host' && !this.hostSession) return this.restoreHost(options.session);
    if (this.hostSession) {
      const payload = await this.hostRequest(path, options);
      if (payload.left) {
        for (const connection of this.channels) if (connection.open) connection.send({ kind: 'ended' });
        this.store.clear(); const epoch = this.epoch; setTimeout(() => { if (epoch === this.epoch) this.close(); }, 100);
      }
      return payload;
    }
    if (this.ended) throw errorWithStatus('房主已结束房间，请重新创建或加入', 404);
    await this.connect(code);
    const id = `phone-rpc-${++this.serial}-${Date.now()}`;
    const payload = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(connectionError()); }, this.timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try { this.connection.send({ kind: 'rpc', id, path, options }); }
      catch { clearTimeout(timer); this.pending.delete(id); reject(connectionError()); }
    });
    if (payload.session) payload.session = { ...payload.session, transport: 'peer', role: 'guest' };
    if (payload.left) { const epoch = this.epoch; setTimeout(() => { if (epoch === this.epoch) this.close(); }, 100); }
    return payload;
  }
  failPending(error) { for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(error); } this.pending.clear(); }
  close() {
    this.epoch++; clearTimeout(this.signalTimer); this.ended = false; this.connecting = null;
    this.failPending(connectionError()); this.connection?.close(); this.connection = null;
    for (const connection of this.channels) connection.close(); this.channels.clear();
    this.peer?.destroy(); this.peer = null; this.hostSession = null; this.handle = null; this.store = null;
  }
}
