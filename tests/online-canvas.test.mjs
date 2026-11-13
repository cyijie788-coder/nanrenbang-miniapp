import test from 'node:test';
import assert from 'node:assert/strict';
import Canvas from '../preview/online-canvas.js';
test('pointer-up burst keeps both stroke chunks and leaves enough time for the service limit', async () => {
  const sent = []; const context = { ...Canvas.data(), canDraw: true, roundKey: 'round-a', paint() {}, sendStroke: async chunk => { sent.push({ chunk, at: Date.now() }); } };
  context.queued.push({ strokeId: 'one-stroke', points: [[.1,.1]], roundKey: 'round-a' }, { strokeId: 'one-stroke', points: [[.8,.8]], roundKey: 'round-a' });
  await Canvas.methods.drain.call(context);
  assert.equal(sent.length, 2); assert.ok(sent[1].at - sent[0].at >= 65); assert.deepEqual(sent.flatMap(s => s.chunk.points), [[.1,.1],[.8,.8]]);
});
test('queued stroke from the old round is discarded if the round changes during the pacing wait', async () => {
  let sent = false; const context = { ...Canvas.data(), canDraw: true, roundKey: 'round-a', sentAt: Date.now(), paint() {}, sendStroke: async () => { sent = true; } };
  context.queued.push({ strokeId: 'one-stroke', points: [[.1,.1]], roundKey: 'round-a' });
  const draining = Canvas.methods.drain.call(context); context.roundKey = 'round-b'; await draining; assert.equal(sent, false);
});
