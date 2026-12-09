/**
 * The wrecking-ball toy on screen: draws the site, turns what happened in the rules into
 * dust, sparks, shake and sound, and moves the hook with the hand.
 */
import { getKit, type Kit, type Stream } from '../../kit/audio';
import { Kind, Particles } from '../../kit/particles';
import { clamp, makeRng } from '../../kit/rng';
import { feel, Juice, type Toy } from '../../kit/stage';
import { BallSim, initPhysics, STEP, type Block, type Mat, type SimEvent } from './sim';
import { buildSite } from './sites';

interface Look {
  fill: string;
  hi: string;
  lo: string;
  chips: string[];
  dust: string;
}
const LOOK: Record<Mat, Look> = {
  wood: { fill: '#d6a064', hi: '#f3cd97', lo: '#93653a', chips: ['#d6a064', '#b9824a', '#f3cd97'], dust: 'rgba(236,212,178,0.55)' },
  brick: { fill: '#cc5a41', hi: '#ee9076', lo: '#8a3626', chips: ['#cc5a41', '#a8432f', '#ee9076'], dust: 'rgba(232,180,160,0.55)' },
  stone: { fill: '#cdc6bc', hi: '#f3eee6', lo: '#8c857b', chips: ['#cdc6bc', '#a69f95', '#f3eee6'], dust: 'rgba(230,225,216,0.55)' },
  glass: { fill: 'rgba(150,226,255,0.4)', hi: 'rgba(255,255,255,0.95)', lo: 'rgba(90,160,200,0.5)', chips: ['rgba(205,244,255,0.95)', 'rgba(140,215,250,0.85)'], dust: 'rgba(200,240,255,0.3)' },
  tnt: { fill: '#e23d4b', hi: '#ff929a', lo: '#96202b', chips: ['#e23d4b', '#2a2230', '#ffb36b'], dust: 'rgba(70,60,70,0.6)' },
};

const VIEW_W = 42;   // metres across the screen, at least
const VIEW_H = 20.5; // metres above the ground, at least
const HINT = 'Move the mouse. The ball swings on its chain.';

export class BallToy implements Toy {
  private sim: BallSim | null = null;
  private W = 960;
  private H = 540;
  private scale = 24;
  private groundY = 480;
  private sky: HTMLCanvasElement | null = null;
  private shade: HTMLCanvasElement | null = null;
  private parts = new Particles();
  private juice = new Juice();
  private acc = 0;
  private variant = 0;
  private mx = 480;
  private my = 120;
  private hint = 1;
  private age = 0;          // seconds since this site was built
  private checkIn = 0;
  private clearFor = 0;
  private banner = 0;
  private flash = 0;
  private shown = 0;        // chain number on screen
  private shownFor = 0;
  private wind: Stream | null = null;
  private px = 0;           // last drawn ball and hook, for smooth motion between steps
  private py = 0;
  private phx = 0;
  private phy = 0;
  private trail: number[] = [];
  private gone = false;

  constructor(private power: number) {
    void initPhysics().then(() => {
      if (!this.gone) this.build();
    });
  }

  setPower(p: number): void {
    this.power = p;
    this.variant = 0;
    if (this.sim) this.build();
  }

  /** A new site, the next of this stage. */
  renew(): void {
    this.variant++;
    if (this.sim) this.build();
  }

  private build(): void {
    this.sim?.free();
    const sim = new BallSim(this.power, 100 + this.variant * 17 + this.power);
    buildSite(sim, this.power, this.variant);
    const wx = clamp((this.mx - this.W / 2) / this.scale, -18, 18);
    sim.place(wx, VIEW_H - 1);
    this.sim = sim;
    this.px = this.phx = sim.hookX;
    this.phy = sim.hookY;
    this.py = sim.ballY;
    this.acc = 0;
    this.age = 0;
    this.clearFor = 0;
    this.trail.length = 0;
  }

