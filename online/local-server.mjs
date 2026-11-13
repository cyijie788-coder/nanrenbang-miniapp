import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createRoomService, withCors } from './service.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const folder = path.join(root, '.room-data'); fs.mkdirSync(folder, { recursive: true });
const db = new DatabaseSync(path.join(folder, 'rooms.sqlite')); db.exec('PRAGMA journal_mode=WAL');
// Apply schema once at startup; requests never create or alter tables.
if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='party_rooms'").get()) db.exec(fs.readFileSync(path.join(root, 'drizzle/0000_party_rooms.sql'), 'utf8'));
export class SQLiteRoomStore {
  async get(code) { const row = db.prepare('SELECT state FROM party_rooms WHERE code = ?').get(code); return row ? JSON.parse(row.state) : null; }
  async create(room) {
    const count = db.prepare('SELECT COUNT(*) AS total FROM party_rooms WHERE created_by = ? AND created_at > ?').get(room.creatorHash, room.createdAt - 3600000);
    if (count.total >= 100) return 'rate-limit';
    const result = db.prepare('INSERT OR IGNORE INTO party_rooms VALUES (?, ?, ?, ?, ?, ?, ?)').run(room.code, room.version, room.createdAt, room.updatedAt, room.expiresAt, room.creatorHash, JSON.stringify(room));
    db.prepare('DELETE FROM party_rooms WHERE expires_at < ?').run(room.createdAt); return result.changes === 1;
  }
  async save(room, version) { return db.prepare('UPDATE party_rooms SET state = ?, version = ?, updated_at = ? WHERE code = ? AND version = ?').run(JSON.stringify(room), room.version, room.updatedAt, room.code, version).changes === 1; }
}
const handler = withCors(createRoomService(new SQLiteRoomStore()));
const port = Number(process.env.ROOM_PORT || 8787);
const server = http.createServer(async (req, res) => {
  try {
    const url = `http://${req.headers.host || 'localhost:' + port}${req.url}`;
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : req;
    const request = new Request(url, { method: req.method, headers: req.headers, ...(body ? { body, duplex: 'half' } : {}) });
    const response = await handler(request); res.writeHead(response.status, Object.fromEntries(response.headers)); res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: '服务暂时繁忙' })); console.error(error.message); }
});
server.listen(port, '0.0.0.0', () => console.log(`男人帮联机服务：http://localhost:${port}`));
