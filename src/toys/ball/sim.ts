/**
 * The wrecking-ball toy, rules only (no screen, no sound): a heavy ball on a chain hangs from a
 * hook that follows the hand; blocks stand in buildings, break when hit hard enough, and
 * dynamite sets off its neighbours. Lengths in metres, y up, the ground at y = 0.
 */
import RAPIER from '@dimforge/rapier2d-compat';
import { makeRng, type Rng } from '../../kit/rng';

export type Mat = 'wood' | 'brick' | 'stone' | 'glass' | 'tnt';

export interface MatSpec {
  density: number;     // kg per square metre of block face
  breakSpeed: number;  // impact speed (m/s) that breaks a block as built; for dynamite, that lights it
  friction: number;
  bounce: number;
  minSide: number;     // a block whose long side is under twice this turns to dust instead of splitting
}

export const MATS: Record<Mat, MatSpec> = {
  wood:  { density: 60,  breakSpeed: 9,   friction: 0.7, bounce: 0.05, minSide: 0.35 },
  brick: { density: 110, breakSpeed: 10,  friction: 0.8, bounce: 0.02, minSide: 0.45 },
  stone: { density: 150, breakSpeed: 13,  friction: 0.8, bounce: 0.02, minSide: 0.45 },
  glass: { density: 80,  breakSpeed: 2.5, friction: 0.4, bounce: 0.02, minSide: 99 },
  tnt:   { density: 70,  breakSpeed: 3.5, friction: 0.7, bounce: 0.05, minSide: 99 },
};

/** The ball at the three stages the toy can show: the start, the middle and the end of a game. */
export interface BallSpec {
  radius: number;
  chain: number;   // length of the chain
  bonus: number;   // how much harder the ball's own hits count
}
export const BALL_POWER: BallSpec[] = [
  { radius: 0.42, chain: 3.0, bonus: 1.0 },
  { radius: 0.68, chain: 4.4, bonus: 1.4 },
  { radius: 1.0, chain: 5.8, bonus: 1.9 },
];

export const GRAVITY = 22;
export const STEP = 1 / 60;
const BALL_DENSITY = 900;
/** How the hook and the ball answer the hand. Tuned with `npm run feel -- hand`. */
export const HAND = {
  hookSpeed: 24,   // the hook never moves faster than this (m/s), so the hand cannot add endless energy
  hookPull: 24,    // how eagerly the hook closes the gap to the hand (per second)
  airDrag: 0.4,    // how fast the ball loses speed to the air (per second)
  overTop: 7,      // extra loss while the ball is above the hook (per second): it stops endless loops
};
const BALL_TOP_SPEED = 46;
const BODY_CAP = 900;      // past this many blocks, a break makes dust instead of pieces
const TOUGHER = 1.35;      // each time a block splits, its pieces are this much harder to break
const BLAST_R = 3.2;
const BLAST_KICK = 15;     // speed (m/s) a blast gives a block at its centre
const QUIET = 1.3;         // seconds without a break that end a chain

export interface Block {
  id: number;
  body: RAPIER.RigidBody;
  w: number;
  h: number;
  mat: Mat;
  mass: number;
  gen: number;       // 0 as built, 1+ a piece of a broken block
  homeX: number;     // where it stood when built (NaN for pieces)
  homeY: number;
  fuse: number;      // dynamite: seconds until it blows; -1 while not lit
  safe: number;      // seconds during which a fresh piece cannot break again
  born: number;      // sim time when made
  dead: boolean;
  pvx: number;       // speed before the current step
  pvy: number;
  pav: number;
}

export type SimEvent =
  | { t: 'hit'; x: number; y: number; e: number; mat: Mat; ball: boolean }
  | { t: 'break'; x: number; y: number; a: number; w: number; h: number; mat: Mat; dust: boolean; vx: number; vy: number }
  | { t: 'boom'; x: number; y: number; r: number }
  | { t: 'fuse'; x: number; y: number }
  | { t: 'taut'; e: number };

let ready: Promise<void> | null = null;
/** The physics engine has to load once before any world is made. */
export function initPhysics(): Promise<void> {
  return (ready ??= RAPIER.init());
}