  resize(w: number, h: number): void {
    this.W = w;
    this.H = h;
    this.groundY = h - Math.max(44, h * 0.11);
    this.scale = Math.min(w / VIEW_W, (this.groundY - 8) / VIEW_H);
    this.paintSky();
    this.paintShade();
  }

  down(): void {
    getKit()?.resume();
  }

  move(x: number, y: number): void {
    this.mx = x;
    this.my = y;
  }

  up(): void {
    /* nothing: the ball needs no button */
  }

  dispose(): void {
    this.gone = true;
    this.wind?.stop();
    this.wind = null;
    this.sim?.free();
    this.sim = null;
  }

  // ---------------------------------------------------------------- the frame

  frame(dt: number, ctx: CanvasRenderingContext2D): void {
    const sim = this.sim;
    const rate = this.juice.step(dt);
    if (sim) {
      this.age += dt;
      this.acc += dt * rate;
      let n = 0;
      while (this.acc >= STEP && n < 4) {
        this.phx = sim.hookX;
        this.phy = sim.hookY;
        this.px = sim.ballX;
        this.py = sim.ballY;
        sim.aim((this.mx - this.W / 2) / this.scale, (this.groundY - this.my) / this.scale);
        sim.step();
        this.react(sim, sim.events);
        sim.events.length = 0;
        this.acc -= STEP;
        n++;
      }
      if (n === 4) this.acc = 0;
      this.afterSteps(sim, dt);
    }
    this.parts.update(dt * rate);
    this.flash = Math.max(0, this.flash - dt * 4);
    this.banner = Math.max(0, this.banner - dt);
    this.draw(ctx);
  }

  private afterSteps(sim: BallSim, dt: number): void {
    // Wind on the ball: louder and higher the faster it flies.
    const speed = Math.hypot(sim.ballVx, sim.ballVy);
    const kit = feel.sound ? getKit() : null;
    if (kit && !this.wind) this.wind = kit.stream(0.7);
    this.wind?.set(feel.sound ? Math.min(0.2, Math.pow(speed / 30, 2) * 0.2) : 0, 170 + speed * 24);

    // The chain number: follows the chain while it runs, lingers a moment after.
    if (sim.chain >= 4) {
      this.shown = sim.chain;
      this.shownFor = 1.6;
    } else if (this.shownFor > 0) this.shownFor -= dt;

    // The next site comes by itself once nearly nothing stands.
    this.checkIn -= dt;
    if (this.checkIn <= 0) {
      this.checkIn = 0.25;
      const s = sim.standing();
      if (!sim.chaining && s.total > 0 && s.left / s.total < 0.12) this.clearFor += 0.25;
      else this.clearFor = 0;
      if (this.clearFor >= 1.5) {
        this.banner = 1.4;
        this.sweepAway(sim);
        this.variant++;
        this.build();
        if (kit) {
          kit.tone({ f: 392, dur: 0.5, gain: 0.12, type: 'triangle', wet: 0.5 });
          kit.tone({ f: 587, dur: 0.6, gain: 0.1, type: 'triangle', wet: 0.5, when: 0.09 });
        }
      }
    }
  }

  /** The old rubble goes in a line of dust along the ground. */
  private sweepAway(sim: BallSim): void {
    for (const b of sim.blocks) {
      const p = b.body.translation();
      if (Math.random() < 0.5) continue;
      this.parts.spawn(Kind.Puff, this.sx(p.x), this.sy(p.y), (Math.random() - 0.5) * 60, -20 - Math.random() * 50, 0.7 + Math.random() * 0.5, 10 + Math.random() * 14, LOOK[b.mat].dust, { grow: 22, drag: 1.5 });
    }
  }

  private sx(x: number): number {
    return this.W / 2 + x * this.scale;
  }
  private sy(y: number): number {
    return this.groundY - y * this.scale;
  }

  // ---------------------------------------------------------------- what happened → dust and sound

