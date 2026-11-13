import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRoomService, withCors } from '../online/service.mjs';
class Store {
  rooms = new Map();
  async get(code) { return structuredClone(this.rooms.get(code) || null); }
  async create(room) { if (this.rooms.has(room.code)) return false; this.rooms.set(room.code, structuredClone(room)); return true; }
  async save(room, version) { await new Promise(resolve => setTimeout(resolve, 1)); if (this.rooms.get(room.code)?.version !== version) return false; this.rooms.set(room.code, structuredClone(room)); return true; }
}
function setup() {
  const store = new Store(); const handle = createRoomService(store);
  const request = async (path, data, session, headers = {}) => {
    const res = await handle(new Request('https://party.test/api' + path, { method: data ? 'POST' : 'GET', headers: { ...(data ? { 'Content-Type': 'application/json' } : {}), ...(session ? { Authorization: 'Bearer ' + session.token, 'X-Player-ID': session.playerId } : {}), ...headers }, ...(data ? { body: JSON.stringify(data) } : {}) }));
    return { status: res.status, ...(await res.json()) };
  };
  return { store, handle, request };
}
const command = (type, data = {}, requestId = crypto.randomUUID()) => ({ type, data, requestId });
test('独立设备创建加入同一个房间，刷新凭身份恢复，不向其他人泄露口令', async () => {
  const { request } = setup(); const a = await request('/rooms', { name: '老陈' }); const code = a.session.code;
  const b = await request(`/rooms/${code}/join`, { name: '小王' });
  assert.equal(a.status, 201); assert.equal(b.room.players.length, 2);
  const refreshed = await request(`/rooms/${code}/state`, null, a.session); assert.equal(refreshed.room.players.length, 2);
  assert.ok(!JSON.stringify(refreshed.room).includes(a.session.token)); assert.ok(!JSON.stringify(refreshed.room).includes(b.session.token));
  assert.ok(refreshed.room.players.every(p => !('tokenHash' in p)));
  const unauthorized = await request(`/rooms/${code}/state`); assert.equal(unauthorized.status, 401);
  const forged = await request(`/rooms/${code}/state`, null, { ...b.session, playerId: a.session.playerId }); assert.equal(forged.status, 401);
});
test('请求超时重发同一个操作号不会多加一次消息，并发加入和准备不会覆盖彼此', async () => {
  const { request } = setup(); const a = await request('/rooms', { name: '房主' }); const code = a.session.code;
  const joined = await Promise.all(Array.from({ length: 7 }, (_, i) => request(`/rooms/${code}/join`, { name: '朋友' + i })));
  assert.ok(joined.every(p => p.status === 200));
  await Promise.all(joined.map(p => request(`/rooms/${code}/actions`, command('ready', { ready: true }), p.session)));
  const ready = await request(`/rooms/${code}/state`, null, a.session); assert.equal(ready.room.players.length, 8); assert.ok(ready.room.players.every(p => p.ready));
  const action = command('chat', { text: '你好，大家' });
  const duplicates = await Promise.all([request(`/rooms/${code}/actions`, action, a.session), request(`/rooms/${code}/actions`, action, a.session)]);
  assert.ok(duplicates.every(p => p.status === 200)); const final = await request(`/rooms/${code}/state`, null, a.session);
  assert.equal(final.room.messages.filter(m => m.text === '你好，大家').length, 1);
});
test('房间不能超员、重名或中途加入，只有房主能换游戏和开局', async () => {
  const { request } = setup(); const a = await request('/rooms', { name: '房主' }); const code = a.session.code;
  const b = await request(`/rooms/${code}/join`, { name: '小王' }); assert.equal((await request(`/rooms/${code}/join`, { name: '小王' })).status, 400);
  assert.equal((await request(`/rooms/${code}/actions`, command('select', { gameId: 'truth' }), b.session)).status, 403);
  await request(`/rooms/${code}/actions`, command('ready', { ready: true }), b.session);
  assert.equal((await request(`/rooms/${code}/actions`, command('start'), a.session)).room.status, 'playing');
  assert.equal((await request(`/rooms/${code}/join`, { name: '晚到' })).status, 400);
  await request(`/rooms/${code}/actions`, command('lobby'), a.session);
  for (let i = 0; i < 10; i++) await request(`/rooms/${code}/join`, { name: '朋友' + i });
  assert.equal((await request(`/rooms/${code}/join`, { name: '第13位' })).status, 400);
});
test('过期房间不可恢复，错误及跨域响应不暴露服务端内容', async () => {
  const { store, request, handle } = setup(); const a = await request('/rooms', { name: '朋友' }); store.rooms.get(a.session.code).expiresAt = 0;
  assert.equal((await request(`/rooms/${a.session.code}/state`, null, a.session)).status, 404);
  const cors = withCors(handle);
  const bad = await cors(new Request('https://party.test/api/health', { headers: { Origin: 'https://unknown.test' } })); assert.equal(bad.status, 403);
  const allowed = await cors(new Request('https://party.test/api/health', { headers: { Origin: 'https://cyijie788-coder.github.io' } })); assert.equal(allowed.headers.get('Access-Control-Allow-Origin'), 'https://cyijie788-coder.github.io');
  assert.equal(allowed.headers.get('Cache-Control'), 'no-store');
});
