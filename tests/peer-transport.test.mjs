import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import engine from '../online/room-engine.cjs';
import { PeerRoomTransport, PhoneRoomStore } from '../online/peer-room-transport.mjs';
class Storage {
  values = new Map();
  getItem(key) { return this.values.get(key) || null; }
  setItem(key, value) { this.values.set(key, value); }
  removeItem(key) { this.values.delete(key); }
}
function network() {
  const peers = new Map();
  class Channel extends EventEmitter {
    open = false;
    send(data) { if (!this.open) throw new Error('closed'); const packet = structuredClone(data); queueMicrotask(() => { if (this.other.open) this.other.emit('data', packet); }); }
    close() { if (!this.open) return; this.open = false; this.other.open = false; this.emit('close'); this.other.emit('close'); }
  }
  class Peer extends EventEmitter {
    constructor(id) {
      super(); this.id = id || crypto.randomUUID(); this.connections = [];
      setTimeout(() => { if (peers.has(this.id)) this.emit('error', { type: 'unavailable-id' }); else { peers.set(this.id, this); this.emit('open', this.id); } }, 0);
    }
    connect(id) {
      const local = new Channel(), remote = new Channel(); local.other = remote; remote.other = local;
      this.connections.push(local);
      setTimeout(() => {
        const target = peers.get(id); if (!target) { local.emit('error', new Error('missing')); return; }
        target.connections.push(remote); target.emit('connection', remote); local.open = remote.open = true; remote.emit('open'); local.emit('open');
      }, 0);
      return local;
    }
    destroy() { this.destroyed = true; if (peers.get(this.id) === this) peers.delete(this.id); for (const connection of this.connections) connection.close(); }
  }
  const createPeer = async id => new Peer(id);
  const transport = storage => new PeerRoomTransport({ engine, storage: storage || new Storage(), createPeer, timeoutMs: 1000 });
  return { transport };
}
const action = (transport, session, type, data = {}, requestId = crypto.randomUUID()) => transport.request(`/rooms/${session.code}/actions`, { method: 'POST', session, body: { type, data, requestId } });
const join = (transport, code, name) => transport.request(`/rooms/${code}/join`, { method: 'POST', body: { name } });
const state = (transport, session) => transport.request(`/rooms/${session.code}/state`, { session });

test('phone-hosted room authenticates separate guests and keeps private dice and roles private', async t => {
  const net = network(), host = net.transport(), guest = net.transport();
  t.after(() => { host.close(); guest.close(); });
  const a = await host.create('房主'), b = await join(guest, a.session.code, '朋友');
  assert.equal(a.session.role, 'host'); assert.equal(b.session.role, 'guest');
  const room = (await state(guest, b.session)).room; assert.equal(room.players.length, 2);
  assert.equal(JSON.stringify(room).includes(a.session.token), false);
  await assert.rejects(state(guest, { ...b.session, playerId: a.session.playerId }), { status: 401 });
  await action(guest, b.session, 'ready', { ready: true });
  const started = await action(host, a.session, 'start'); const guard = { gameId: 'dice', instance: started.room.game.instance, round: 1 };
  await action(host, a.session, 'dice.roll', guard);
  assert.equal((await state(guest, b.session)).room.game.ownDice, null);
  assert.equal((await state(guest, b.session)).room.game.results, undefined);
  await assert.rejects(action(guest, b.session, 'lobby'), { status: 403 });
});

test('host refresh restores the same room and guests reconnect without adding another seat', async t => {
  const net = network(), storage = new Storage(), host = net.transport(storage), guest = net.transport();
  const a = await host.create('房主'), b = await join(guest, a.session.code, '朋友');
  await action(guest, b.session, 'ready', { ready: true });
  host.close();
  const refreshed = net.transport(storage); t.after(() => { refreshed.close(); guest.close(); });
  const restored = await refreshed.request(`/rooms/${a.session.code}/state`, { session: a.session });
  assert.equal(restored.room.code, a.session.code); assert.equal(restored.room.players.length, 2);
  assert.ok((await state(guest, b.session)).room.players.find(p => p.id === b.session.playerId).ready);
});

test('lost-response retries share request IDs and host exit explicitly ends guest connections', async t => {
  const net = network(), host = net.transport(); let ended = '';
  const guest = net.transport(); guest.onEnded = text => { ended = text; };
  t.after(() => { host.close(); guest.close(); });
  const a = await host.create('房主'), b = await join(guest, a.session.code, '朋友');
  const requestId = crypto.randomUUID(); await action(guest, b.session, 'chat', { text: '一条消息' }, requestId);
  await action(guest, b.session, 'chat', { text: '一条消息' }, requestId);
  assert.equal((await state(host, a.session)).room.messages.filter(m => m.text === '一条消息').length, 1);
  await action(host, a.session, 'leave'); await new Promise(resolve => setTimeout(resolve, 0));
  assert.ok(ended.includes('房主已结束')); await assert.rejects(state(guest, b.session), { status: 404 });
});

test('phone store checks versions and returns detached copies instead of shared secret objects', async () => {
  const store = new PhoneRoomStore(new Storage()); await store.create({ code: 'ABC234', version: 1, secret: 'private' });
  const first = await store.get('ABC234'); first.secret = 'modified'; assert.equal((await store.get('ABC234')).secret, 'private');
  assert.equal(await store.save({ ...first, version: 2 }, 0), false);
  assert.equal(await store.save({ ...first, version: 2 }, 1), true);
  assert.equal(await store.save({ ...first, version: 3 }, 1), false);
});