  private react(sim: BallSim, events: SimEvent[]): void {
    const kit = feel.sound ? getKit() : null;
    const s = this.scale;
    for (const e of events) {
      if (e.t === 'hit') {
        const x = this.sx(e.x), y = this.sy(e.y);
        const force = Math.sqrt(e.e); // about 10 for a tap, 80 and more for the ball at speed
        const pan = clamp((x / this.W) * 2 - 1, -0.8, 0.8);
        const look = LOOK[e.mat];
        if (e.ball) {
          if (this.hint > 0 && force > 25) this.hint = Math.min(this.hint, 0.99);
          const k = clamp(force / 110, 0.1, 1);
          for (let i = 0; i < 3 + k * 10; i++) {
            const a = Math.random() * 6.283, v = (40 + Math.random() * 260) * k;
            this.parts.spawn(Kind.Chip, x, y, Math.cos(a) * v, Math.sin(a) * v - 60, 0.5 + Math.random() * 0.5, 1.5 + Math.random() * 2.5, pick(look.chips), { grav: 900, spin: (Math.random() - 0.5) * 20, drag: 0.6 });
          }
          if (e.mat !== 'wood' && e.mat !== 'glass') {
            for (let i = 0; i < k * 8; i++) {
              const a = Math.random() * 6.283, v = 150 + Math.random() * 420;
              this.parts.spawn(Kind.Spark, x, y, Math.cos(a) * v, Math.sin(a) * v, 0.18 + Math.random() * 0.2, 1.6, '#ffd9a0', { grav: 500, drag: 2 });
            }
          }
          this.parts.spawn(Kind.Puff, x, y, 0, -12, 0.5, 8 + k * 16, look.dust, { grow: 40, drag: 2 });
          if (force > 45) {
            this.juice.shake(2 + k * 5);
            if (force > 85) this.juice.slow(0.3, 0.16);
          }
          if (kit && force > 12 && kit.gate('thud', 0.05)) thud(kit, k, pan);
        } else if (force > 9) {
          if (force > 16 && Math.random() < 0.5) {
            this.parts.spawn(Kind.Puff, x, y, (Math.random() - 0.5) * 30, -10, 0.45, 5 + Math.min(14, force * 0.2), look.dust, { grow: 26, drag: 2 });
          }
          if (kit && kit.gate('clack-' + e.mat, 0.028)) clack(kit, e.mat, clamp(force / 60, 0.08, 1), pan);
        }
      } else if (e.t === 'break') {
        const x = this.sx(e.x), y = this.sy(e.y);
        const pan = clamp((x / this.W) * 2 - 1, -0.8, 0.8);
        const look = LOOK[e.mat];
        const w = e.w * s, h = e.h * s;
        const c = Math.cos(-e.a), sn = Math.sin(-e.a);
        const n = clamp(Math.round((w * h) / 60), 4, e.dust ? 16 : 8);
        for (let i = 0; i < n; i++) {
          const lx = (Math.random() - 0.5) * w, ly = (Math.random() - 0.5) * h;
          const a = Math.random() * 6.283, v = 30 + Math.random() * 170;
          this.parts.spawn(
            Kind.Chip, x + c * lx - sn * ly, y + sn * lx + c * ly,
            e.vx * s * 0.5 + Math.cos(a) * v, -e.vy * s * 0.5 + Math.sin(a) * v - 50,
            0.5 + Math.random() * 0.7, 1.6 + Math.random() * (e.mat === 'glass' ? 3.4 : 2.8), pick(look.chips),
            { grav: 950, spin: (Math.random() - 0.5) * 24, drag: 0.5 },
          );
        }
        this.parts.spawn(Kind.Puff, x, y, e.vx * s * 0.2, -e.vy * s * 0.2 - 14, 0.6 + Math.random() * 0.3, Math.max(w, h) * 0.45 + 6, look.dust, { grow: 34, drag: 1.8 });
        if (e.mat === 'glass') {
          for (let i = 0; i < 4; i++) this.parts.spawn(Kind.Glint, x + (Math.random() - 0.5) * w * 2, y + (Math.random() - 0.5) * h, 0, 0, 0.25 + Math.random() * 0.3, 5 + Math.random() * 6, '#dff6ff');
          if (kit && kit.gate('glass', 0.045)) shatter(kit, pan);
        } else if (kit && kit.gate('crumble-' + e.mat, 0.04)) crumble(kit, e.mat, clamp((e.w * e.h) / 1.2, 0.2, 1), pan);
        this.hint = Math.min(this.hint, 0.99);
      } else if (e.t === 'boom') {
        const x = this.sx(e.x), y = this.sy(e.y);
        const pan = clamp((x / this.W) * 2 - 1, -0.8, 0.8);
        const r = e.r * s;
        this.parts.spawn(Kind.Glow, x, y, 0, 0, 0.24, r * 1.5, '#ffd39a');
        for (let i = 0; i < 9; i++) {
          const a = Math.random() * 6.283, v = Math.random() * r * 2.2;
          this.parts.spawn(Kind.Glow, x, y, Math.cos(a) * v, Math.sin(a) * v - 30, 0.4 + Math.random() * 0.45, r * (0.28 + Math.random() * 0.32), i % 2 ? '#ff7a2e' : '#ffb24a', { drag: 3.5, grow: -20 });
        }
        for (let i = 0; i < 7; i++) {
          const a = Math.random() * 6.283, v = Math.random() * r * 1.4;
          this.parts.spawn(Kind.Puff, x, y, Math.cos(a) * v, Math.sin(a) * v - 40, 1.1 + Math.random() * 0.9, r * (0.25 + Math.random() * 0.25), 'rgba(52,44,58,0.6)', { drag: 2.2, grow: 26, grav: -30 });
        }
        for (let i = 0; i < 26; i++) {
          const a = Math.random() * 6.283, v = r * (2 + Math.random() * 5);
          this.parts.spawn(Kind.Spark, x, y, Math.cos(a) * v, Math.sin(a) * v, 0.3 + Math.random() * 0.45, 2, i % 3 ? '#ffb347' : '#fff1c9', { grav: 700, drag: 1.6 });
        }
        this.juice.shake(9);
        this.juice.slow(0.45, 0.3);
        this.flash = feel.calm ? 0 : 0.22;
        if (kit && kit.gate('boom', 0.05)) boom(kit, pan);
        this.hint = Math.min(this.hint, 0.99);
      } else if (e.t === 'fuse') {
        const x = this.sx(e.x), y = this.sy(e.y);
        for (let i = 0; i < 6; i++) {
          const a = -Math.PI / 2 + (Math.random() - 0.5) * 2, v = 60 + Math.random() * 160;
          this.parts.spawn(Kind.Spark, x, y - 8, Math.cos(a) * v, Math.sin(a) * v, 0.25 + Math.random() * 0.25, 1.5, '#fff1c9', { grav: 500 });
        }
        if (kit && kit.gate('fuse', 0.04)) kit.noise({ f: 6500, kind: 'highpass', dur: 0.3, gain: 0.05, attack: 0.02, pan: clamp((x / this.W) * 2 - 1, -0.8, 0.8) });
      } else if (e.t === 'taut') {
        if (kit && kit.gate('taut', 0.12)) {
          const k = clamp(e.e / 30, 0.15, 1);
          kit.tone({ f: 210, f2: 150, dur: 0.07, gain: 0.07 * k, type: 'triangle' });
          kit.noise({ f: 2600, q: 3, dur: 0.035, gain: 0.05 * k });
        }
      }
    }
    void sim;
  }

