import { useCallback, useEffect, useRef, useState } from 'react';
import type { Profile } from '@game/progression';
import type { CaseRuleKind, SimState } from '@game/types';
import { ALLERGY_TIPS } from './allergyTips';
import { lesson, type Lesson } from './lesson';
import { FIRST_FIGHT, type Tip } from './tips';
import { ALLERGY_TIPS_KEY, isUntouched, loadTipsSeen, saveTipsSeen, TIPS_KEY } from './tipsSeen';

interface Course {
  /** Where it is remembered as seen. */
  readonly key: string;
  readonly opening: Lesson;
}

const FIRST: Course = { key: TIPS_KEY, opening: lesson(FIRST_FIGHT) };

/** Case rules with something to teach the first time a player meets them. */
const RULES: Partial<Record<CaseRuleKind, Course>> = {
  allergy: { key: ALLERGY_TIPS_KEY, opening: lesson(ALLERGY_TIPS) },
};

/** What this fight could teach, the most important first. It teaches the first that is still new. */
function coursesFor(profile: Profile, state: SimState): readonly Course[] {
  const rules = state.rules.flatMap((rule) => RULES[rule] ?? []);
  return isUntouched(profile) ? [FIRST, ...rules] : rules;
}

interface Tips {
  /** Whether this fight started with tips. Stays true to its end, so the board never changes size. */
  readonly guided: boolean;
  readonly tip: Tip | null;
  /** Called with every frame's state, which is how a thing done is noticed. */
  readonly watch: (state: SimState) => void;
  readonly skip: () => void;
  /** Whether there is anything left to skip. */
  readonly active: boolean;
}

/** The tips of a fight that has something new in it. The simulation is only ever read. */
export function useTips(profile: Profile, state: SimState): Tips {
  // Read once: the day this fight costs must not end the tips while it is still being fought.
  const [courses] = useState(() => coursesFor(profile, state));
  const [key, setKey] = useState<string | null>(null);
  const [skipped, setSkipped] = useState(false);
  const [current, setCurrent] = useState<Lesson | null>(null);
  const currentRef = useRef(current);

  useEffect(() => {
    let cancelled = false;
    void Promise.all(courses.map((course) => loadTipsSeen(course.key))).then((seen) => {
      const course = courses[seen.indexOf(false)];
      if (cancelled || course === undefined) return;
      currentRef.current = course.opening;
      setCurrent(course.opening);
      setKey(course.key);
    });
    return () => { cancelled = true; };
  }, [courses]);

  const active = current !== null && !skipped && !current.isOver;

  const watch = useCallback((now: SimState): void => {
    const before = currentRef.current;
    if (!active || before === null || key === null) return;
    const next = before.notice(now);
    if (next === before) return;
    currentRef.current = next;
    setCurrent(next);
    if (next.isLearned && !before.isLearned) void saveTipsSeen(key);
  }, [active, key]);

  const skip = useCallback((): void => {
    setSkipped(true);
    if (key !== null) void saveTipsSeen(key);
  }, [key]);

  return { guided: key !== null, active, tip: active ? current.tip(state) : null, watch, skip };
}
