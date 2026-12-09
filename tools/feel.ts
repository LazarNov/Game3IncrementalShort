/**
 * Measures the toy without a screen, so numbers are tuned on what happens, not on a guess.
 *   npm run feel            every site: does it stand, and what one pass of the ball knocks down
 *   npm run feel -- hand    how the ball answers the hand (a quick move, a hard left-right swing, a steady sweep)
 */
import { BallSim, HAND, STEP, initPhysics } from '../src/toys/ball/sim';
import { buildSite, SITE_VARIANTS } from '../src/toys/ball/sites';

const NAMES = ['start', 'middle', 'late'];

function ms(): number {
  return Number(process.hrtime.bigint()) / 1e6;
}

/** Does a site stand still when nothing touches it? All blocks are woken first. */
function standTest(power: number, variant: number): { blocks: number; width: number; height: number; drift: number } {
  const sim = new BallSim(power, 7);
  const width = buildSite(sim, power, variant);
  sim.place(-30, 20);
  let height = 0;
  for (const b of sim.blocks) {
    b.body.wakeUp();
    height = Math.max(height, b.homeY + b.h / 2);
  }
  const blocks = sim.blocks.length;
  for (let i = 0; i < 240; i++) sim.step();
  let drift = 0;
  for (const b of sim.blocks) {
    const p = b.body.translation();
    drift = Math.max(drift, Math.hypot(p.x - b.homeX, p.y - b.homeY));
  }
  if (sim.blocks.length !== blocks) drift = 99;
  sim.free();
  return { blocks, width, height, drift };
}

/** One pass of the ball through the site from the left, then hands off and watch. */
function swingTest(power: number, variant: number, ballHeight: number): string {
  const sim = new BallSim(power, 11);
  const width = buildSite(sim, power, variant);
  const L = sim.spec.chain;
  const y = ballHeight + L;
  sim.place(-width / 2 - 6, y);
  const total = sim.standing().total;
  let booms = 0, breaks = 0, peakBodies = 0, peakSpeed = 0, worst = 0, lastEvent = 0, stretch = 0;
  const steps = Math.round(16 / STEP);
  for (let i = 0; i < steps; i++) {
    const t = i * STEP;
    // The hand: wait half a second, cross the site at 10 m/s (the ball hangs low), then stay.
    const u = Math.min(1, Math.max(0, (t - 0.5) / ((width + 12) / 10)));
    sim.aim(-width / 2 - 6 + u * (width + 12), y);
    const t0 = ms();
    sim.step();
    worst = Math.max(worst, ms() - t0);
    for (const e of sim.events) {
      if (e.t === 'boom') booms++;
      if (e.t === 'break') breaks++;
      if (e.t === 'boom' || e.t === 'break') lastEvent = t;
    }
    sim.events.length = 0;
    peakBodies = Math.max(peakBodies, sim.blocks.length);
    peakSpeed = Math.max(peakSpeed, Math.hypot(sim.ballVx, sim.ballVy));
    stretch = Math.max(stretch, Math.hypot(sim.ballX - sim.hookX, sim.ballY - sim.hookY) - L);
  }
  const s = sim.standing();
  sim.free();
  return (
    `  one pass at ${ballHeight} m: standing ${s.left}/${total} (${Math.round((100 * s.left) / total)}%), ` +
    `breaks ${breaks}, blasts ${booms}, last break at ${lastEvent.toFixed(1)} s, ` +
    `most blocks ${peakBodies}, ball top speed ${peakSpeed.toFixed(0)} m/s, chain stretch ${stretch.toFixed(2)} m, ` +
    `slowest step ${worst.toFixed(1)} ms`
  );
}

async function ball(): Promise<void> {
  await initPhysics();
  console.log('WRECKING BALL');
  for (let p = 0; p < 3; p++) {
    for (let v = 0; v < SITE_VARIANTS[p]; v++) {
      const s = standTest(p, v);
      console.log(
        `${NAMES[p]} site ${v}: ${s.blocks} blocks, ${s.width.toFixed(1)} m wide, ${s.height.toFixed(1)} m tall, ` +
          `drift when left alone ${s.drift.toFixed(3)} m`,
      );
      console.log(swingTest(p, v, 2.2));
    }
  }
}

/**
 * How the ball answers the hand, with nothing to hit. The ball should not keep looping over the hook,
 * and should hang calm a few seconds after the hand stops. Change HAND in src/toys/ball/sim.ts and rerun.
 */
async function hand(): Promise<void> {
  await initPhysics();
  console.log(`HAND  hook ${HAND.hookSpeed} m/s, pull ${HAND.hookPull}/s, air ${HAND.airDrag}/s, over the top ${HAND.overTop}/s`);
  const moves: Record<string, { at: (t: number) => number; stop: number }> = {
    'quick move': { at: (t) => (t > 0.2 ? 10 : -10), stop: 0.2 },
    'hard swing': { at: (t) => (t < 3 ? Math.sin(t * 2 * Math.PI * 0.9) * 5 : 0), stop: 3 },
    'steady sweep': { at: (t) => (t < 0.2 ? -10 : Math.min(10, -10 + (t - 0.2) * 14)), stop: 0.2 + 20 / 14 },
  };
  for (let p = 0; p < 3; p++) {
    for (const [name, m] of Object.entries(moves)) {
      const sim = new BallSim(p, 3);
      sim.place(-10, 12);
      let above = 0, turned = 0, prev = 0, top = 0, calm = -1;
      for (let i = 0; i < 60 * 12; i++) {
        const t = i * STEP;
        sim.aim(m.at(t), 12);
        sim.step();
        const ang = Math.atan2(sim.ballX - sim.hookX, sim.hookY - sim.ballY); // 0 when hanging straight down
        let d = ang - prev;
        if (d > Math.PI) d -= 2 * Math.PI;
        if (d < -Math.PI) d += 2 * Math.PI;
        turned += d;
        prev = ang;
        if (sim.ballY > sim.hookY) above += STEP;
        const speed = Math.hypot(sim.ballVx, sim.ballVy);
        top = Math.max(top, speed);
        if (t > m.stop && Math.abs(ang) < 0.6 && speed < 7) { if (calm < 0) calm = t - m.stop; } else calm = -1;
      }
      sim.free();
      console.log(
        `${NAMES[p]}, ${name}: ${(Math.abs(turned) / (2 * Math.PI)).toFixed(1)} turns over the hook, ` +
          `${above.toFixed(1)} s above it, top speed ${top.toFixed(0)} m/s, ` +
          `calm ${calm < 0 ? 'not within 12 s' : calm.toFixed(1) + ' s after the hand stops'}`,
      );
    }
  }
}

if (process.argv[2] === 'hand') await hand();
else await ball();
