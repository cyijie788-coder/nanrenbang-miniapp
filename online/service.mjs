import engine from './room-engine.cjs';
import { createRoomService as createService } from './service-core.mjs';
export const createRoomService = store => createService(store, engine);

export class D1RoomStore {
  constructor(db) { this.db = db; }
  async get(code) { const row = await this.db.prepare('SELECT state FROM party_rooms WHERE code = ?').bind(code).first(); return row ? JSON.parse(row.state) : null; }
  async create(room) {
    const count = await this.db.prepare('SELECT COUNT(*) AS total FROM party_rooms WHERE created_by = ? AND created_at > ?').bind(room.creatorHash, room.createdAt - 3600000).first();
    if (count.total >= 20) return 'rate-limit';
    const response = await this.db.prepare('INSERT OR IGNORE INTO party_rooms (code, version, created_at, updated_at, expires_at, created_by, state) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(room.code, room.version, room.createdAt, room.updatedAt, room.expiresAt, room.creatorHash, JSON.stringify(room)).run();
    // Expired records are temporary game state, not account or historical data.
    await this.db.prepare('DELETE FROM party_rooms WHERE code IN (SELECT code FROM party_rooms WHERE expires_at < ? LIMIT 30)').bind(room.createdAt).run();
    return response.meta.changes === 1;
  }
  async save(room, version) {
    const response = await this.db.prepare('UPDATE party_rooms SET state = ?, version = ?, updated_at = ? WHERE code = ? AND version = ?').bind(JSON.stringify(room), room.version, room.updatedAt, room.code, version).run();
    return response.meta.changes === 1;
  }
}

export function withCors(handler, extraOrigin = '') {
  return async (request, ...args) => {
    const origin = request.headers.get('origin'); const own = new URL(request.url).origin;
    const allowed = !origin || origin === own || origin === 'https://cyijie788-coder.github.io' || origin === extraOrigin || /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}):\d+$/.test(origin);
    if (!allowed) return Response.json({ error: '这个来源不能连接房间' }, { status: 403 });
    const response = request.method === 'OPTIONS' ? new Response(null, { status: 204 }) : await handler(request, ...args);
    const headers = new Headers(response.headers);
    if (origin) headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Vary', 'Origin'); headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Player-Id');
    headers.set('Access-Control-Max-Age', '600'); headers.set('Cache-Control', 'no-store');
    headers.set('X-Content-Type-Options', 'nosniff'); headers.set('Referrer-Policy', 'no-referrer');
    return new Response(response.body, { status: response.status, headers });
  };
}
