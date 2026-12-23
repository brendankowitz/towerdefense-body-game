import { DEFENDERS } from './defenders';
import type { DefenderKind, MutationId, PathogenKind } from '../types';
import type { MaturedStatField } from './maturation';

/** Everything a maturation may move, plus the antibody's burn, which no matured form touches. */
export type MutableStatField = MaturedStatField | 'dot';

/**
 * What a mutation, or the patient the case is fought in, does to a case. Any number of these apply
 * at once, so everything here is a factor or a flat amount — never a value, which would make the
 * order they were taken in matter.
 */
export interface Effects {
  /** Factors on the stats of the cells it names. */
  readonly stats?: { readonly [K in DefenderKind]?: Partial<Record<MutableStatField, number>> };
  /** Factor on how far each kill raises the temperature. */
  readonly warmth?: number;
  /** Factor on how fast the temperature falls by itself. */
  readonly cooling?: number;
  /** Factor on how long tissue lasts between burns. */
  readonly burnInterval?: number;
  /** Damage a tagged body does to everything near it when it dies. */
  readonly burstOnDeath?: number;
  /** Damage breaking a fever does to every body on the board, at `FEVER_BURN_AT`. */
  readonly sweat?: number;
  /** Seconds of tag that breaking a fever puts on every body that can carry one. */
  readonly flush?: number;
  /** Share of the fever still there after breaking it. */
  readonly embers?: number;
  /** Tissue healed by breaking a fever at `FEVER_HEALS_FROM` or hotter. */
  readonly breakHeals?: number;
  /** Breaking a fever wakes, empties and readies every cell. */
  readonly breakReadies?: true;
  /** Degrees over `BODY_TEMPERATURE` that a wave starts at, if the body is not already hotter. */
  readonly warmStart?: number;
  /** Damage a second to every body on the board from `FEVER_SCALDS_FROM` up. */
  readonly scald?: number;
  /** Share added to the pace of every cell while one tissue is left. */
  readonly lastStand?: number;
  /** Share added to the pace of every cell at `WELL_FED_AT` unspent energy, and in proportion below it. */
  readonly wellFed?: number;
  /** Energy taken instead of each tissue that would be lost, while there is enough. */
  readonly tissuePrice?: number;
  /** Energy each wave spends on filling the open mounts, when there is enough and one is open. */
  readonly callUp?: number;
  /** Factor on the time between two arrivals, and on what a kill pays. */
  readonly spacing?: number;
  readonly bounty?: number;
  /** Picks added to every draft. */
  readonly choices?: number;
  /** Share of a phagocyte's bite that also lands on every other body near its prey. */
  readonly spill?: number;
  /** Damage a second to a body inside a clot. */
  readonly thorns?: number;
  /** Seconds of tag that a tagged body passes to its neighbours when it dies. */
  readonly contagion?: number;
  /** Tags take on the bodies that nothing binds to: no armour, no healing, but no burn either. */
  readonly tagsAll?: true;
  /** Factor on a killer cell's wait after a blow that killed. */
  readonly spree?: number;
  /** Distance a mast burst throws a body back. */
  readonly shove?: number;
  /** Memory cells learn from a kill wherever it was. */
  readonly recall?: true;
  /** Given once: when a mutation is taken, or when a patient's case opens. */
  readonly energy?: number;
  readonly tissue?: number;
}

/** One pick from the draft between waves. It lasts for the case, and longer if it is kept. */
export interface Mutation extends Effects {
  readonly id: MutationId;
  readonly name: string;
  readonly text: string;
  /** The cell the pick is drawn with. */
  readonly kind: DefenderKind;
  /** Offered only with one of these on the board. Absent means it is worth having on any board. */
  readonly needs?: readonly DefenderKind[];
  /**
   * Offered only once a fever has been broken in this case. For what heats the body or pays for
   * breaking: to a player who has not found the button, the first is a trap and the second is blank.
   */
  readonly afterBreak?: true;
  /** Worth offering only while a wave still to come has one of these. Absent means always. */
  readonly against?: readonly PathogenKind[];
  /** Whether it can be carried into the next case. False for a grant, which is spent once given. */
  readonly keepable: boolean;
}

