import type { DefenderKind, PathogenKind } from '@game/types';
import type { MemoryStage } from '../acting/Director';

/**
 * Which face goes with which moment.
 *
 * Every attack starts at the eyes or the mouth, so that with the sound off and the beams covered a
 * player could still name the move: wind-up, action, reaction. Kept apart from the drawing so that
 * "a full cell is asleep" can be asserted as a fact rather than looked for in a picture.
 */

export type Eyes =
  | 'open' | 'wide' | 'mad' | 'scared' | 'shut' | 'sleep' | 'happy' | 'dizzy'
  /** One shut, one narrowed: taking aim. */
  | 'aim';
export type Mouth = 'smile' | 'o' | 'grit' | 'frown' | 'flat' | 'wave';

export interface Expression {
  readonly eyes: Eyes;
  readonly mouth: Mouth;
  /** How far an `o` is open, 0 to 1. */
  readonly open: number;
  /** How far the features slide towards what is being looked at, in body radii. */
  readonly turn: number;
  readonly puff: number;
  readonly blush: number;
  /** Light in the eyes, 0 to 1. */
  readonly glow: number;
  readonly sweat: boolean;
}

const AT_EASE: Expression = {
  eyes: 'open', mouth: 'smile', open: 0, turn: 0.1, puff: 0, blush: 0, glow: 0, sweat: false,
};

/** What a face does to pass the time, over whatever expression it has. Only portraits have any. */
export interface Idle {
  readonly blinking: boolean;
  /** How far the head is turned, in body radii. */
  readonly turn: number;
}

export function idling(expression: Expression, idle: Idle | undefined): Expression {
  if (idle === undefined) return expression;
  return { ...expression, eyes: idle.blinking ? 'sleep' : expression.eyes, turn: Math.max(expression.turn, idle.turn) };
}

/** The state of a cell, as far as its face is concerned. Every share is 0 to 1. */
export interface CellMood {
  readonly kind: DefenderKind;
  /** Wound up for the next move. 1 is about to make it. */
  readonly charge: number;
  /** Progress through the move being made. 1 is not making one. */
  readonly act: number;
  readonly stunned: boolean;
  readonly holding: boolean;
  readonly resting: boolean;
  readonly stage: MemoryStage;
  /** Just photographed a kill. */
  readonly snapping: boolean;
  /** How crowded a clot is. */
  readonly strain: number;
  readonly hurt: number;
  /** How far into a fever the body is. */
  readonly heat: number;
  /** Getting its breath back as the fever breaks. */
  readonly relief: number;
  readonly clock: number;
}

/** The share of its health a cell has to lose before it shows on its face. */
const BADLY_HURT = 0.6;

export function cellExpression(mood: CellMood): Expression {
  const badlyHurt = mood.hurt > BADLY_HURT;
  // What it looks like doing nothing. A cell about to be lost worries between moves, whatever kind
  // it is, and drops the look to make one: the player can still save it, and has to notice.
  const body: Expression = {
    ...AT_EASE,
    ...(badlyHurt ? { eyes: 'scared', mouth: 'wave' } : {}),
    blush: Math.max(0, (mood.heat - 0.5) * 1.6),
    sweat: badlyHurt || mood.heat > 0.8,
  };
  // Being unable to act outranks anything a cell might have been about to do, and it is the one
  // the player most needs to see. A held breath let go comes next, because the whole board does it.
  if (mood.stunned) return { ...body, eyes: 'dizzy', mouth: 'wave' };
  if (mood.relief > 0 && !mood.holding) {
    return { ...AT_EASE, eyes: 'happy', mouth: 'o', open: 0.3 + mood.relief * 0.3 };
  }
  if (mood.resting && !mood.holding && mood.act >= 1) {
    return { ...body, eyes: 'sleep', mouth: 'o', open: 0.12 + Math.sin(mood.clock * 2.4) * 0.1, sweat: false };
  }
  return { ...body, ...moodOf(mood) };
}

