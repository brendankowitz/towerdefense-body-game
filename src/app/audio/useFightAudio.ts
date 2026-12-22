import { useCallback, useEffect, useRef, useState } from 'react';
import type { SimState } from '@game/types';
import { listen, type Heard } from './cues';
import { loadMuted, saveMuted } from './mutePreference';
import { SoundEngine } from './SoundEngine';

/** The events a browser counts as the player having touched the page. */
const GESTURES = ['pointerup', 'touchend', 'click', 'keydown'] as const;

export interface FightAudio {
  /** Call once a frame with the state just drawn. */
  readonly hear: (state: SimState, elapsedSeconds: number) => void;
  readonly muted: boolean;
  readonly toggleMuted: () => void;
}

/**
 * Sound for one fight.
 *
 * @param present false once the player has left the fight's screen. Unmounting is not enough on
 * its own: the router keeps the page it navigated away from, still drawing frames.
 */
export function useFightAudio(present: boolean): FightAudio {
  const [engine] = useState(() => new SoundEngine());
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);
  const chosen = useRef(false);
  const heard = useRef<Heard | null>(null);
  const audible = useRef(present);

  useEffect(() => {
    let cancelled = false;
    void loadMuted().then((stored) => {
      // A tap that beat the load is the newer word.
      if (cancelled || chosen.current) return;
      mutedRef.current = stored;
      setMuted(stored);
      if (stored) engine.close();
    });
    return () => { cancelled = true; };
  }, [engine]);

  useEffect(() => {
    audible.current = present;
    if (!present) return;

    // Kept on for the whole fight rather than dropped after the first tap: a phone call or the
    // lock screen can put the context back to sleep, and only another tap may wake it on iOS.
    // A muted game makes no context at all, so it does not interrupt the player's own music.
    const wake = (): void => { if (!mutedRef.current) engine.unlock(); };
    const onVisibilityChange = (): void => {
      if (document.hidden) engine.suspend();
      else if (!mutedRef.current) engine.resume();
    };

    for (const gesture of GESTURES) document.addEventListener(gesture, wake, true);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      for (const gesture of GESTURES) document.removeEventListener(gesture, wake, true);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      engine.close();
    };
  }, [engine, present]);

  const hear = useCallback((state: SimState, elapsedSeconds: number): void => {
    // Followed even while muted, so unmuting does not replay what happened in the quiet.
    const { heard: next, cues } = listen(heard.current, state, elapsedSeconds);
    heard.current = next;
    if (audible.current && !mutedRef.current) engine.play(cues);
  }, [engine]);

  const toggleMuted = useCallback((): void => {
    const next = !mutedRef.current;
    chosen.current = true;
    mutedRef.current = next;
    setMuted(next);
    void saveMuted(next);
    // Called from the button's own click, which is what lets unmuting start the sound.
    if (next) engine.close();
    else engine.unlock();
  }, [engine]);

  return { hear, muted, toggleMuted };
}
