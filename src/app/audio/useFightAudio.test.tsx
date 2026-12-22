import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { placeDefender } from '@game/commands';
import { createSimState } from '@game/state';
import type { SimState } from '@game/types';
import { MuteButton } from './MuteButton';
import { MUTE_KEY } from './mutePreference';
import { useFightAudio, type FightAudio } from './useFightAudio';

/** Just enough of Web Audio to see whether anything was asked of it. */
class FakeContext {
  static made: FakeContext[] = [];
  state: AudioContextState = 'suspended';
  currentTime = 0;
  sampleRate = 100;
  destination = {};
  started = 0;

  constructor() { FakeContext.made.push(this); }
  resume(): Promise<void> { this.state = 'running'; return Promise.resolve(); }
  suspend(): Promise<void> { this.state = 'suspended'; return Promise.resolve(); }
  close(): Promise<void> { this.state = 'closed'; return Promise.resolve(); }

  #node(): object {
    const param = { value: 0, setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined };
    const node = {
      gain: param, frequency: param, Q: param, threshold: param, knee: param, ratio: param,
      attack: param, release: param, type: '', buffer: null, loop: false,
      connect: (to: object) => to,
      start: () => { this.started += 1; },
      stop: () => undefined,
    };
    return node;
  }
  createGain(): object { return this.#node(); }
  createOscillator(): object { return this.#node(); }
  createBiquadFilter(): object { return this.#node(); }
  createBufferSource(): object { return this.#node(); }
  createDynamicsCompressor(): object { return this.#node(); }
  createBuffer(): object { return { getChannelData: () => new Float32Array(100) }; }
}

function state(): SimState {
  return createSimState({ caseId: 'forearm', immunity: { staph: 0, film: 0, virus: 0 }, day: 1, totalKills: 0 });
}

const audioRef: { current: FightAudio | null } = { current: null };

function Harness({ present = true }: { readonly present?: boolean }) {
  const fight = useFightAudio(present);
  useEffect(() => { audioRef.current = fight; });
  return <MuteButton muted={fight.muted} onToggle={fight.toggleMuted} />;
}

async function settle(): Promise<void> {
  await act(async () => { await Promise.resolve(); });
}

/** Places a cell between two frames, which is a change worth a sound. */
function makeNoise(): void {
  const sim = state();
  audioRef.current?.hear(sim, 0);
  placeDefender(sim, 0);
  audioRef.current?.hear(sim, 0.016);
}

function sounds(): number {
  return FakeContext.made.reduce((sum, context) => sum + context.started, 0);
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeContext.made = [];
  localStorage.clear();
});

describe('useFightAudio', () => {
  it('plays without error where there is no Web Audio', async () => {
    render(<Harness />);
    await settle();
    fireEvent.click(document.body);
    expect(() => { makeNoise(); }).not.toThrow();
  });

  it('makes no context until the player taps, then sounds', async () => {
    vi.stubGlobal('AudioContext', FakeContext);
    render(<Harness />);
    await settle();
    makeNoise();
    expect(FakeContext.made).toHaveLength(0);

    fireEvent.click(document.body);
    makeNoise();
    expect(sounds()).toBeGreaterThan(0);
  });

  it('is quiet once the fight is left', async () => {
    vi.stubGlobal('AudioContext', FakeContext);
    const view = render(<Harness />);
    await settle();
    fireEvent.click(document.body);

    view.rerender(<Harness present={false} />);
    fireEvent.click(document.body);
    makeNoise();

    expect(sounds()).toBe(0);
    expect(FakeContext.made.map((context) => context.state)).toEqual(['closed']);
  });

  it('sleeps in the background and wakes on return', async () => {
    vi.stubGlobal('AudioContext', FakeContext);
    let hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    render(<Harness />);
    await settle();
    fireEvent.click(document.body);

    hidden = true;
    fireEvent(document, new Event('visibilitychange'));
    expect(FakeContext.made[0]?.state).toBe('suspended');

    hidden = false;
    fireEvent(document, new Event('visibilitychange'));
    expect(FakeContext.made[0]?.state).toBe('running');
  });

  it('keeps the mute across a reload, and makes no context while muted', async () => {
    vi.stubGlobal('AudioContext', FakeContext);
    const first = render(<Harness />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Mute sound' }));
    expect(localStorage.getItem(MUTE_KEY)).toBe('true');
    first.unmount();
    FakeContext.made = [];

    render(<Harness />);
    await settle();
    const button = screen.getByRole('button', { name: 'Mute sound' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(document.body);
    makeNoise();
    expect(FakeContext.made).toHaveLength(0);

    fireEvent.click(button);
    makeNoise();
    expect(sounds()).toBeGreaterThan(0);
  });
});
