/**
 * Sound kit: every sound in the toys is made here from two makers, a tone and a burst of
 * filtered noise, sent through one short room and one limiter. No sound files.
 */

export interface ToneSpec {
  f: number;            // start pitch, Hz
  f2?: number;          // end pitch (glides there over the sound)
  dur: number;          // seconds
  gain: number;         // peak, 0..1
  type?: OscillatorType;
  attack?: number;      // seconds to the peak
  when?: number;        // seconds from now
  wet?: number;         // share sent to the room, 0..1
  pan?: number;         // -1 left .. 1 right
}

export interface NoiseSpec {
  f: number;            // filter frequency, Hz
  f2?: number;          // filter glides there
  q?: number;
  dur: number;
  gain: number;
  kind?: BiquadFilterType;
  attack?: number;
  when?: number;
  wet?: number;
  pan?: number;
}

export interface Stream {
  set(gain: number, freq: number): void;
  stop(): void;
}

const FLOOR = 0.0001;

export class Kit {
  readonly ctx: BaseAudioContext;
  private master: GainNode;
  private dry: GainNode;
  private room: GainNode;
  private noiseBuf: AudioBuffer;
  private last = new Map<string, number>();
  private level = 0.9;

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.level;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.knee.value = 10;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.16;
    this.master.connect(limiter);
    limiter.connect(ctx.destination);

    this.dry = ctx.createGain();
    this.dry.connect(this.master);

    this.room = ctx.createGain();
    const conv = ctx.createConvolver();
    conv.buffer = makeRoom(ctx, 1.2);
    const roomOut = ctx.createGain();
    roomOut.gain.value = 0.55;
    this.room.connect(conv);
    conv.connect(roomOut);
    roomOut.connect(this.master);

    this.noiseBuf = makeNoise(ctx, 2);
  }

  get now(): number {
    return this.ctx.currentTime;
  }

  resume(): void {
    const c = this.ctx as AudioContext;
    if (c.state === 'suspended' && c.resume) void c.resume();
  }

  mute(m: boolean): void {
    this.master.gain.setTargetAtTime(m ? 0 : this.level, this.now, 0.02);
  }

  /** True at most once per `gap` seconds for a key: keeps a stream of equal sounds from piling up. */
  gate(key: string, gap: number): boolean {
    const t = this.now;
    const prev = this.last.get(key);
    if (prev !== undefined && t - prev < gap) return false;
    this.last.set(key, t);
    return true;
  }

  private route(node: AudioNode, pan: number, wet: number): void {
    let tail: AudioNode = node;
    if (pan !== 0 && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(p);
      tail = p;
    }
    tail.connect(this.dry);
    if (wet > 0) {
      const send = this.ctx.createGain();
      send.gain.value = wet;
      tail.connect(send);
      send.connect(this.room);
    }
  }

  private envelope(spec: { dur: number; gain: number; attack?: number; when?: number }): [GainNode, number, number] {
    const t0 = this.now + (spec.when ?? 0);
    const attack = Math.min(spec.attack ?? 0.004, spec.dur * 0.5);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(FLOOR, t0);
    g.gain.linearRampToValueAtTime(Math.max(FLOOR, spec.gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(FLOOR, t0 + spec.dur);
    return [g, t0, t0 + spec.dur + 0.03];
  }

  tone(spec: ToneSpec): void {
    const [g, t0, t1] = this.envelope(spec);
    const osc = this.ctx.createOscillator();
    osc.type = spec.type ?? 'sine';
    osc.frequency.setValueAtTime(spec.f, t0);
    if (spec.f2 !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, spec.f2), t0 + spec.dur);
    osc.connect(g);
    this.route(g, spec.pan ?? 0, spec.wet ?? 0);
    osc.start(t0);
    osc.stop(t1);
  }

  noise(spec: NoiseSpec): void {
    const [g, t0, t1] = this.envelope(spec);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = spec.kind ?? 'bandpass';
    filter.Q.value = spec.q ?? 1;
    filter.frequency.setValueAtTime(spec.f, t0);
    if (spec.f2 !== undefined) filter.frequency.exponentialRampToValueAtTime(Math.max(10, spec.f2), t0 + spec.dur);
    src.connect(filter);
    filter.connect(g);
    this.route(g, spec.pan ?? 0, spec.wet ?? 0);
    src.start(t0, Math.random() * 1.5);
    src.stop(t1);
  }

  /** A noise that runs until stopped; the caller moves its loudness and colour (wind, a blade). */
  stream(q = 0.8): Stream {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.value = 400;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    src.connect(filter);
    filter.connect(g);
    g.connect(this.dry);
    src.start();
    return {
      set: (gain, freq) => {
        g.gain.setTargetAtTime(gain, this.now, 0.04);
        filter.frequency.setTargetAtTime(freq, this.now, 0.04);
      },
      stop: () => {
        g.gain.setTargetAtTime(0, this.now, 0.03);
        src.stop(this.now + 0.2);
      },
    };
  }
}

function makeNoise(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

/** A short, soft room: decaying noise, darker toward the end. */
function makeRoom(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let low = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const white = Math.random() * 2 - 1;
      low += (white - low) * (0.5 - 0.42 * t);
      d[i] = low * Math.pow(1 - t, 2.6);
    }
  }
  return buf;
}

let shared: Kit | null = null;

/** The page's one kit. Made on the first call, which must come from a click or a key. */
export function getKit(): Kit | null {
  if (shared) return shared;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    shared = new Kit(new Ctor());
  } catch {
    shared = null;
  }
  return shared;
}

/** Notes of a five-tone scale, so that a run of sounds climbs like a melody, never out of tune. */
const STEPS = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3];
export function scaleNote(base: number, n: number): number {
  const i = Math.max(0, Math.floor(n));
  return base * Math.pow(2, Math.floor(i / 5)) * STEPS[i % 5];
}
