/**
 * Particles for both toys, in screen pixels. A fixed number at most: when full, the oldest
 * is replaced, so a big chain can never slow the frame by growing the list.
 */

export const enum Kind {
  Puff,   // soft round cloud: dust, smoke
  Chip,   // small spinning solid piece
  Spark,  // bright streak along its motion (drawn with light added)
  Glow,   // soft round light (fire, a flash; drawn with light added)
  Glint,  // a small four-point star (drawn with light added)
}

export interface Particle {
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;   // seconds left
  max: number;    // seconds at birth
  size: number;   // pixels
  grow: number;   // pixels per second
  rot: number;
  spin: number;
  grav: number;   // pixels per second squared
  drag: number;   // per second
  color: string;
  alpha: number;
}

const CAP = 1600;

export class Particles {
  readonly list: Particle[] = [];
  private next = 0;
  private sprites = new Map<string, HTMLCanvasElement>();

  add(p: Particle): void {
    if (this.list.length < CAP) this.list.push(p);
    else {
      this.list[this.next] = p;
      this.next = (this.next + 1) % CAP;
    }
  }

  spawn(kind: Kind, x: number, y: number, vx: number, vy: number, life: number, size: number, color: string, o: Partial<Particle> = {}): void {
    this.add({
      kind, x, y, vx, vy, life, max: life, size, color,
      grow: 0, rot: Math.random() * 6.283, spin: 0, grav: 0, drag: 0, alpha: 1, ...o,
    });
  }

  clear(): void {
    this.list.length = 0;
    this.next = 0;
  }

  update(dt: number): void {
    const l = this.list;
    for (let i = l.length - 1; i >= 0; i--) {
      const p = l[i];
      p.life -= dt;
      if (p.life <= 0) {
        l[i] = l[l.length - 1];
        l.pop();
        continue;
      }
      const k = Math.exp(-p.drag * dt);
      p.vx *= k;
      p.vy = p.vy * k + p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
      p.size += p.grow * dt;
    }
    if (this.next >= l.length) this.next = 0;
  }

  /** A soft round sprite of one colour, drawn once and reused. */
  private sprite(color: string): HTMLCanvasElement {
    let s = this.sprites.get(color);
    if (s) return s;
    s = document.createElement('canvas');
    s.width = s.height = 64;
    const c = s.getContext('2d')!;
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, color);
    g.addColorStop(0.45, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.globalAlpha = 1;
    c.fillStyle = g;
    c.beginPath();
    c.arc(32, 32, 32, 0, 6.2832);
    c.fill();
    // Fade the outer half: draw the gradient as alpha by clearing with a second radial mask.
    c.globalCompositeOperation = 'destination-in';
    const m = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    m.addColorStop(0, 'rgba(0,0,0,1)');
    m.addColorStop(0.3, 'rgba(0,0,0,0.75)');
    m.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = m;
    c.fillRect(0, 0, 64, 64);
    this.sprites.set(color, s);
    return s;
  }

  /** Solid things first, then everything that adds light. `ctx` is in CSS pixels. */
  draw(ctx: CanvasRenderingContext2D): void {
    const l = this.list;
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < l.length; i++) {
      const p = l[i];
      if (p.kind === Kind.Puff) {
        const f = p.life / p.max;
        ctx.globalAlpha = p.alpha * (f < 0.7 ? f / 0.7 : 1) * Math.min(1, (1 - f) * 8 + 0.25);
        const s = p.size;
        ctx.drawImage(this.sprite(p.color), p.x - s, p.y - s, s * 2, s * 2);
      } else if (p.kind === Kind.Chip) {
        const f = p.life / p.max;
        ctx.globalAlpha = p.alpha * Math.min(1, f * 4);
        const c = Math.cos(p.rot), s = Math.sin(p.rot);
        ctx.save();
        ctx.transform(c, s, -s, c, p.x, p.y);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size, -p.size * 0.6, p.size * 2, p.size * 1.2);
        ctx.restore();
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 0; i < l.length; i++) {
      const p = l[i];
      const f = p.life / p.max;
      if (p.kind === Kind.Spark) {
        ctx.globalAlpha = p.alpha * Math.min(1, f * 2.5);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        ctx.stroke();
      } else if (p.kind === Kind.Glow) {
        ctx.globalAlpha = p.alpha * f;
        const s = p.size;
        ctx.drawImage(this.sprite(p.color), p.x - s, p.y - s, s * 2, s * 2);
      } else if (p.kind === Kind.Glint) {
        const k = Math.sin(Math.min(1, f) * Math.PI);
        ctx.globalAlpha = p.alpha * k;
        ctx.fillStyle = p.color;
        const s = p.size * (0.4 + 0.6 * k);
        const t = Math.max(0.6, s * 0.14);
        ctx.fillRect(p.x - s, p.y - t, s * 2, t * 2);
        ctx.fillRect(p.x - t, p.y - s, t * 2, s * 2);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}
