import { nextTick } from 'vue';
import { browserId } from './browser-id.mjs';
export default {
  props: { strokes: Array, canDraw: Boolean, roundKey: String, color: String, penWidth: Number, sendStroke: Function },
  data: () => ({ active: null, queued: [], shadows: {}, sending: false, sentAt: 0, disposed: false }),
  mounted() { this.resizeObserver = new ResizeObserver(() => this.paint()); this.resizeObserver.observe(this.$refs.board); this.paint(); },
  beforeUnmount() { this.disposed = true; clearTimeout(this.flushTimer); this.resizeObserver?.disconnect(); this.active = null; this.queued = []; },
  watch: {
    strokes: { deep: true, handler() { this.paint(); } },
    roundKey() { this.active = null; this.shadows = {}; this.queued = []; nextTick(() => this.paint()); },
    canDraw(value) { if (!value) { this.end(); this.queued = []; } }
  },
  methods: {
    position(event) { const r = this.$refs.board.getBoundingClientRect(); return [Math.max(0, Math.min(1, (event.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (event.clientY - r.top) / r.height))].map(n => Math.round(n * 10000) / 10000); },
    start(event) {
      if (!this.canDraw || this.active) return; event.preventDefault(); this.$refs.board.setPointerCapture(event.pointerId);
      this.active = { id: browserId(), color: this.color, width: this.penWidth, points: [this.position(event)], sent: 0, pointer: event.pointerId };
      this.shadows[this.active.id] = this.active; this.paint(); this.flushTimer = setTimeout(() => this.flush(), 140);
    },
    move(event) { if (!this.active || event.pointerId !== this.active.pointer) return; event.preventDefault(); const next = this.position(event); const last = this.active.points.at(-1); if (Math.hypot(next[0] - last[0], next[1] - last[1]) < .0025) return; this.active.points.push(next); this.paint(); if (this.active.points.length - this.active.sent >= 45) this.flush(); },
    end(event) { if (!this.active || event && event.pointerId !== this.active.pointer) return; this.flush(); this.active = null; clearTimeout(this.flushTimer); },
    flush() {
      clearTimeout(this.flushTimer); const stroke = this.active;
      if (stroke && stroke.points.length > stroke.sent) {
        const points = stroke.points.slice(stroke.sent, stroke.sent + 100); stroke.sent += points.length;
        this.queued.push({ strokeId: stroke.id, color: stroke.color, width: stroke.width, points, roundKey: this.roundKey });
      }
      this.drain(); if (this.active) this.flushTimer = setTimeout(() => this.flush(), 140);
    },
    async drain() {
      if (this.sending) return; this.sending = true;
      while (this.queued.length) {
        const chunk = this.queued.shift(); if (chunk.roundKey !== this.roundKey || !this.canDraw) continue;
        // Pointer-up can flush immediately after a timed chunk. Keep the last points
        // in order while respecting the rule service's minimum 65 ms spacing.
        const wait = Math.max(0, 80 - (Date.now() - this.sentAt));
        if (wait) await new Promise(resolve => setTimeout(resolve, wait));
        if (this.disposed || chunk.roundKey !== this.roundKey || !this.canDraw) continue;
        this.sentAt = Date.now();
        try { await this.sendStroke(chunk); } catch { this.queued = []; this.active = null; this.shadows = {}; this.paint(); break; }
      }
      this.sending = false;
    },
    paint() {
      const canvas = this.$refs.board; if (!canvas) return; const r = canvas.getBoundingClientRect(); if (!r.width) return;
      const ratio = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(r.width * ratio) || canvas.height !== Math.round(r.height * ratio)) { canvas.width = Math.round(r.width * ratio); canvas.height = Math.round(r.height * ratio); }
      const ctx = canvas.getContext('2d'); ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.fillStyle = '#f3f0e4'; ctx.fillRect(0, 0, r.width, r.height);
      const strokes = [...(this.strokes || [])];
      for (const [id, local] of Object.entries(this.shadows)) {
        const synced = strokes.findIndex(s => s.id === id);
        if (synced >= 0 && strokes[synced].points.length >= local.points.length) { if (this.active?.id !== id) delete this.shadows[id]; }
        else if (synced >= 0) strokes[synced] = local; else strokes.push(local);
      }
      for (const stroke of strokes) {
        if (!stroke.points.length) continue; ctx.strokeStyle = stroke.color; ctx.fillStyle = stroke.color; ctx.lineWidth = stroke.width * r.width / 600; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
        const [firstX, firstY] = stroke.points[0];
        if (stroke.points.length === 1) { ctx.arc(firstX * r.width, firstY * r.height, ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fill(); }
        else { ctx.moveTo(firstX * r.width, firstY * r.height); for (const [x, y] of stroke.points.slice(1)) ctx.lineTo(x * r.width, y * r.height); ctx.stroke(); }
      }
    }
  },
  template: `<canvas ref="board" class="online-drawing-board" :class="{ 'can-draw': canDraw }" :aria-label="canDraw ? '在线画板，在这里画画' : '实时同步的画板'" @pointerdown="start" @pointermove="move" @pointerup="end" @pointercancel="end" @lostpointercapture="end"></canvas>`
};
