import { beforeAll, describe, expect, it } from 'vitest';
import { BallSim, STEP, initPhysics } from '../src/toys/ball/sim';
import { buildSite, SITE_VARIANTS, SITE_WIDTH } from '../src/toys/ball/sites';

beforeAll(async () => {
  await initPhysics();
});

/** The hand crosses the site once at 10 m/s with the ball hanging low, then stays. */
function pass(power: number, variant: number) {
  const sim = new BallSim(power, 11);
  const width = buildSite(sim, power, variant);
  const y = 2.2 + sim.spec.chain;
  sim.place(-width / 2 - 6, y);
  const total = sim.standing().total;
  let breaks = 0, blasts = 0;
  for (let i = 0; i < 16 / STEP; i++) {
    const u = Math.min(1, Math.max(0, (i * STEP - 0.5) / ((width + 12) / 10)));
    sim.aim(-width / 2 - 6 + u * (width + 12), y);
    sim.step();
    for (const e of sim.events) {
      if (e.t === 'break') breaks++;
      if (e.t === 'boom') blasts++;
    }
    sim.events.length = 0;
  }
  const left = sim.standing().left;
  sim.free();
  return { total, left, breaks, blasts };
}

describe('the sites', () => {
  it('stand still when nothing touches them, and fit the view', () => {
    for (let p = 0; p < 3; p++) {
      for (let v = 0; v < SITE_VARIANTS[p]; v++) {
        const sim = new BallSim(p, 7);
        const width = buildSite(sim, p, v);
        expect(width).toBeLessThanOrEqual(SITE_WIDTH + 1);
        sim.place(-30, 20);
        const blocks = sim.blocks.length;
        for (const b of sim.blocks) b.body.wakeUp();
        for (let i = 0; i < 240; i++) sim.step();
        expect(sim.blocks.length).toBe(blocks);
        let drift = 0;
        for (const b of sim.blocks) {
          const q = b.body.translation();
          drift = Math.max(drift, Math.hypot(q.x - b.homeX, q.y - b.homeY));
        }
        expect(drift).toBeLessThan(0.5);
        sim.free();
      }
    }
  });
});

describe('the wrecking ball', () => {
  it('knocks down more of the site at each stage', () => {
    const start = pass(0, 0), middle = pass(1, 0), late = pass(2, 0);
    expect(start.breaks).toBeGreaterThan(3);
    expect(start.left / start.total).toBeLessThan(0.75);
    expect(middle.left / middle.total).toBeLessThan(0.5);
    expect(late.left / late.total).toBeLessThan(0.25);
    expect(late.blasts).toBeGreaterThan(middle.blasts);
  });

  it('does not keep looping over the hook after a quick move of the hand', () => {
    for (let p = 0; p < 3; p++) {
      const sim = new BallSim(p, 3);
      sim.place(-10, 12);
      let turned = 0, prev = 0;
      for (let i = 0; i < 60 * 8; i++) {
        sim.aim(i * STEP > 0.2 ? 10 : -10, 12);
        sim.step();
        const ang = Math.atan2(sim.ballX - sim.hookX, sim.hookY - sim.ballY); // 0 when hanging straight down
        let d = ang - prev;
        if (d > Math.PI) d -= 2 * Math.PI;
        if (d < -Math.PI) d += 2 * Math.PI;
        turned += d;
        prev = ang;
      }
      expect(Math.abs(turned) / (2 * Math.PI)).toBeLessThan(1);
      expect(Math.hypot(sim.ballX - sim.hookX, sim.ballY - sim.hookY)).toBeLessThan(sim.spec.chain + 0.3);
      sim.free();
    }
  });
});

describe('dynamite', () => {
  it('lights the next crate, one after another', () => {
    const sim = new BallSim(1, 5);
    sim.place(-30, 20);
    const crates = [0, 2.2, 4.4, 6.6].map((x) => sim.addBlock(x, 0.4, 0.8, 0.8, 'tnt'));
    sim.light(crates[0], 0.1);
    const times: number[] = [];
    for (let i = 0; i < 60 * 4; i++) {
      sim.step();
      for (const e of sim.events) if (e.t === 'boom') times.push(i * STEP);
      sim.events.length = 0;
    }
    expect(times.length).toBe(4);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThan(0.15); // slow enough to watch
    sim.free();
  });

  it('far crates stay quiet', () => {
    const sim = new BallSim(1, 5);
    sim.place(-30, 20);
    const a = sim.addBlock(0, 0.4, 0.8, 0.8, 'tnt');
    sim.addBlock(12, 0.4, 0.8, 0.8, 'tnt');
    sim.light(a, 0.1);
    let blasts = 0;
    for (let i = 0; i < 60 * 4; i++) {
      sim.step();
      for (const e of sim.events) if (e.t === 'boom') blasts++;
      sim.events.length = 0;
    }
    expect(blasts).toBe(1);
    sim.free();
  });
});
