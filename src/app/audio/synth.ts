/**
 * Every sound in the game, made on the spot. A recipe is a few layers — a swept oscillator or a
 * swept band of noise, each with its own quick envelope — written as data so the whole set can be
 * read side by side and rendered offline to check the levels against each other.
 */
import type { Cue, CueName } from './cues';

interface Sweep {
  /** Seconds after the cue starts. */
  readonly at?: number;
  readonly seconds: number;
  readonly from: number;
  readonly to: number;
  readonly level: number;
  /** Seconds to reach the level. Short is a click or a knock, long is a breath. */
  readonly attack?: number;
}

/** For a tone `from`/`to` are its pitch; for noise they are the pitch of the filter over it. */
export type Layer =
  | (Sweep & { readonly wave: OscillatorType })
  | (Sweep & { readonly wave: 'noise'; readonly filter: BiquadFilterType; readonly q: number });

export const RECIPES: Readonly<Record<CueName, readonly Layer[]>> = {
  // An inhale: air drawn in, with something rising inside it.
  phago: [
    { wave: 'noise', filter: 'bandpass', q: 2, from: 300, to: 1500, seconds: 0.34, attack: 0.22, level: 0.3 },
    { wave: 'sine', from: 150, to: 520, seconds: 0.34, attack: 0.18, level: 0.1 },
  ],
  gulp: [
    { wave: 'sine', from: 380, to: 90, seconds: 0.13, level: 0.32 },
    { wave: 'sine', at: 0.11, from: 140, to: 260, seconds: 0.09, level: 0.18 },
  ],
  anti: [
    { wave: 'sawtooth', from: 1500, to: 380, seconds: 0.11, level: 0.36 },
    { wave: 'noise', filter: 'highpass', q: 1, from: 4000, to: 2500, seconds: 0.05, level: 0.36 },
  ],
  nk: [
    { wave: 'square', from: 1300, to: 130, seconds: 0.3, level: 0.14 },
    { wave: 'sine', from: 2600, to: 260, seconds: 0.2, level: 0.12 },
  ],
  // ah… CHOO.
  mast: [
    { wave: 'triangle', from: 330, to: 520, seconds: 0.13, attack: 0.09, level: 0.1 },
    { wave: 'noise', at: 0.14, filter: 'bandpass', q: 0.8, from: 3200, to: 700, seconds: 0.2, level: 0.44 },
    { wave: 'triangle', at: 0.14, from: 260, to: 70, seconds: 0.18, level: 0.14 },
  ],
  mem: [
    { wave: 'sine', from: 620, to: 930, seconds: 0.09, level: 0.17 },
    { wave: 'sine', at: 0.09, from: 930, to: 620, seconds: 0.09, level: 0.14 },
  ],
  // A shutter: two dry clicks.
  snap: [
    { wave: 'noise', filter: 'bandpass', q: 1.5, from: 3500, to: 3000, seconds: 0.025, attack: 0.001, level: 1.2 },
    { wave: 'noise', at: 0.055, filter: 'bandpass', q: 1.5, from: 2200, to: 1800, seconds: 0.035, attack: 0.001, level: 1 },
  ],
  pop: [
    { wave: 'triangle', from: 260, to: 520, seconds: 0.11, level: 0.46 },
  ],
  leak: [
    { wave: 'sawtooth', from: 220, to: 70, seconds: 0.36, level: 0.32 },
    { wave: 'square', from: 147, to: 55, seconds: 0.36, level: 0.16 },
  ],
  place: [
    { wave: 'sine', from: 200, to: 440, seconds: 0.17, level: 0.34 },
  ],
  // The lower pair is what is felt on headphones; the harmonics are all a phone speaker can give.
  heartbeat: [
    { wave: 'sine', from: 90, to: 50, seconds: 0.13, level: 0.28 },
    { wave: 'triangle', from: 190, to: 90, seconds: 0.11, level: 0.17 },
    { wave: 'sine', at: 0.16, from: 80, to: 45, seconds: 0.12, level: 0.2 },
    { wave: 'triangle', at: 0.16, from: 160, to: 80, seconds: 0.1, level: 0.11 },
  ],
  feverOn: [
    { wave: 'triangle', from: 220, to: 660, seconds: 0.5, attack: 0.12, level: 0.12 },
    { wave: 'sine', from: 110, to: 330, seconds: 0.5, attack: 0.12, level: 0.08 },
  ],
  burn: [
    { wave: 'noise', filter: 'highpass', q: 1, from: 1200, to: 4500, seconds: 0.45, level: 0.3 },
    { wave: 'sawtooth', from: 160, to: 60, seconds: 0.4, level: 0.16 },
    { wave: 'noise', at: 0.12, filter: 'bandpass', q: 6, from: 2600, to: 2400, seconds: 0.05, level: 0.5 },
    { wave: 'noise', at: 0.27, filter: 'bandpass', q: 6, from: 1900, to: 1700, seconds: 0.05, level: 0.5 },
  ],
  // Heat let out all at once.
  feverBreak: [
    { wave: 'sine', from: 900, to: 110, seconds: 0.7, level: 0.19 },
    { wave: 'noise', filter: 'lowpass', q: 1, from: 6000, to: 300, seconds: 0.7, attack: 0.05, level: 0.24 },
  ],
  mutation: [
    { wave: 'triangle', from: 660, to: 660, seconds: 0.12, level: 0.18 },
    { wave: 'triangle', at: 0.1, from: 990, to: 990, seconds: 0.26, level: 0.18 },
  ],
  waveHeld: [
    { wave: 'triangle', from: 523, to: 523, seconds: 0.14, level: 0.17 },
    { wave: 'triangle', at: 0.12, from: 659, to: 659, seconds: 0.14, level: 0.17 },
    { wave: 'triangle', at: 0.24, from: 784, to: 784, seconds: 0.34, level: 0.17 },
  ],
  caseWon: [
    { wave: 'triangle', from: 523, to: 523, seconds: 0.14, level: 0.14 },
    { wave: 'triangle', at: 0.13, from: 659, to: 659, seconds: 0.14, level: 0.14 },
    { wave: 'triangle', at: 0.26, from: 784, to: 784, seconds: 0.14, level: 0.14 },
    { wave: 'triangle', at: 0.42, from: 1047, to: 1047, seconds: 0.6, level: 0.14 },
    { wave: 'sine', at: 0.42, from: 523, to: 523, seconds: 0.6, level: 0.08 },
  ],
  caseLost: [
    { wave: 'triangle', from: 392, to: 370, seconds: 0.28, level: 0.14 },
    { wave: 'triangle', at: 0.26, from: 311, to: 294, seconds: 0.28, level: 0.14 },
    { wave: 'triangle', at: 0.52, from: 233, to: 110, seconds: 0.7, level: 0.16 },
    { wave: 'sine', at: 0.52, from: 116, to: 55, seconds: 0.7, level: 0.1 },
  ],
};