const FURTHER = { range: 1.12 } as const;

export const MUTATIONS: { readonly [K in MutationId]: Mutation } = {
  bottomless: {
    id: 'bottomless', name: 'Bottomless', kind: 'phago', keepable: true,
    text: 'Phagocytes hold twice as much before they rest.',
    needs: ['phago'],
    stats: { phago: { capacity: 2 } },
  },
  longArms: {
    id: 'longArms', name: 'Long arms', kind: 'phago', keepable: true,
    text: 'Every cell reaches 12% further.',
    stats: { phago: FURTHER, clot: FURTHER, anti: FURTHER, nk: FURTHER, mast: FURTHER, mem: FURTHER },
  },
  kissOfDeath: {
    id: 'kissOfDeath', name: 'Kiss of death', kind: 'anti', keepable: true,
    text: 'Tagged germs burst when they die and hurt whatever is close.',
    needs: ['anti'],
    burstOnDeath: 8,
  },
  hotBlooded: {
    id: 'hotBlooded', name: 'Hot blooded', kind: 'nk', keepable: true,
    text: 'Kills raise the fever 40% faster.',
    afterBreak: true,
    warmth: 1.4,
  },
  coldSweat: {
    id: 'coldSweat', name: 'Cold sweat', kind: 'mem', keepable: true,
    text: 'Breaking a fever also hurts every germ on the board.',
    afterBreak: true,
    sweat: 40,
  },
  triggerHappy: {
    id: 'triggerHappy', name: 'Trigger happy', kind: 'nk', keepable: true,
    text: 'Killer and mast cells strike 25% faster.',
    needs: ['nk', 'mast'],
    stats: { nk: { rate: 0.75 }, mast: { rate: 0.75 } },
  },
  slowBurn: {
    id: 'slowBurn', name: 'Slow burn', kind: 'anti', keepable: true,
    text: 'Antibody tags burn half as hard again.',
    needs: ['anti'],
    stats: { anti: { dot: 1.5 } },
  },
  scarTissue: {
    id: 'scarTissue', name: 'Scar tissue', kind: 'clot', keepable: false,
    text: 'Heal one tissue now. A fever takes half as long again to burn you.',
    burnInterval: 1.5,
    tissue: 1,
  },
  stemCells: {
    id: 'stemCells', name: 'Stem cells', kind: 'mem', keepable: false,
    text: 'Take 110 energy now.',
    energy: 110,
  },
  secondWind: {
    id: 'secondWind', name: 'Second wind', kind: 'phago', keepable: true,
    text: 'Breaking a fever readies every cell at once: no rests, no waits, no stuns.',
    afterBreak: true,
    breakReadies: true,
  },
  trueColours: {
    id: 'trueColours', name: 'True colours', kind: 'anti', keepable: true,
    text: 'Breaking a fever tags every germ on the board that can be tagged.',
    afterBreak: true,
    flush: DEFENDERS.anti.tag,
  },
  embers: {
    id: 'embers', name: 'Embers', kind: 'mem', keepable: true,
    text: 'Breaking a fever only takes away a third of it.',
    afterBreak: true,
    embers: 2 / 3,
  },
  convalescence: {
    id: 'convalescence', name: 'Convalescence', kind: 'clot', keepable: true,
    text: 'Breaking a fever at 40° or hotter heals one tissue.',
    afterBreak: true,
    breakHeals: 1,
  },
  runningWarm: {
    id: 'runningWarm', name: 'Running warm', kind: 'nk', keepable: true,
    text: 'Every wave starts with a fever of at least 39°.',
    afterBreak: true,
    warmStart: 2,
  },
  boilingPoint: {
    id: 'boilingPoint', name: 'Boiling point', kind: 'mast', keepable: true,
    text: 'A fever of 40° or hotter hurts every germ on the board.',
    scald: 4,
  },
  lastStand: {
    id: 'lastStand', name: 'Back to the wall', kind: 'nk', keepable: true,
    text: 'Every cell works 60% faster while you have only one tissue left.',
    lastStand: 0.6,
  },
  wellFed: {
    id: 'wellFed', name: 'Well fed', kind: 'phago', keepable: true,
    text: 'Unspent energy speeds up every cell, up to 40% faster at 600.',
    wellFed: 0.4,
  },
  fatReserves: {
    id: 'fatReserves', name: 'Fat reserves', kind: 'clot', keepable: true,
    text: 'Losing a tissue costs 150 energy instead, while you have it.',
    tissuePrice: 150,
  },
  calledUp: {
    id: 'calledUp', name: 'Called up', kind: 'anti', keepable: true,
    text: 'Each wave spends 50 of your unspent energy to call in helpers, if there is room.',
    callUp: 50,
  },
  rushHour: {
    id: 'rushHour', name: 'Rush hour', kind: 'mast', keepable: true,
    text: 'Germs arrive closer together, and every kill pays half as much again.',
    afterBreak: true,
    spacing: 0.65, bounty: 1.5,
  },
  openMind: {
    id: 'openMind', name: 'Open mind', kind: 'mem', keepable: true,
    text: 'Every draft from now on offers one more pick.',
    choices: 1,
  },
  messyEater: {
    id: 'messyEater', name: 'Messy eater', kind: 'phago', keepable: true,
    text: 'What a phagocyte does to its prey, germs close by feel half of.',
    needs: ['phago'],
    spill: 0.5,
  },
  barbedClots: {
    id: 'barbedClots', name: 'Barbed clots', kind: 'clot', keepable: true,
    text: 'Clots hurt every germ they slow.',
    needs: ['clot'],
    thorns: 6,
  },
  ironClots: {
    id: 'ironClots', name: 'Iron clots', kind: 'clot', keepable: true,
    text: 'Clots never wear away.',
    needs: ['clot'],
    stats: { clot: { wear: 0 } },
  },
  contagion: {
    id: 'contagion', name: 'Contagion', kind: 'anti', keepable: true,
    text: 'A tagged germ passes its tag to whatever is close when it dies.',
    needs: ['anti'],
    contagion: 6,
  },
  masterKey: {
    id: 'masterKey', name: 'Master key', kind: 'anti', keepable: true,
    text: 'Antibodies can tag even the germs nothing binds to, but those tags do not burn.',
    needs: ['anti'],
    against: ['mrsa', 'vesper'],
    tagsAll: true,
  },
  killingSpree: {
    id: 'killingSpree', name: 'Killing spree', kind: 'nk', keepable: true,
    text: 'A killer cell is ready again four times as fast after a kill.',
    needs: ['nk'],
    spree: 0.25,
  },
  mercy: {
    id: 'mercy', name: 'Mercy', kind: 'nk', keepable: true,
    text: 'Killer cells finish off any germ at half its health or less.',
    needs: ['nk'],
    stats: { nk: { execute: 0.5 / DEFENDERS.nk.execute } },
  },
  shove: {
    id: 'shove', name: 'Histamine', kind: 'mast', keepable: true,
    text: 'Every mast cell burst throws germs back a little.',
    needs: ['mast'],
    shove: 12,
  },
  totalRecall: {
    id: 'totalRecall', name: 'Total recall', kind: 'mem', keepable: true,
    text: 'Memory cells learn from every kill on the board, however far away.',
    needs: ['mem'],
    recall: true,
  },
};

/** Draw order. The offer is dealt from this, so reordering it changes every seeded draft. */
export const MUTATION_ORDER: readonly MutationId[] = [
  'bottomless', 'longArms', 'kissOfDeath', 'hotBlooded', 'coldSweat',
  'triggerHappy', 'slowBurn', 'scarTissue', 'stemCells',
  'secondWind', 'trueColours', 'embers', 'convalescence', 'runningWarm', 'boilingPoint',
  'lastStand', 'wellFed', 'fatReserves', 'calledUp', 'rushHour', 'openMind',
  'messyEater', 'barbedClots', 'ironClots', 'contagion', 'masterKey',
  'killingSpree', 'mercy', 'shove', 'totalRecall',
];