function moodOf(mood: CellMood): Partial<Expression> {
  const acting = mood.act < 1;
  switch (mood.kind) {
    case 'phago':
      if (mood.holding) return { eyes: 'wide', mouth: 'o', open: 0.85 + Math.sin(mood.clock * 18) * 0.12, turn: 0.3 };
      if (acting) return { eyes: 'shut', mouth: 'flat', puff: 1 };
      if (mood.charge > 0) return { mouth: 'o', open: 0.3, turn: 0.2 };
      return {};
    case 'anti':
      if (acting) return { eyes: 'wide', mouth: 'o', open: 0.5 };
      if (mood.charge > 0.3) return { eyes: 'aim', mouth: 'flat', turn: 0.16 };
      return {};
    case 'nk':
      return {
        eyes: 'mad', turn: 0.14,
        mouth: acting || mood.charge > 0.5 ? 'grit' : 'frown',
        glow: acting ? 1 : Math.max(0, (mood.charge - 0.35) / 0.65),
      };
    case 'mast':
      if (acting) return { eyes: 'shut', mouth: 'o', open: 1 - mood.act };
      if (mood.charge > 0.35) return { eyes: 'shut', mouth: 'wave', puff: mood.charge };
      return {};
    case 'mem':
      if (acting) return { eyes: 'wide', mouth: 'o', open: 0.35, turn: 0.16 };
      if (mood.snapping) return { eyes: 'happy' };
      if (mood.charge > 0.4) return { eyes: 'aim', mouth: 'flat', turn: 0.16 };
      if (mood.stage === 0) return { eyes: 'scared', mouth: 'wave' };
      return mood.stage === 1 || mood.hurt > BADLY_HURT ? {} : { eyes: 'happy' };
    case 'clot':
      if (mood.strain > 0) return { eyes: mood.hurt > BADLY_HURT ? 'scared' : 'shut', mouth: 'grit', sweat: true };
      return mood.hurt > BADLY_HURT ? {} : { mouth: 'flat' };
  }
}

export interface GermMood {
  readonly kind: PathogenKind;
  readonly held: boolean;
  readonly zapped: boolean;
  /** Close enough to dead that a killer cell would finish it. */
  readonly low: boolean;
  readonly stuck: boolean;
  /** Healing itself, with nothing on it to stop that. */
  readonly mending: boolean;
}

/** How each kind carries itself when nothing is happening to it. */
const TEMPERS: Readonly<Record<PathogenKind, Partial<Expression>>> = {
  staph: {},
  film: { eyes: 'mad', mouth: 'frown' },
  virus: { eyes: 'mad', mouth: 'smile' },
  spore: { eyes: 'open', mouth: 'flat' },
  toxin: { eyes: 'mad', mouth: 'wave' },
  mrsa: { eyes: 'mad', mouth: 'frown' },
  pollen: { eyes: 'happy', mouth: 'smile', blush: 0.8 },
  strep: { eyes: 'wide', mouth: 'smile' },
  vesper: { eyes: 'mad', mouth: 'flat', glow: 0.5 },
};

export function germExpression(mood: GermMood): Expression {
  const temper = { ...AT_EASE, ...TEMPERS[mood.kind] };
  if (mood.held) return { ...temper, eyes: 'scared', mouth: 'o', open: 0.6, glow: 0 };
  if (mood.zapped) return { ...temper, eyes: 'dizzy', mouth: 'wave', glow: 0 };
  if (mood.low) return { ...temper, eyes: 'scared', mouth: 'wave', sweat: true, glow: 0 };
  if (mood.stuck) return { ...temper, eyes: 'shut', mouth: 'grit', glow: 0 };
  // Sealed up and smug about it. Only a tag wipes the look off.
  if (mood.mending && mood.kind !== 'vesper') return { ...temper, eyes: 'happy', mouth: 'smile' };
  return temper;
}
