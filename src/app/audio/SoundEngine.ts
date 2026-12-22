/**
 * The one audio context of a fight, and the rules for when it may make a noise.
 *
 * Nothing here ever throws. Sound is decoration: a browser without Web Audio, or one that refuses
 * a context, plays the same game quietly.
 */
import type { Cue } from './cues';
import { createOutput, cueSeconds, playCue } from './synth';
import { isAlert, VoiceLimiter } from './VoiceLimiter';

type ContextConstructor = new () => AudioContext;

function contextConstructor(): ContextConstructor | null {
  const scope = globalThis as {
    AudioContext?: ContextConstructor;
    // Safari before 14.1, which iOS web views were for a long while.
    webkitAudioContext?: ContextConstructor;
  };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

/** These promises reject when the browser is not ready to oblige, and the next tap asks again. */
function ignore(promise: Promise<void>): void {
  promise.catch(() => undefined);
}

export class SoundEngine {
  #context: AudioContext | null = null;
  #output: AudioNode | null = null;
  readonly #limiter = new VoiceLimiter();

  /**
   * Makes or wakes the context. Only ever call this from inside a tap or a key press: browsers,
   * and iOS above all, will not let a context make a sound that was started any other way.
   */
  unlock(): void {
    try {
      if (this.#context === null) {
        const Context = contextConstructor();
        if (Context === null) return;
        this.#context = new Context();
        this.#output = createOutput(this.#context);
      }
      if (this.#context.state !== 'running') ignore(this.#context.resume());
    } catch {
      this.close();
    }
  }

  play(cues: readonly Cue[]): void {
    const context = this.#context;
    const output = this.#output;
    // A context that is not running holds its clock still, so anything queued on it now would
    // all arrive at once when it woke.
    if (context === null || output === null || context.state !== 'running') return;

    try {
      // Alerts first, so that the ordinary noise of a busy frame cannot take their place.
      for (const cue of [...cues].sort((a, b) => Number(isAlert(b.name)) - Number(isAlert(a.name)))) {
        if (this.#limiter.admit(cue.name, context.currentTime, cueSeconds(cue.name))) {
          playCue(context, output, cue, context.currentTime);
        }
      }
    } catch {
      this.close();
    }
  }

  suspend(): void {
    if (this.#context !== null && this.#context.state === 'running') ignore(this.#context.suspend());
  }

  /** For coming back from the background. Harmless before the first tap: there is nothing to wake. */
  resume(): void {
    if (this.#context !== null && this.#context.state !== 'running') ignore(this.#context.resume());
  }

  /** Cuts off everything, tails included. The next `unlock` starts afresh. */
  close(): void {
    const context = this.#context;
    this.#context = null;
    this.#output = null;
    this.#limiter.reset();
    if (context !== null && context.state !== 'closed') {
      try {
        ignore(context.close());
      } catch {
        // Nothing to do with a context that will not even close.
      }
    }
  }
}
