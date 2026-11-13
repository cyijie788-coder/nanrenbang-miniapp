const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const tokenValue = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), n => n.toString(16).padStart(2, '0')).join('');
const hash = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), n => n.toString(16).padStart(2, '0')).join('');
const normalizeCode = code => String(code || '').trim().toUpperCase();
export function createRoomService(store, engine) {
  const { check, GameError, GAMES, apply, settle, view, message, secureInt } = engine;
function nickname(value) { const n = String(value || '').trim().slice(0, 12); check(n && !/[\u0000-\u001f\u007f]/.test(n), '请输入 1–12 个字的昵称'); return n; }
function publicError(error) { return { error: error instanceof GameError ? error.message : '联机服务暂时繁忙，请稍后重试' }; }
async function readBody(request) {
  check(Number(request.headers.get('content-length') || 0) <= 32768, '提交内容太长', 413);
  const reader = request.body?.getReader(); if (!reader) return {};
  let bytes = 0; const decoder = new TextDecoder(); let raw = '';
  while (true) { const next = await reader.read(); if (next.done) break; bytes += next.value.byteLength; if (bytes > 32768) { await reader.cancel(); throw new GameError('提交内容太长', 413); } raw += decoder.decode(next.value, { stream: true }); }
  raw += decoder.decode();
  try { const data = JSON.parse(raw || '{}'); check(data && typeof data === 'object' && !Array.isArray(data), '请求格式不正确'); return data; } catch (error) { if (error instanceof GameError) throw error; throw new GameError('请求格式不正确'); }
}

  async function getRoom(code, now) {
    const room = await store.get(code); check(room && room.expiresAt > now && room.players.length, '房间不存在或已过期，请重新创建', 404); return room;
  }
  async function auth(room, request) {
    const id = request.headers.get('x-player-id'); const raw = request.headers.get('authorization') || '';
    check(id && /^Bearer [a-f0-9]{48}$/.test(raw), '连接身份已失效，请重新加入房间', 401);
    const me = room.players.find(p => p.id === id);
    check(me && me.tokenHash === await hash(raw.slice(7)), '连接身份已失效，请重新加入房间', 401); return id;
  }
  async function cas(code, operation, now) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const room = await getRoom(code, now); const version = room.version;
      const result = await operation(room);
      if (result?.unchanged) return { room, ...result };
      room.version = version + 1; room.updatedAt = now;
      if (await store.save(room, version)) return { room, ...result };
    }
    throw new GameError('房间正在同步，请稍后重试', 409);
  }
  return async function handle(request) {
    const url = new URL(request.url); const now = Date.now();
    try {
      if (url.pathname === '/api/health' && request.method === 'GET') return Response.json({ ok: true, protocol: 1, games: GAMES, now });
      if (url.pathname === '/api/rooms' && request.method === 'POST') {
        const data = await readBody(request); const n = nickname(data.name); const token = tokenValue(); const id = crypto.randomUUID();
        const creatorHash = await hash(request.headers.get('cf-connecting-ip') || 'local-development');
        for (let i = 0; i < 8; i++) {
          const code = Array.from({ length: 6 }, () => alphabet[secureInt(alphabet.length)]).join('');
          const room = {
            code, version: 1, createdAt: now, updatedAt: now, expiresAt: now + 12 * 60 * 60 * 1000, creatorHash,
            hostId: id, selected: 'dice', status: 'lobby', settings: { diceCount: 5, drawSeconds: 90 }, game: null,
            players: [{ id, name: n, tokenHash: await hash(token), lastSeen: now, ready: true, score: 0 }], messages: [], recentActions: []
          };
          message(room, `${n} 创建了房间，等朋友一起加入。`, now);
          const created = await store.create(room);
          if (created === 'rate-limit') throw new GameError('创建房间较频繁，稍后再来吧', 429);
          if (created) return Response.json({ session: { code, playerId: id, token }, room: view(room, id, now) }, { status: 201 });
        }
        throw new GameError('暂时没有分配到房间号，请再试一次', 503);
      }
      const match = url.pathname.match(/^\/api\/rooms\/([A-Za-z0-9]{6})\/(join|state|actions)$/);
      check(match, '接口不存在', 404); const code = normalizeCode(match[1]); const route = match[2];
      if (route === 'join' && request.method === 'POST') {
        const data = await readBody(request); const n = nickname(data.name); const token = tokenValue(); const id = crypto.randomUUID(); const tokenHash = await hash(token);
        const result = await cas(code, room => {
          check(room.status === 'lobby', '游戏进行中，等房主回到大厅后再加入');
          check(room.players.length < 12, '房间已满，最多 12 位朋友');
          check(!room.players.some(p => p.name === n), '这个昵称已有人使用，换一个昵称吧');
          room.players.push({ id, name: n, tokenHash, ready: false, score: 0, lastSeen: now }); message(room, `${n} 加入了房间。`, now);
        }, now);
        return Response.json({ session: { code, playerId: id, token }, room: view(result.room, id, now) });
      }
      if (route === 'state' && request.method === 'GET') {
        let room = await getRoom(code, now); const id = await auth(room, request);
        if (settle(room, now)) {
          const updated = await cas(code, r => { if (!settle(r, now)) return { unchanged: true }; }, now); room = updated.room;
        }
        return Response.json({ room: view(room, id, now) });
      }
      if (route === 'actions' && request.method === 'POST') {
        const body = await readBody(request);
        check(typeof body.requestId === 'string' && /^[\w-]{10,72}$/.test(body.requestId), '操作编号无效');
        check(typeof body.type === 'string' && body.type.length <= 40, '操作类型无效');
        check(!body.data || typeof body.data === 'object' && !Array.isArray(body.data), '操作内容无效');
        const first = await getRoom(code, now); const id = await auth(first, request);
        const result = await cas(code, room => {
          const me = room.players.find(p => p.id === id); check(me, '你已离开房间', 401);
          const key = `${id}:${body.requestId}`;
          if (room.recentActions.includes(key)) return { unchanged: true };
          if (body.type === 'ping' && now - me.lastSeen < 8000 && !settle(room, now)) return { unchanged: true };
          if (!['ping', 'finger.hold', 'draw.stroke'].includes(body.type)) {
            if (now - (me.actionWindow || 0) > 1000) { me.actionWindow = now; me.actionCount = 0; }
            check((me.actionCount || 0) < 12, '操作太快，请稍等一会儿', 429); me.actionCount = (me.actionCount || 0) + 1;
          }
          if (body.type === 'draw.stroke' || body.type === 'finger.hold' && body.data?.holding) {
            const field = body.type === 'draw.stroke' ? 'strokeAt' : 'holdAt';
            check(now - (me[field] || 0) >= (field === 'strokeAt' ? 65 : 200), '正在同步，稍等一下再操作', 429); me[field] = now;
          }
          apply(room, id, body.type, body.data || {}, now);
          room.recentActions.push(key); room.recentActions = room.recentActions.slice(-160);
        }, now);
        return Response.json({ room: result.room.players.some(p => p.id === id) ? view(result.room, id, now) : null, left: !result.room.players.some(p => p.id === id) });
      }
      throw new GameError('请求方式不支持', 405);
    } catch (error) {
      if (!(error instanceof GameError)) console.error('Room service:', error.message);
      return Response.json(publicError(error), { status: error.status || 500 });
    }
  };
}
