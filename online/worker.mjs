import { createRoomService, D1RoomStore, withCors } from './service.mjs';
import assets from '$embedded-assets';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      if (!env.DB) return Response.json({ error: '联机服务正在准备中，请稍后重试' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
      return withCors(createRoomService(new D1RoomStore(env.DB)))(request);
    }
    if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method not allowed', { status: 405 });
    const key = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
    const item = assets[key];
    if (!item) return new Response('页面不存在', { status: 404, headers: { 'Content-Type': 'text/plain;charset=utf-8' } });
    const bytes = Uint8Array.from(atob(item.data), c => c.charCodeAt(0));
    return new Response(request.method === 'HEAD' ? null : bytes, { headers: {
      'Content-Type': item.type,
      'Cache-Control': key === '/index.html' ? 'no-cache' : /\/index-[\w-]+\.(js|css)$/.test(key) ? 'public,max-age=31536000,immutable' : 'public,max-age=3600',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer'
    } });
  }
};
