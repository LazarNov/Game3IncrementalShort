/**
 * The frame around a toy: sizes the canvas, runs the frame loop, hands over the pointer.
 * A toy only knows CSS pixels and seconds.
 */

export interface Toy {
  resize(w: number, h: number): void;
  /** Advance by `dt` seconds of real time and paint. `ctx` is already scaled to CSS pixels. */
  frame(dt: number, ctx: CanvasRenderingContext2D): void;
  down(x: number, y: number): void;
  move(x: number, y: number): void;
  up(): void;
  dispose(): void;
}

/** What the player chose for comfort. Read by the toys every frame. */
export const feel = {
  calm: typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  sound: true,
};

/** Slow motion and screen shake, both switched off by `feel.calm`. */
export class Juice {
  ox = 0;
  oy = 0;
  private amp = 0;
  private slowLeft = 0;
  private slowDur = 1;
  private slowTo = 1;

  shake(px: number): void {
    if (feel.calm) return;
    this.amp = Math.min(12, Math.max(this.amp, px));
  }

  slow(to: number, seconds: number): void {
    if (feel.calm) return;
    if (this.slowLeft > 0 && this.slowTo < to) return;
    this.slowTo = to;
    this.slowDur = seconds;
    this.slowLeft = seconds;
  }

  /** Call once per frame with real seconds; returns how fast the toy's own time runs (0..1). */
  step(real: number): number {
    this.amp *= Math.exp(-11 * real);
    if (this.amp < 0.15) this.amp = 0;
    this.ox = (Math.random() * 2 - 1) * this.amp;
    this.oy = (Math.random() * 2 - 1) * this.amp;
    if (this.slowLeft <= 0) return 1;
    this.slowLeft -= real;
    const f = Math.max(0, this.slowLeft / this.slowDur); // 1 at the start, 0 at the end
    const ease = f * f * (3 - 2 * f);
    return 1 - (1 - this.slowTo) * ease;
  }
}

export class Stage {
  private raf = 0;
  private last = 0;
  private ro: ResizeObserver;
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private w = 0;
  private h = 0;
  private stopped = false;

  constructor(private canvas: HTMLCanvasElement, private toy: Toy) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(canvas);
    this.fit();
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);
    this.raf = requestAnimationFrame(this.tick);
  }

  private fit(): void {
    const r = this.canvas.getBoundingClientRect();
    const w = Math.max(320, Math.round(r.width));
    const h = Math.max(240, Math.round(r.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.toy.resize(w, h);
  }

  private at(e: PointerEvent): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  private onDown = (e: PointerEvent): void => {
    this.canvas.setPointerCapture(e.pointerId);
    const [x, y] = this.at(e);
    this.toy.move(x, y);
    this.toy.down(x, y);
  };

  private onMove = (e: PointerEvent): void => {
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    if (list.length > 1) {
      for (const c of list) {
        const [x, y] = this.at(c);
        this.toy.move(x, y);
      }
    } else {
      const [x, y] = this.at(e);
      this.toy.move(x, y);
    }
  };

  private onUp = (): void => {
    this.toy.up();
  };

  private tick = (t: number): void => {
    if (this.stopped) return;
    const dt = this.last ? Math.min(0.05, (t - this.last) / 1000) : 1 / 60;
    this.last = t;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.toy.frame(dt, this.ctx);
    this.raf = requestAnimationFrame(this.tick);
  };

  stop(): void {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointercancel', this.onUp);
    this.toy.dispose();
  }
}