  // ---------------------------------------------------------------- painting

  /** The evening sky, the sun and the far city: painted once per size. */
  private paintSky(): void {
    const c = (this.sky ??= document.createElement('canvas'));
    c.width = this.W;
    c.height = this.H;
    const g = c.getContext('2d')!;
    const gy = this.groundY;
    const sky = g.createLinearGradient(0, 0, 0, gy);
    sky.addColorStop(0, '#141737');
    sky.addColorStop(0.42, '#3a2c5c');
    sky.addColorStop(0.7, '#9a4c69');
    sky.addColorStop(0.88, '#ee8a5e');
    sky.addColorStop(1, '#ffd08a');
    g.fillStyle = sky;
    g.fillRect(0, 0, this.W, gy);

    const rng = makeRng(5);
    g.fillStyle = '#fff';
    for (let i = 0; i < 70; i++) {
      g.globalAlpha = 0.15 + rng() * 0.5;
      const r = rng() < 0.15 ? 1.4 : 0.8;
      g.fillRect(rng() * this.W, rng() * gy * 0.45, r, r);
    }
    g.globalAlpha = 1;

    // The sun, low, with a wide glow.
    const sx = this.W * 0.74, sy = gy - this.H * 0.075, sr = this.H * 0.085;
    const glow = g.createRadialGradient(sx, sy, sr * 0.5, sx, sy, sr * 5);
    glow.addColorStop(0, 'rgba(255,226,170,0.55)');
    glow.addColorStop(1, 'rgba(255,226,170,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, this.W, gy);
    g.fillStyle = '#ffe9b8';
    g.beginPath();
    g.arc(sx, sy, sr, 0, 6.2832);
    g.fill();

    // Two rows of far buildings.
    const row = (color: string, hMin: number, hMax: number, wMin: number, wMax: number, lit: number): void => {
      let x = -20;
      while (x < this.W + 20) {
        const w = wMin + rng() * (wMax - wMin);
        const h = (hMin + rng() * (hMax - hMin)) * this.H;
        g.fillStyle = color;
        g.fillRect(x, gy - h, w, h);
        g.fillStyle = 'rgba(255,208,140,0.55)';
        for (let wy = gy - h + 6; wy < gy - 6; wy += 9) {
          for (let wx = x + 4; wx < x + w - 5; wx += 8) if (rng() < lit) g.fillRect(wx, wy, 3, 4);
        }
        x += w + rng() * 10;
      }
    };
    row('#5d3f6e', 0.08, 0.3, 26, 70, 0.07);
    row('#3a2a52', 0.04, 0.17, 30, 90, 0.12);

    // A warm haze over the horizon, then the ground.
    const haze = g.createLinearGradient(0, gy - this.H * 0.2, 0, gy);
    haze.addColorStop(0, 'rgba(255,180,120,0)');
    haze.addColorStop(1, 'rgba(255,180,120,0.28)');
    g.fillStyle = haze;
    g.fillRect(0, gy - this.H * 0.2, this.W, this.H * 0.2);
    const ground = g.createLinearGradient(0, gy, 0, this.H);
    ground.addColorStop(0, '#241d3a');
    ground.addColorStop(1, '#120f22');
    g.fillStyle = ground;
    g.fillRect(0, gy, this.W, this.H - gy);
    g.fillStyle = '#5b4a78';
    g.fillRect(0, gy, this.W, 2);
  }

  /** Dark corners, to hold the eye in the middle. */
  private paintShade(): void {
    const c = (this.shade ??= document.createElement('canvas'));
    c.width = Math.ceil(this.W / 4);
    c.height = Math.ceil(this.H / 4);
    const g = c.getContext('2d')!;
    const r = Math.hypot(c.width, c.height) / 2;
    const v = g.createRadialGradient(c.width / 2, c.height / 2, r * 0.55, c.width / 2, c.height / 2, r);
    v.addColorStop(0, 'rgba(8,6,20,0)');
    v.addColorStop(1, 'rgba(8,6,20,0.5)');
    g.fillStyle = v;
    g.fillRect(0, 0, c.width, c.height);
  }

  private draw(ctx: CanvasRenderingContext2D): void {
    const { W, H } = this;
    if (this.sky) ctx.drawImage(this.sky, 0, 0, W, H);
    const sim = this.sim;
    if (!sim) {
      text(ctx, 'Loading…', W / 2, H / 2, 20, 0.7);
      return;
    }
    ctx.save();
    ctx.translate(this.juice.ox, this.juice.oy);

    const s = this.scale;
    const t = this.acc / STEP; // how far we are between two steps
    const bx = this.sx(this.px + (sim.ballX - this.px) * t);
    const by = this.sy(this.py + (sim.ballY - this.py) * t);
    const hx = this.sx(this.phx + (sim.hookX - this.phx) * t);
    const hy = this.sy(this.phy + (sim.hookY - this.phy) * t);
    const R = sim.spec.radius * s;

    // Shadow of the ball on the ground: tight when low, faint when high.
    const high = clamp((this.groundY - by) / (s * 12), 0, 1);
    ctx.fillStyle = `rgba(8,6,18,${0.4 * (1 - high)})`;
    ctx.beginPath();
    ctx.ellipse(bx, this.groundY + 3, R * (1.1 + high), R * 0.22, 0, 0, 6.2832);
    ctx.fill();

    this.drawBlocks(ctx, sim);

    // The chain: straight when tight, hanging in a curve when slack.
    const dist = Math.hypot(bx - hx, by - hy);
    const len = sim.spec.chain * s;
    const sag = dist < len ? Math.sqrt(len * len - dist * dist) * 0.42 : 0;
    const topX = bx + ((hx - bx) / (dist || 1)) * R * 0.9, topY = by + ((hy - by) / (dist || 1)) * R * 0.9;
    ctx.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass ? '#b9c2d3' : '#151826';
      ctx.lineWidth = pass ? Math.max(1.2, s * 0.05) : Math.max(3, s * 0.14);
      ctx.setLineDash(pass ? [s * 0.16, s * 0.3] : [s * 0.2, s * 0.26]);
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.quadraticCurveTo((hx + topX) / 2, (hy + topY) / 2 + sag, topX, topY);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // A smear behind a fast ball.
    const speed = Math.hypot(sim.ballVx, sim.ballVy);
    this.trail.push(bx, by);
    if (this.trail.length > 12) this.trail.splice(0, 2);
    if (speed > 9) {
      for (let i = 0; i < this.trail.length - 2; i += 2) {
        ctx.globalAlpha = (i / this.trail.length) * 0.16 * clamp((speed - 9) / 14, 0, 1);
        ctx.fillStyle = '#c9d2ff';
        ctx.beginPath();
        ctx.arc(this.trail[i], this.trail[i + 1], R * (0.6 + (0.4 * i) / this.trail.length), 0, 6.2832);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // The ball: dark iron, a cold light from above, a warm rim from the sun.
    const iron = ctx.createRadialGradient(bx - R * 0.38, by - R * 0.42, R * 0.08, bx, by, R);
    iron.addColorStop(0, '#9aa5b8');
    iron.addColorStop(0.35, '#4a5263');
    iron.addColorStop(1, '#161922');
    ctx.fillStyle = iron;
    ctx.beginPath();
    ctx.arc(bx, by, R, 0, 6.2832);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,176,112,0.75)';
    ctx.lineWidth = Math.max(1.5, R * 0.1);
    ctx.beginPath();
    ctx.arc(bx, by, R - ctx.lineWidth / 2, -0.9, 0.75);
    ctx.stroke();

    // The hook: where the hand is.
    ctx.fillStyle = '#e9eefb';
    ctx.beginPath();
    ctx.arc(hx, hy, Math.max(3.5, s * 0.16), 0, 6.2832);
    ctx.fill();
    ctx.strokeStyle = 'rgba(233,238,251,0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(hx, hy, Math.max(8, s * 0.38), 0, 6.2832);
    ctx.stroke();

    // Where the hand really is, when the heavy hook has not caught up yet.
    const lag = Math.hypot(this.mx - hx, this.my - hy);
    if (lag > s * 0.6) {
      const la = clamp((lag - s * 0.6) / (s * 2.5), 0, 1);
      ctx.strokeStyle = `rgba(233,238,251,${0.22 * la})`;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 6]);
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(this.mx, this.my);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = `rgba(233,238,251,${0.55 * la})`;
      ctx.beginPath();
      ctx.arc(this.mx, this.my, 3, 0, 6.2832);
      ctx.fill();
    }

    this.parts.draw(ctx);
    ctx.restore();

    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255,236,200,${this.flash})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (this.shade) ctx.drawImage(this.shade, 0, 0, W, H);

