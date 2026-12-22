import { describe, expect, it } from 'vitest';
import { gapOf, MAX_VOICES, MAX_VOICES_WITH_ALERTS, VoiceLimiter } from './VoiceLimiter';
import { cueSeconds, RECIPES } from './synth';
import type { CueName } from './cues';

const ALL = Object.keys(RECIPES) as CueName[];

describe('VoiceLimiter', () => {
  it('will not repeat a cue inside its gap', () => {
    const limiter = new VoiceLimiter();
    expect(limiter.admit('pop', 0, 0.1)).toBe(true);
    expect(limiter.admit('pop', gapOf('pop') / 2, 0.1)).toBe(false);
    expect(limiter.admit('pop', gapOf('pop'), 0.1)).toBe(true);
  });

  it('caps how many sound at once, keeping room for alerts, and frees it as they end', () => {
    const limiter = new VoiceLimiter();
    const ordinary = ALL.filter((name) => ['phago', 'gulp', 'anti', 'nk', 'mast', 'mem', 'snap', 'pop', 'place'].includes(name));
    const admitted = ordinary.filter((name) => limiter.admit(name, 0, 1));
    expect(admitted).toHaveLength(MAX_VOICES);

    expect(limiter.admit('leak', 0, 1)).toBe(true);
    const alerts: CueName[] = ['burn', 'feverOn', 'feverBreak', 'mutation', 'waveHeld', 'caseWon'];
    expect(alerts.filter((name) => limiter.admit(name, 0, 1))).toHaveLength(MAX_VOICES_WITH_ALERTS - MAX_VOICES - 1);

    expect(limiter.admit('heartbeat', 2, 1)).toBe(true);
  });

  it('has a length for every cue', () => {
    for (const name of ALL) expect(cueSeconds(name)).toBeGreaterThan(0);
  });
});