/** How long a cue lasts: to the end of its last layer. */
export function cueSeconds(name: CueName): number {
  return Math.max(...RECIPES[name].map((layer) => (layer.at ?? 0) + layer.seconds));
}

const SILENT = 0.0001;
const noiseByContext = new WeakMap<BaseAudioContext, AudioBuffer>();

/** A second of white noise, made once per context and shared by every layer that wants some. */
function noiseOf(context: BaseAudioContext): AudioBuffer {
  let buffer = noiseByContext.get(context);
  if (buffer === undefined) {
    buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i += 1) samples[i] = Math.random() * 2 - 1;
    noiseByContext.set(context, buffer);
  }
  return buffer;
}

/** The last stage everything passes through, so that several cues at once squash rather than clip. */
export function createOutput(context: BaseAudioContext): AudioNode {
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -14;
  compressor.knee.value = 8;
  compressor.ratio.value = 8;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.2;
  compressor.connect(context.destination);
  return compressor;
}

export function playCue(context: BaseAudioContext, output: AudioNode, cue: Cue, when: number): void {
  const bend = 2 ** ((cue.pitch ?? 0) / 12);

  for (const layer of RECIPES[cue.name]) {
    const start = when + (layer.at ?? 0);
    const end = start + layer.seconds;

    const gain = context.createGain();
    gain.gain.setValueAtTime(SILENT, start);
    gain.gain.exponentialRampToValueAtTime(layer.level * (cue.strength ?? 1), start + (layer.attack ?? 0.008));
    gain.gain.exponentialRampToValueAtTime(SILENT, end);
    gain.connect(output);

    let source: AudioScheduledSourceNode;
    let frequency: AudioParam;
    if (layer.wave === 'noise') {
      const noise = context.createBufferSource();
      noise.buffer = noiseOf(context);
      noise.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = layer.filter;
      filter.Q.value = layer.q;
      noise.connect(filter).connect(gain);
      source = noise;
      frequency = filter.frequency;
    } else {
      const oscillator = context.createOscillator();
      oscillator.type = layer.wave;
      oscillator.connect(gain);
      source = oscillator;
      frequency = oscillator.frequency;
    }

    frequency.setValueAtTime(layer.from * bend, start);
    frequency.exponentialRampToValueAtTime(layer.to * bend, end);
    source.start(start);
    source.stop(end);
  }
}