    // Words: the chain number, the note that a site is cleared, the one line of help.
    if (this.shownFor > 0 && this.shown >= 4) {
      const a = clamp(this.shownFor / 0.5, 0, 1);
      const pop = sim.chaining ? 1 + 0.06 * Math.sin(this.age * 18) : 1;
      text(ctx, String(this.shown), W / 2, H * 0.2, Math.min(84, 40 + this.shown * 0.5) * pop, a, '#ffe9c2');
      text(ctx, 'in one go', W / 2, H * 0.2 + 44, 15, a * 0.75, '#ffe9c2');
    }
    if (this.banner > 0) text(ctx, 'Cleared', W / 2, H * 0.4, 46, clamp(this.banner / 0.4, 0, 1), '#fff6e4');
    if (this.hint > 0) {
      if (this.hint < 1) this.hint = Math.max(0, this.hint - 0.012);
      text(ctx, HINT, W / 2, H - 22, 15, this.hint * 0.85, '#e7e2f5');
    }
  }

  private drawBlocks(ctx: CanvasRenderingContext2D, sim: BallSim): void {
    const s = this.scale;
    const edge = Math.max(1, s * 0.055);
    for (let i = 0; i < sim.blocks.length; i++) {
      const b: Block = sim.blocks[i];
      const p = b.body.translation();
      const X = this.sx(p.x), Y = this.sy(p.y);
      if (X < -60 || X > this.W + 60) continue;
      const a = -b.body.rotation();
      const look = LOOK[b.mat];
      const w = b.w * s, h = b.h * s;
      // A new site rises from the ground, left to right.
      let alpha = 1, lift = 0;
      if (b.gen === 0 && this.age < 1.2) {
        const k = clamp((this.age - (X / this.W) * 0.55) / 0.35, 0, 1);
        alpha = k;
        lift = (1 - k) * (1 - k) * 18;
      }
      const c = Math.cos(a), sn = Math.sin(a);
      ctx.save();
      ctx.transform(c, sn, -sn, c, X, Y + lift);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = look.fill;
      ctx.fillRect(-w / 2, -h / 2, w, h);
      if (w > 5 && h > 5) {
        ctx.fillStyle = look.hi;
        ctx.fillRect(-w / 2, -h / 2, w, edge);
        ctx.fillRect(-w / 2, -h / 2, edge, h);
        ctx.fillStyle = look.lo;
        ctx.fillRect(-w / 2, h / 2 - edge, w, edge);
        ctx.fillRect(w / 2 - edge, -h / 2, edge, h);
      }
      if (b.mat === 'tnt') {
        ctx.fillStyle = '#2a2230';
        ctx.fillRect(-w / 2, -h * 0.13, w, h * 0.26);
        ctx.fillStyle = '#ffd9a0';
        ctx.fillRect(-w * 0.08, -h * 0.13, w * 0.16, h * 0.26);
        if (b.fuse >= 0) {
          ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(b.fuse * 34));
          ctx.fillStyle = '#fff6dc';
          ctx.fillRect(-w / 2, -h / 2, w, h);
        }
      } else if (b.mat === 'wood' && w > 8 && h > 8) {
        ctx.fillStyle = look.lo;
        ctx.globalAlpha = alpha * 0.45;
        if (w >= h) ctx.fillRect(-w / 2 + 2, 0, w - 4, 1);
        else ctx.fillRect(0, -h / 2 + 2, 1, h - 4);
      } else if (b.mat === 'glass') {
        ctx.fillStyle = look.hi;
        ctx.globalAlpha = alpha * 0.8;
        ctx.fillRect(-w / 2, -h / 2, Math.max(1, w * 0.3), h);
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
}

function pick<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, alpha: number, color = '#fff'): void {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `700 ${Math.round(size)}px "Space Grotesk", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(10,8,24,0.55)';
  ctx.fillText(s, x, y + Math.max(1, size * 0.05));
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
  ctx.restore();
}

// ------------------------------------------------------------------ voices

/** The ball lands a hit: a low, round knock, bigger with force. */
function thud(kit: Kit, k: number, pan: number): void {
  kit.tone({ f: 120 - 30 * k, f2: 44, dur: 0.22 + 0.18 * k, gain: 0.3 + 0.5 * k, pan, wet: 0.12 });
  kit.noise({ f: 700, f2: 160, kind: 'lowpass', dur: 0.09 + 0.08 * k, gain: 0.16 + 0.3 * k, pan, wet: 0.1 });
}

/** Block on block, block on ground: a short knock whose colour says what it is made of. */
function clack(kit: Kit, mat: Mat, k: number, pan: number): void {
  const j = 0.85 + Math.random() * 0.3;
  if (mat === 'wood') {
    kit.noise({ f: 620 * j, q: 2.4, dur: 0.07, gain: 0.3 * k, pan, wet: 0.08 });
    kit.tone({ f: 250 * j, f2: 170, dur: 0.06, gain: 0.14 * k, type: 'triangle', pan });
  } else if (mat === 'glass') {
    kit.tone({ f: 2900 * j, dur: 0.09, gain: 0.07 * k, pan, wet: 0.2 });
  } else {
    kit.noise({ f: (mat === 'brick' ? 950 : 1400) * j, q: 1.4, dur: 0.05, gain: 0.3 * k, pan, wet: 0.08 });
    kit.tone({ f: 150 * j, f2: 90, dur: 0.07, gain: 0.16 * k, pan });
  }
}

/** A block gives way: a crack, then the rubble. */
function crumble(kit: Kit, mat: Mat, k: number, pan: number): void {
  const j = 0.85 + Math.random() * 0.3;
  if (mat === 'wood') {
    kit.noise({ f: 2400 * j, kind: 'highpass', dur: 0.035, gain: 0.2 * k, pan });
    kit.noise({ f: 900 * j, f2: 380, q: 1.2, dur: 0.16, gain: 0.2 * k, pan, wet: 0.12 });
  } else {
    kit.noise({ f: 1500 * j, f2: 260, kind: 'lowpass', dur: 0.2 + 0.1 * k, gain: 0.22 * k, pan, wet: 0.14 });
    kit.tone({ f: 110 * j, f2: 60, dur: 0.12, gain: 0.14 * k, pan });
  }
}

/** Glass: a spray of thin, high rings. */
function shatter(kit: Kit, pan: number): void {
  kit.noise({ f: 5200, kind: 'highpass', dur: 0.1, gain: 0.1, pan, wet: 0.2 });
  for (let i = 0; i < 4; i++) {
    kit.tone({ f: 2400 + Math.random() * 4200, dur: 0.07 + Math.random() * 0.16, gain: 0.04, when: Math.random() * 0.07, pan, wet: 0.35 });
  }
}

/** Dynamite: a deep drop under a burst of noise, with a long tail in the room. */
function boom(kit: Kit, pan: number): void {
  kit.tone({ f: 130, f2: 30, dur: 0.75, gain: 0.8, pan: pan * 0.5, wet: 0.3 });
  kit.noise({ f: 1400, f2: 110, kind: 'lowpass', dur: 0.6, gain: 0.5, pan: pan * 0.5, wet: 0.4 });
  kit.noise({ f: 3200, kind: 'highpass', dur: 0.06, gain: 0.16, pan });
}