export class BallSim {
  readonly spec: BallSpec;
  readonly rng: Rng;
  world: RAPIER.World;
  blocks: Block[] = [];
  events: SimEvent[] = [];
  time = 0;
  /** Things broken in the chain running now, and in the last finished one. */
  chain = 0;
  lastChain = 0;
  private chainLeft = 0;

  // The ball and its hook, refreshed every step.
  hookX = 0;
  hookY = 14;
  ballX = 0;
  ballY = 0;
  ballVx = 0;
  ballVy = 0;
  private tx = 0;
  private ty = 14;

  private anchor: RAPIER.RigidBody;
  private ball: RAPIER.RigidBody;
  private ballCol: RAPIER.Collider;
  private groundCol: RAPIER.Collider;
  private ballMass: number;
  private queue: RAPIER.EventQueue;
  private byCol = new Map<number, Block>();
  private pairs: number[] = [];
  private toBreak = new Map<Block, number>();
  private nextId = 1;
  private wasSlack = true;
  private dirty = false;
  private homes = 0;

  constructor(power: number, seed = 1) {
    this.spec = BALL_POWER[power];
    this.rng = makeRng(seed);
    this.world = new RAPIER.World({ x: 0, y: -GRAVITY });
    this.world.timestep = STEP;
    this.world.numSolverIterations = 8;
    this.queue = new RAPIER.EventQueue(true);

    const ground = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -1));
    this.groundCol = this.world.createCollider(RAPIER.ColliderDesc.cuboid(80, 1).setFriction(0.9).setRestitution(0.02), ground);

    const L = this.spec.chain;
    this.anchor = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(this.hookX, this.hookY));
    this.ball = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(this.hookX, this.hookY - L)
        .setCcdEnabled(true)
        .setCanSleep(false)
        .setLinearDamping(HAND.airDrag)
        .setAngularDamping(1.5),
    );
    this.ballCol = this.world.createCollider(
      RAPIER.ColliderDesc.ball(this.spec.radius)
        .setDensity(BALL_DENSITY)
        .setFriction(0.35)
        .setRestitution(0.05)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
      this.ball,
    );
    this.ballMass = this.ball.mass();
    this.world.createImpulseJoint(RAPIER.JointData.rope(L, { x: 0, y: 0 }, { x: 0, y: 0 }), this.anchor, this.ball, true);
    this.ballX = this.hookX;
    this.ballY = this.hookY - L;
  }

  free(): void {
    this.queue.free();
    this.world.free();
  }

  /** Where the hand wants the hook. */
  aim(x: number, y: number): void {
    this.tx = x;
    this.ty = Math.max(0.6, y);
  }

  /** Put the hook (and the ball under it) somewhere at once: only for the start of a site. */
  place(x: number, y: number): void {
    this.tx = this.hookX = x;
    this.ty = this.hookY = y;
    this.anchor.setTranslation({ x, y }, true);
    this.ball.setTranslation({ x, y: y - this.spec.chain }, true);
    this.ball.setLinvel({ x: 0, y: 0 }, true);
    this.ballX = x;
    this.ballY = y - this.spec.chain;
    this.ballVx = this.ballVy = 0;
  }

  addBlock(
    x: number, y: number, w: number, h: number, mat: Mat,
    o: { angle?: number; gen?: number; vx?: number; vy?: number; av?: number; awake?: boolean; home?: boolean; safe?: number } = {},
  ): Block {
    const spec = MATS[mat];
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, y)
        .setRotation(o.angle ?? 0)
        .setLinvel(o.vx ?? 0, o.vy ?? 0)
        .setAngvel(o.av ?? 0)
        .setLinearDamping(0.02)
        .setAngularDamping(0.25)
        .setSleeping(!o.awake),
    );
    const col = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(w / 2, h / 2)
        .setDensity(spec.density)
        .setFriction(spec.friction)
        .setRestitution(spec.bounce)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
      body,
    );
    const home = o.home ?? false;
    const b: Block = {
      id: this.nextId++, body, w, h, mat, mass: w * h * spec.density, gen: o.gen ?? 0,
      homeX: home ? x : NaN, homeY: home ? y : NaN,
      fuse: -1, safe: o.safe ?? 0, born: this.time, dead: false, pvx: 0, pvy: 0, pav: 0,
    };
    if (home) this.homes++;
    this.blocks.push(b);
    this.byCol.set(col.handle, b);
    return b;
  }

  /** Blocks of the site still about where they were built, and how many were built. */
  standing(): { left: number; total: number } {
    let left = 0;
    for (const b of this.blocks) {
      if (b.dead || Number.isNaN(b.homeX)) continue;
      const p = b.body.translation();
      if (Math.abs(p.x - b.homeX) < 0.75 && Math.abs(p.y - b.homeY) < 0.75) left++;
    }
    return { left, total: this.homes };
  }

  /** True while a chain is still counting. */
  get chaining(): boolean {
    return this.chainLeft > 0;
  }

  light(b: Block, delay: number): void {
    if (b.dead || b.mat !== 'tnt' || b.fuse >= 0) return;
    b.fuse = delay;
    const p = b.body.translation();
    this.events.push({ t: 'fuse', x: p.x, y: p.y });
  }

  step(): void {
    const dt = STEP;
    this.time += dt;

    // 1. The hook follows the hand, never faster than HAND.hookSpeed.
    const dx = this.tx - this.hookX;
    const dy = this.ty - this.hookY;
    const gap = Math.hypot(dx, dy);
    if (gap > 1e-6) {
      const move = Math.min(gap * Math.min(1, HAND.hookPull * dt), HAND.hookSpeed * dt);
      this.hookX += (dx / gap) * move;
      this.hookY += (dy / gap) * move;
    }
    this.anchor.setNextKinematicTranslation({ x: this.hookX, y: this.hookY });

    // 2. Remember how fast everything moved before the step: a hit is judged by that speed.
    for (const b of this.blocks) {
      if (b.safe > 0) b.safe -= dt;
      if (b.body.isSleeping()) {
        b.pvx = b.pvy = b.pav = 0;
      } else {
        const v = b.body.linvel();
        b.pvx = v.x;
        b.pvy = v.y;
        b.pav = b.body.angvel();
      }
    }
    const bpvx = this.ballVx;
    const bpvy = this.ballVy;

    // 3. Physics.
    this.world.step(this.queue);

    // 4. New contacts.
    this.pairs.length = 0;
    this.queue.drainCollisionEvents((h1, h2, started) => {
      if (started) this.pairs.push(h1, h2);
    });
    for (let i = 0; i < this.pairs.length; i += 2) this.contact(this.pairs[i], this.pairs[i + 1], bpvx, bpvy);

    // 5. Fuses.
    let blow: Block[] | null = null;
    for (const b of this.blocks) {
      if (b.fuse < 0 || b.dead) continue;
      b.fuse -= dt;
      if (b.fuse <= 0) (blow ??= []).push(b);
    }
    if (blow) for (const b of blow) this.explode(b);

    // 6. Breaks asked for by hits and blasts.
    if (this.toBreak.size) {
      for (const [b, sev] of this.toBreak) if (!b.dead) this.breakBlock(b, sev);
      this.toBreak.clear();
    }

    // 7. Blocks thrown far off the site are gone.
    for (const b of this.blocks) {
      if (b.dead) continue;
      const p = b.body.translation();
      if (Math.abs(p.x) > 34 || p.y < -4 || p.y > 60) this.remove(b);
    }
    if (this.dirty) {
      this.blocks = this.blocks.filter((b) => !b.dead);
      this.dirty = false;
    }

    // 8. The ball: a top speed, and a note when the chain snaps tight.
    const v = this.ball.linvel();
    const p = this.ball.translation();
    const speed = Math.hypot(v.x, v.y);
    let k = speed > BALL_TOP_SPEED ? BALL_TOP_SPEED / speed : 1;
    if (p.y > this.hookY) k *= Math.max(0, 1 - HAND.overTop * dt);
    if (k < 1) {
      this.ball.setLinvel({ x: v.x * k, y: v.y * k }, true);
      v.x *= k;
      v.y *= k;
    }
    this.ballX = p.x;
    this.ballY = p.y;
    this.ballVx = v.x;
    this.ballVy = v.y;
    const slack = Math.hypot(p.x - this.hookX, p.y - this.hookY) < this.spec.chain * 0.985;
    if (!slack && this.wasSlack && speed > 4) this.events.push({ t: 'taut', e: speed });
    this.wasSlack = slack;

    // 9. A chain ends after a quiet moment.
    if (this.chainLeft > 0) {
      this.chainLeft -= dt;
      if (this.chainLeft <= 0) {
        this.lastChain = this.chain;
        this.chain = 0;
      }
    }
  }

  private noteChain(): void {
    this.chain++;
    this.chainLeft = QUIET;
  }

  private remove(b: Block): void {
    if (b.dead) return;
    b.dead = true;
    this.dirty = true;
    for (let i = 0; i < b.body.numColliders(); i++) this.byCol.delete(b.body.collider(i).handle);
    this.world.removeRigidBody(b.body);
  }

  private wantBreak(b: Block, severity: number): void {
    const had = this.toBreak.get(b);
    if (had === undefined || severity > had) this.toBreak.set(b, severity);
  }

  private contact(h1: number, h2: number, bpvx: number, bpvy: number): void {
    const ballH = this.ballCol.handle;
    const groundH = this.groundCol.handle;
    const a = this.byCol.get(h1);
    const b = this.byCol.get(h2);
    const aBall = h1 === ballH;
    const bBall = h2 === ballH;
    if (!a && !b) return; // ball on ground, or bodies already gone
    if ((!a && !aBall && h1 !== groundH) || (!b && !bBall && h2 !== groundH)) return;

    // Where they touch (the first contact point; the midpoint if the engine gives none).
    let px = NaN;
    let py = NaN;
    const c1 = this.world.getCollider(h1);
    const c2 = this.world.getCollider(h2);
    if (c1 && c2) {
      this.world.contactPair(c1, c2, (m) => {
        if (Number.isNaN(px) && m.numSolverContacts() > 0) {
          const q = m.solverContactPoint(0);
          px = q.x;
          py = q.y;
        }
      });
    }
    const pa = a ? a.body.translation() : null;
    const pb = b ? b.body.translation() : null;
    if (Number.isNaN(px)) {
      const one = pa ?? pb!;
      const other = pa && pb ? pb : aBall || bBall ? { x: this.ball.translation().x, y: this.ball.translation().y } : { x: one.x, y: 0 };
      px = (one.x + other.x) / 2;
      py = (one.y + other.y) / 2;
    }

    // Speed of each side at that point, before the step.
    let avx = 0, avy = 0, bvx = 0, bvy = 0;
    let ma = Infinity, mb = Infinity;
    if (a && pa) {
      avx = a.pvx - a.pav * (py - pa.y);
      avy = a.pvy + a.pav * (px - pa.x);
      ma = a.mass;
    } else if (aBall) {
      avx = bpvx;
      avy = bpvy;
      ma = this.ballMass;
    }
    if (b && pb) {
      bvx = b.pvx - b.pav * (py - pb.y);
      bvy = b.pvy + b.pav * (px - pb.x);
      mb = b.mass;
    } else if (bBall) {
      bvx = bpvx;
      bvy = bpvy;
      mb = this.ballMass;
    }
    const rel = Math.hypot(avx - bvx, avy - bvy);
    if (rel < 1.2) return;
    const mu = ma === Infinity ? mb : mb === Infinity ? ma : (ma * mb) / (ma + mb);
    const byBall = aBall || bBall;
    this.events.push({ t: 'hit', x: px, y: py, e: 0.5 * mu * rel * rel, mat: (a ?? b)!.mat, ball: byBall });
    if (a) this.damage(a, rel, mu, bBall);
    if (b) this.damage(b, rel, mu, aBall);
  }

  /** A block takes a hit: `rel` m/s against a partner, sharing the blow by mass. */
  private damage(b: Block, rel: number, mu: number, byBall: boolean): void {
    if (b.safe > 0 || b.dead) return;
    const speed = rel * Math.sqrt(Math.min(1, mu / b.mass)) * (byBall ? this.spec.bonus : 1);
    const spec = MATS[b.mat];
    if (b.mat === 'tnt') {
      if (speed > spec.breakSpeed) this.light(b, 0.32 + this.rng() * 0.14);
      return;
    }
    const need = spec.breakSpeed * Math.pow(TOUGHER, b.gen);
    if (speed > need) this.wantBreak(b, speed / need);
  }

  private breakBlock(b: Block, severity: number): void {
    const p = b.body.translation();
    const ang = b.body.rotation();
    const v = b.body.linvel();
    const av = b.body.angvel();
    const spec = MATS[b.mat];
    const long = Math.max(b.w, b.h);
    const dust = long < spec.minSide * 2 || this.blocks.length > BODY_CAP;
    this.events.push({ t: 'break', x: p.x, y: p.y, a: ang, w: b.w, h: b.h, mat: b.mat, dust, vx: v.x, vy: v.y });
    this.remove(b);
    this.noteChain();
    if (dust) return;

    // Split across the long side, into two pieces, or three after a very hard hit.
    const alongX = b.w >= b.h;
    const three = severity > 2.4 && long >= spec.minSide * 3;
    const cuts = three ? [0, 0.25 + this.rng() * 0.15, 0.6 + this.rng() * 0.15, 1] : [0, 0.35 + this.rng() * 0.3, 1];
    const cos = Math.cos(ang), sin = Math.sin(ang);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const len = (cuts[i + 1] - cuts[i]) * long;
      const off = ((cuts[i] + cuts[i + 1]) / 2 - 0.5) * long;
      const ox = alongX ? off * cos : -off * sin;
      const oy = alongX ? off * sin : off * cos;
      this.addBlock(p.x + ox, p.y + oy, (alongX ? len : b.w) * 0.96, (alongX ? b.h : len) * 0.96, b.mat, {
        angle: ang,
        gen: b.gen + 1,
        vx: v.x - av * oy + (this.rng() - 0.5) * 1.6,
        vy: v.y + av * ox + (this.rng() - 0.5) * 1.6,
        av: av + (this.rng() - 0.5) * 4,
        awake: true,
        safe: 0.15,
      });
    }
  }

  private explode(b: Block): void {
    if (b.dead) return;
    const c = b.body.translation();
    const cx = c.x, cy = c.y;
    this.events.push({ t: 'boom', x: cx, y: cy, r: BLAST_R });
    this.remove(b);
    this.noteChain();
    for (const o of this.blocks) {
      if (o.dead) continue;
      const p = o.body.translation();
      const dx = p.x - cx, dy = p.y - cy;
      const d = Math.hypot(dx, dy);
      if (d > BLAST_R * 1.15) continue;
      if (o.mat === 'tnt') {
        this.light(o, 0.2 + 0.32 * (d / BLAST_R) + this.rng() * 0.08);
        continue;
      }
      if (d > BLAST_R) continue;
      const f = 1 - d / BLAST_R;
      const kick = BLAST_KICK * f * (0.6 + 0.4 * this.rng()) * o.mass;
      const nx = d > 0.01 ? dx / d : 0;
      const ny = d > 0.01 ? dy / d : 1;
      o.body.applyImpulse({ x: nx * kick, y: ny * kick + kick * 0.25 }, true);
      o.body.applyTorqueImpulse((this.rng() - 0.5) * kick * 0.2, true);
      if (f > 0.4) this.wantBreak(o, 1 + 2 * f);
    }
    // The ball feels it too.
    const dx = this.ballX - cx, dy = this.ballY - cy;
    const d = Math.hypot(dx, dy);
    if (d < BLAST_R && d > 0.01) {
      const kick = BLAST_KICK * 0.3 * (1 - d / BLAST_R) * this.ballMass;
      this.ball.applyImpulse({ x: (dx / d) * kick, y: (dy / d) * kick }, true);
    }
  }
}
