import type { DefenderKind, MutationId } from '../types';
import type { MaturedStatField } from './maturation';

/** Everything a maturation may move, plus the antibody's burn, which no matured form touches. */
export type MutableStatField = MaturedStatField | 'dot';

/**
 * One pick from the draft between waves. It lasts for the case and stacks with whatever else was
 * taken, so everything it changes is stated as a factor or a one-off grant — never as a value,
 * which would make the order two mutations were taken in matter.
 */
export interface Mutation {
  readonly id: MutationId;
  readonly name: string;
  readonly text: string;
  /** The cell the pick is drawn with. */
  readonly kind: DefenderKind;
  /**
   * Offered only once at least one of these is in the dock. Absent means it helps any board: a
   * pick that improves two cells the player has never met is a wasted card on day one.
   */
  readonly needs?: readonly DefenderKind[];
  /** Factors on the stats of the cells it names. */
  readonly stats?: { readonly [K in DefenderKind]?: Partial<Record<MutableStatField, number>> };
  /** Factor on how far each kill raises the temperature. */
  readonly warmth?: number;
  /** Factor on how long tissue lasts between burns. */
  readonly burnInterval?: number;
  /** Damage a tagged body does to everything near it when it dies. */
  readonly burstOnDeath?: number;
  /** Damage breaking a fever does to every body on the board, at `FEVER_BURN_AT`. */
  readonly sweat?: number;
  /** Paid once, the moment it is taken. */
  readonly energy?: number;
  readonly tissue?: number;
}

const FURTHER = { range: 1.12 } as const;

export const MUTATIONS: { readonly [K in MutationId]: Mutation } = {
  bottomless: {
    id: 'bottomless', name: 'Bottomless', kind: 'phago',
    text: 'Phagocytes hold twice as much before they rest.',
    stats: { phago: { capacity: 2 } },
  },
  longArms: {
    id: 'longArms', name: 'Long arms', kind: 'phago',
    text: 'Every cell reaches 12% further.',
    stats: { phago: FURTHER, clot: FURTHER, anti: FURTHER, nk: FURTHER, mast: FURTHER, mem: FURTHER },
  },
  kissOfDeath: {
    id: 'kissOfDeath', name: 'Kiss of death', kind: 'anti',
    text: 'Tagged germs burst when they die and hurt whatever is close.',
    burstOnDeath: 8,
  },
  hotBlooded: {
    id: 'hotBlooded', name: 'Hot blooded', kind: 'nk',
    text: 'Kills raise the fever 40% faster.',
    warmth: 1.4,
  },
  coldSweat: {
    id: 'coldSweat', name: 'Cold sweat', kind: 'mem',
    text: 'Breaking a fever also hurts every germ on the board.',
    sweat: 40,
  },
  triggerHappy: {
    id: 'triggerHappy', name: 'Trigger happy', kind: 'nk',
    text: 'Killer and mast cells strike 25% faster.',
    needs: ['nk', 'mast'],
    stats: { nk: { rate: 0.75 }, mast: { rate: 0.75 } },
  },
  slowBurn: {
    id: 'slowBurn', name: 'Slow burn', kind: 'anti',
    text: 'Antibody tags burn half as hard again.',
    stats: { anti: { dot: 1.5 } },
  },
  scarTissue: {
    id: 'scarTissue', name: 'Scar tissue', kind: 'clot',
    text: 'Heal one tissue now. A fever takes half as long again to burn you.',
    burnInterval: 1.5,
    tissue: 1,
  },
  stemCells: {
    id: 'stemCells', name: 'Stem cells', kind: 'mem',
    text: 'Take 110 energy now.',
    energy: 110,
  },
};

/** Draw order. The offer is dealt from this, so reordering it changes every seeded draft. */
export const MUTATION_ORDER: readonly MutationId[] = [
  'bottomless', 'longArms', 'kissOfDeath', 'hotBlooded', 'coldSweat',
  'triggerHappy', 'slowBurn', 'scarTissue', 'stemCells',
];
