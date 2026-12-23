import { FillGradient, type Graphics } from 'pixi.js';
import type { DefenderKind, PathogenKind } from '@game/types';
import { BODY_INTERIOR } from '@theme/tokens';
import { noise } from './noise';
import { BONE, BRAIN_RAMP, CELL_RAMPS, GERM_RAMPS, INK, hex, type Ramp } from './palette';

/**
 * Every shape the board is assembled from, each painted once into the art sheet.
 *
 * A character is a handful of these moved, scaled and tinted, never redrawn: a face changes its
 * mood by swapping a mouth for another mouth. Shapes that something else colours — sparks, rings,
 * bars — are painted white and tinted where they are used.
 *
 * All of them are centred on the origin, because that is the point they are placed and turned by.
 */

/** The radius every body is modelled at. A figure scales itself down from here to its own size. */
export const UNIT = 20;

/** Length a bolt, beam or strand is painted at, before it is stretched to the distance it covers. */
export const REACH = 80;

/** Radius the shapes that spread are painted at. */
export const SPREAD = 40;

const TAU = Math.PI * 2;
const WHITE = 0xffffff;
const LINE = UNIT * 0.1;

type Paint = (g: Graphics) => void;
type XY = readonly [number, number];

/** Kept for the life of the page: a gradient is a small texture and there are only a few dozen. */
const gradients = new Map<string, FillGradient>();

function cached(key: string, make: () => FillGradient): FillGradient {
  const existing = gradients.get(key);
  if (existing !== undefined) return existing;
  const made = make();
  gradients.set(key, made);
  return made;
}

/** The light that makes a lump of a flat circle: high on the left, falling away to the far edge. */
function modelled(ramp: Ramp): FillGradient {
  return cached(`body ${ramp.base}`, () => new FillGradient({
    type: 'radial',
    center: { x: 0.33, y: 0.28 }, innerRadius: 0.05,
    outerCenter: { x: 0.5, y: 0.5 }, outerRadius: 0.575,
    colorStops: [
      { offset: 0, color: ramp.lit }, { offset: 0.55, color: ramp.base }, { offset: 1, color: ramp.deep },
    ],
  }));
}

/** Solid at the middle and gone at the edge. `hold` is how far out it stays solid. */
function soft(color: string, alpha: number, hold = 0): FillGradient {
  const at = (a: number): string => color + Math.round(a * 255).toString(16).padStart(2, '0');
  return cached(`soft ${color} ${String(alpha)} ${String(hold)}`, () => new FillGradient({
    type: 'radial',
    colorStops: [
      { offset: 0, color: at(alpha) }, { offset: hold, color: at(alpha) }, { offset: 1, color: at(0) },
    ],
  }));
}

function closed(g: Graphics, count: number, at: (angle: number) => XY): Graphics {
  const points: number[] = [];
  for (let i = 0; i < count; i += 1) points.push(...at((i / count) * TAU));
  return g.poly(points, true);
}

function oval(g: Graphics, x: number, y: number, rx: number, ry: number, turn: number): Graphics {
  return closed(g, 28, (a) => {
    const px = Math.cos(a) * rx;
    const py = Math.sin(a) * ry;
    return [x + px * Math.cos(turn) - py * Math.sin(turn), y + px * Math.sin(turn) + py * Math.cos(turn)];
  });
}

function lobed(g: Graphics, r: number, wobble: number, lobes: number, x = 0, y = 0): Graphics {
  return closed(g, Math.max(72, lobes * 14), (a) => {
    const q = r * (1 + wobble * Math.sin(a * lobes));
    return [x + Math.cos(a) * q, y + Math.sin(a) * q];
  });
}

function stroke(g: Graphics, color: number, width: number, points: readonly XY[], alpha = 1): void {
  points.forEach(([x, y], i) => { if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); });
  g.stroke({ color, width, alpha, cap: 'round', join: 'round' });
}

function shine(g: Graphics, r: number, x = 0, y = 0): void {
  oval(g, x - r * 0.38, y - r * 0.56, r * 0.24, r * 0.12, -0.6).fill({ color: WHITE, alpha: 0.55 });
}

/** A lit lump, smooth or lobed. What nearly every character is made of. */
function gum(g: Graphics, r: number, ramp: Ramp, wobble = 0, lobes = 0, x = 0, y = 0): void {
  lobed(g, r, wobble, lobes, x, y).fill(modelled(ramp));
  shine(g, r, x, y);
}

/** An arc as its own subpath, so it is not joined to whatever was drawn before it. */
/** Point by point, because Pixi's own arc repeats the point it was moved to, and leaves that end square. */
function arc(g: Graphics, x: number, y: number, r: number, from: number, to: number): void {
  const steps = 16;
  stroke(g, INK, LINE, Array.from({ length: steps + 1 }, (_, i): XY => {
    const a = from + ((to - from) * i) / steps;
    return [x + Math.cos(a) * r, y + Math.sin(a) * r];
  }));
}

const R = UNIT;

/** Little balls on stalks, all the way round. */
function crown(g: Graphics, ramp: Ramp, count: number, reach: number, knob: number): void {
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * TAU;
    const tip: XY = [Math.cos(a) * reach, Math.sin(a) * reach];
    stroke(g, hex(ramp.deep), R * 0.16, [[0, 0], tip]);
    g.circle(tip[0], tip[1], knob).fill(hex(ramp.base));
  }
}

function brain(g: Graphics, grown: number): void {
  const lumps: readonly (readonly [number, number, number])[] = [
    [-0.42, -0.78, 0.4], [0.42, -0.78, 0.4], [0, -0.98, 0.44],
  ];
  for (const [x, y, size] of lumps) {
    gum(g, R * size * grown, BRAIN_RAMP, 0, 0, x * R * grown, y * R * (0.86 + grown * 0.14));
  }
  stroke(g, hex(BRAIN_RAMP.deep), R * 0.07, [
    [0, -R * (1.1 + 0.25 * grown)], [R * 0.05, -R * 1.05], [0, -R * 0.85],
  ]);
}

const CELLS = {
  // Lit from a fixed side while its edge ripples round it, so the edge is a stencil of its own.
  'cell-phago': (g) => {
    g.circle(0, 0, R * 0.97).fill(modelled(CELL_RAMPS.phago));
    shine(g, R);
  },
  'cell-clot': (g) => {
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * TAU;
      stroke(g, hex(CELL_RAMPS.clot.deep), R * 0.2, [[0, 0], [Math.cos(a) * R * 1.35, Math.sin(a) * R * 1.35]]);
    }
    gum(g, R, CELL_RAMPS.clot, 0.1, 7);
  },
  'cell-anti': (g) => { gum(g, R, CELL_RAMPS.anti); },
  'cell-nk': (g) => {
    g.moveTo(-R * 1.05, -R * 0.1)
      .quadraticCurveTo(-R * 0.4, -R * 1.7, R * 0.5, -R * 1.55)
      .quadraticCurveTo(R * 0.9, -R * 0.9, R * 1.05, -R * 0.1)
      .closePath().fill(hex(CELL_RAMPS.nk.deep));
    gum(g, R, CELL_RAMPS.nk);
  },
  'cell-mast': (g) => { gum(g, R * 1.05, CELL_RAMPS.mast, 0.08, 9); },
  'cell-mem': (g) => { gum(g, R, CELL_RAMPS.mem); },
} satisfies Record<`cell-${DefenderKind}`, Paint>;

/** What a cell wears or carries besides its face. */
const TRIMMINGS = {
  'phago-edge': (g) => { lobed(g, R * 1.02, 0.075, 5).fill(modelled(CELL_RAMPS.phago)); },
  'phago-belly': (g) => {
    g.circle(0, 0, R * 0.42).fill(modelled(GERM_RAMPS.staph));
    g.circle(-R * 0.13, -R * 0.08, R * 0.07).circle(R * 0.12, R * 0.1, R * 0.05)
      .fill({ color: WHITE, alpha: 0.6 });
  },
  // Upright and rooted at its foot's far end: turned and stretched from the head to the bulb.
  stalk: (g) => { stroke(g, hex(CELL_RAMPS.anti.base), R * 0.26, [[0, -R * 0.5], [0, R * 0.5]]); },
  bulb: (g) => { g.circle(0, 0, R * 0.24).fill(hex(CELL_RAMPS.anti.lit)); },
  granule: (g) => { g.circle(0, 0, R * 0.2).fill(hex(CELL_RAMPS.mast.lit)); },
  sprout: (g) => {
    stroke(g, hex(CELL_RAMPS.mem.deep), R * 0.1, [[0, -R * 0.95], [R * 0.08, -R * 1.25], [R * 0.3, -R * 1.3]]);
  },
  'brain-scholar': (g) => { brain(g, 0.72); },
  'brain-professor': (g) => { brain(g, 1); },
  bow: (g) => {
    for (const s of [-1, 1]) {
      g.poly([0, 0, s * R * 0.36, -R * 0.18, s * R * 0.36, R * 0.18], true).fill(hex(CELL_RAMPS.mem.deep));
    }
    g.circle(0, 0, R * 0.1).fill(hex(CELL_RAMPS.clot.lit));
  },
  cracks: (g) => {
    const deep = hex(CELL_RAMPS.clot.deep);
    stroke(g, deep, R * 0.08, [[-R * 0.7, -R * 0.5], [-R * 0.45, -R * 0.3], [-R * 0.55, -R * 0.05]]);
    stroke(g, deep, R * 0.08, [[R * 0.5, R * 0.75], [R * 0.35, R * 0.5], [R * 0.6, R * 0.3]]);
  },
  /** Worn by a grown cell, and closed onto it as it grows. */
  collar: (g) => {
    closed(g, 120, (a) => {
      const q = R * (1.3 + 0.05 * Math.sin(a * 12));
      return [Math.cos(a) * q, Math.sin(a) * q];
    }).stroke({ color: 0xffd98a, width: R * 0.13, join: 'round' });
  },
  zed: (g) => {
    stroke(g, INK, R * 0.34, [[-R * 0.2, -R * 0.22], [R * 0.2, -R * 0.22], [-R * 0.2, R * 0.22], [R * 0.2, R * 0.22]]);
    stroke(g, WHITE, R * 0.15, [[-R * 0.2, -R * 0.22], [R * 0.2, -R * 0.22], [-R * 0.2, R * 0.22], [R * 0.2, R * 0.22]]);
  },
  star: (g) => {
    closed(g, 10, (a) => {
      const q = Math.round((a / TAU) * 10) % 2 === 0 ? R * 0.3 : R * 0.13;
      return [Math.sin(a) * q, -Math.cos(a) * q];
    }).fill(0xfff3a0).stroke({ color: INK, width: R * 0.07, join: 'round' });
  },
} satisfies Record<string, Paint>;

/** Each kind is a silhouette first: at phone size the outline is read before the face is. */
const GERMS = {
  'germ-staph': (g) => {
    const cluster: readonly XY[] = [[-0.5, 0.35], [0.55, 0.3], [0.1, -0.6]];
    for (const [x, y] of cluster) gum(g, R * 0.62, GERM_RAMPS.staph, 0, 0, x * R, y * R);
    gum(g, R * 0.78, GERM_RAMPS.staph);
  },
  /** A slab in armour: slime with a hard lip along the top. */
  'germ-film': (g) => {
    const { lit, base, deep } = GERM_RAMPS.film;
    g.roundRect(-R * 1.15, -R * 0.95, R * 2.3, R * 2.05, R * 0.6).fill(hex(deep));
    g.roundRect(-R * 1.15, -R * 1.05, R * 2.3, R * 1.9, R * 0.6).fill(hex(base));
    g.roundRect(-R * 0.85, -R * 0.88, R * 1.7, R * 0.3, R * 0.15).fill(hex(lit));
  },
  'germ-virus': (g) => {
    gum(g, R * 0.9, GERM_RAMPS.virus);
  },
  /** A puffball: a warty cap pulled down over a round body, sealed up and mending itself. */
  'germ-spore': (g) => {
    const { lit, base, deep } = GERM_RAMPS.spore;
    gum(g, R * 0.98, GERM_RAMPS.spore, 0.05, 11);
    g.moveTo(-R * 1.2, -R * 0.36)
      .bezierCurveTo(-R * 1.1, -R * 1.55, R * 1.1, -R * 1.55, R * 1.2, -R * 0.36)
      .quadraticCurveTo(0, -R * 0.72, -R * 1.2, -R * 0.36)
      .closePath().fill(hex(deep));
    const warts: readonly (readonly [number, number, number])[] = [
      [-0.62, -0.78, 0.15], [0.02, -1.0, 0.19], [0.62, -0.76, 0.14], [-0.28, -0.72, 0.08], [0.34, -0.7, 0.07],
    ];
    for (const [x, y, size] of warts) g.circle(x * R, y * R, size * R).fill(hex(size > 0.1 ? lit : base));
  },
  /** A falling drop of something that should not be touched. */
  'germ-toxin': (g) => {
    const drop = (k: number): Graphics => g.moveTo(0, -R * 1.5 * k)
      .bezierCurveTo(R * 0.35 * k, -R * 0.85 * k, R * 1.08 * k, -R * 0.35 * k, R * 1.02 * k, R * 0.25 * k)
      .bezierCurveTo(R * 0.95 * k, R * 1.25 * k, -R * 0.95 * k, R * 1.25 * k, -R * 1.02 * k, R * 0.25 * k)
      .bezierCurveTo(-R * 1.08 * k, -R * 0.35 * k, -R * 0.35 * k, -R * 0.85 * k, 0, -R * 1.5 * k)
      .closePath();
    drop(1.08).fill(hex(GERM_RAMPS.toxin.deep));
    drop(0.98).fill(modelled(GERM_RAMPS.toxin));
    shine(g, R * 0.9);
    g.circle(R * 0.66, R * 0.62, R * 0.12).circle(-R * 0.72, R * 0.6, R * 0.09).circle(0, -R * 0.98, R * 0.1)
      .fill({ color: WHITE, alpha: 0.5 });
  },
  'germ-mrsa': (g) => {
    for (const x of [-0.6, 0, 0.6]) {
      g.poly([(x - 0.22) * R, -R * 0.75, x * R, -R * 1.55, (x + 0.22) * R, -R * 0.75], true).fill(0xff3d5a);
    }
    gum(g, R * 1.1, GERM_RAMPS.mrsa);
    g.circle(0, 0, R * 1.07).stroke({ color: 0xff3d5a, width: R * 0.07, alpha: 0.75 });
  },
  /** Beads on a string, the face on the biggest. Two of them are what it leaves behind. */
  'germ-strep': (g) => {
    gum(g, R * 0.5, GERM_RAMPS.strep, 0, 0, -R * 1.12, R * 0.34);
    gum(g, R * 0.5, GERM_RAMPS.strep, 0, 0, R * 1.12, R * 0.34);
    gum(g, R * 0.92, GERM_RAMPS.strep);
  },
  /** Pale, fat and fuzzy. The one body here that means no harm, so nothing on it is sharp. */
  'germ-pollen': (g) => {
    gum(g, R * 1.02, GERM_RAMPS.pollen);
  },
  /** Four cold points and a hard rim: nothing about it is like the rest. */
  'germ-vesper': (g) => {
    lobed(g, R * 1.2, 0.24, 4).fill(hex(GERM_RAMPS.vesper.deep));
    gum(g, R * 1.08, GERM_RAMPS.vesper, 0.22, 4);
  },
} satisfies Record<`germ-${PathogenKind}`, Paint>;

/** What turns behind a germ whose light stays put. Turned with the body, the shine would orbit it. */
const SPINNERS = {
  'spin-virus': (g) => { crown(g, GERM_RAMPS.virus, 9, R * 1.25, R * 0.2); },
  'spin-pollen': (g) => {
    const { base, lit } = GERM_RAMPS.pollen;
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * TAU;
      g.circle(Math.cos(a) * R * 1.02, Math.sin(a) * R * 1.02, R * 0.2).fill(hex(i % 2 === 0 ? base : lit));
    }
  },
} satisfies Record<string, Paint>;

const EYE = R * 0.24;

/** Features. The left of a pair is drawn; the right one is the same stencil turned over. */
const FEATURES = {
  'eye-white': (g) => { g.circle(0, 0, EYE).fill(WHITE); },
  pupil: (g) => { g.circle(0, 0, R * 0.13).fill(INK); },
  'eye-shut': (g) => { stroke(g, INK, LINE, [[-R * 0.14, -R * 0.12], [R * 0.1, 0], [-R * 0.14, R * 0.12]]); },
  'eye-sleep': (g) => { arc(g, 0, 0, R * 0.16, 0.2, Math.PI - 0.2); },
  'eye-happy': (g) => { arc(g, 0, R * 0.08, R * 0.17, Math.PI + 0.2, TAU - 0.2); },
  'eye-dizzy': (g) => {
    stroke(g, INK, LINE, [[-R * 0.13, -R * 0.13], [R * 0.13, R * 0.13]]);
    stroke(g, INK, LINE, [[R * 0.13, -R * 0.13], [-R * 0.13, R * 0.13]]);
  },
  'eye-glow': (g) => {
    g.circle(0, 0, R * 0.42).fill(soft('#9fe0ff', 1, 0.55));
    g.circle(0, 0, R * 0.17).fill(WHITE);
  },
  'brow-mad': (g) => { stroke(g, INK, R * 0.13, [[-R * 0.22, -R * 0.1], [R * 0.22, R * 0.1]]); },
  'brow-worry': (g) => { stroke(g, INK, LINE, [[-R * 0.18, R * 0.07], [R * 0.18, -R * 0.07]]); },
  'mouth-smile': (g) => { arc(g, 0, -R * 0.14, R * 0.24, 0.5, Math.PI - 0.5); },
  'mouth-frown': (g) => { arc(g, 0, R * 0.2, R * 0.22, Math.PI + 0.5, TAU - 0.5); },
  'mouth-flat': (g) => { stroke(g, INK, LINE, [[-R * 0.16, 0], [R * 0.16, 0]]); },
  'mouth-wave': (g) => {
    stroke(g, INK, LINE, [-3, -2, -1, 0, 1, 2, 3].map((i): XY => [i * LINE, (i % 2 === 0 ? 1 : -1) * R * 0.06]));
  },
  'mouth-grit': (g) => {
    g.roundRect(-R * 0.3, -R * 0.13, R * 0.6, R * 0.28, R * 0.1).fill(WHITE).stroke({ color: INK, width: R * 0.07 });
    for (const x of [-0.15, 0, 0.15]) stroke(g, INK, R * 0.05, [[x * R, -R * 0.11], [x * R, R * 0.13]]);
    stroke(g, INK, R * 0.05, [[-R * 0.28, 0], [R * 0.28, 0]]);
  },
  /** Wide open. A smaller gape is this one scaled down. */
  'mouth-o': (g) => {
    g.circle(0, 0, R * 0.5).fill(INK);
    oval(g, 0, R * 0.24, R * 0.24, R * 0.13, 0).fill(0xe0486c);
  },
  cheek: (g) => { g.circle(0, 0, R * 0.24).fill({ color: WHITE, alpha: 0.45 }); },
  blush: (g) => { oval(g, 0, 0, R * 0.2, R * 0.12, 0).fill({ color: 0xff3228, alpha: 0.7 }); },
  sweat: (g) => { oval(g, 0, 0, R * 0.11, R * 0.17, 0).fill(0xbff4ff); },
  glasses: (g) => {
    for (const s of [-1, 1]) g.circle(s * R * 0.35, 0, R * 0.33).stroke({ color: WHITE, width: R * 0.1 });
    stroke(g, WHITE, R * 0.09, [[-R * 0.04, -R * 0.02], [R * 0.04, -R * 0.02]]);
  },
  lens: (g) => { g.circle(0, 0, R * 0.4).fill(soft('#ffffff', 1, 0.75)); },
} satisfies Record<string, Paint>;

/** A jagged line that starts and ends on the axis, so a stretched one still joins what it joins. */
function boltPoints(variant: number): XY[] {
  const steps = 7;
  return Array.from({ length: steps + 1 }, (_, i): XY => {
    const ends = i === 0 || i === steps;
    return [-REACH / 2 + (i / steps) * REACH, ends ? 0 : (noise(variant * 31 + i * 7) - 0.5) * 18];
  });
}

function bolt(variant: number): Paint {
  return (g) => {
    const points = boltPoints(variant);
    stroke(g, 0x96f03c, 8, points, 0.45);
    stroke(g, 0xc9ff6b, 3.6, points);
    stroke(g, WHITE, 1.5, points);
    const fork = points[3 + (variant % 2)];
    if (fork === undefined) return;
    const [x, y] = fork;
    stroke(g, 0xe9ffc0, 1.8, [fork, [x + 10, y + (y > 0 ? 12 : -12)]]);
  };
}

/** Fibrin, sagging under its own weight between whatever its two ends are stuck to. */
function fibrin(g: Graphics): void {
  for (const [width, color] of [[7, hex(CELL_RAMPS.clot.deep)], [4, 0xffc45c]] as const) {
    g.moveTo(-REACH / 2, 0).quadraticCurveTo(0, 14, REACH / 2, 0).stroke({ color, width, cap: 'round' });
  }
  g.circle(REACH / 2, 0, 5).fill(0xffc45c);
}

const ACTIONS = {
  'bolt-0': bolt(0),
  'bolt-1': bolt(1),
  'bolt-2': bolt(2),
  'bolt-3': bolt(3),
  spark: (g) => {
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * TAU + noise(i) * 0.5;
      const far = 9 + noise(i + 9) * 8;
      stroke(g, WHITE, 2.2, [[Math.cos(a) * 5, Math.sin(a) * 5], [Math.cos(a) * far, Math.sin(a) * far]]);
    }
  },
  /** One eye's worth of laser, painted at full strength: a dying beam is this, thinner. */
  laser: (g) => {
    g.rect(-REACH / 2, -5, REACH, 10).fill({ color: 0x5a96ff, alpha: 0.5 });
    g.rect(-REACH / 2, -2.6, REACH, 5.2).fill(0x8fd0ff);
    g.rect(-REACH / 2, -1.1, REACH, 2.2).fill(WHITE);
  },
  flare: (g) => {
    g.circle(0, 0, 20).fill(soft('#8cc8ff', 0.95, 0.2));
    g.circle(0, 0, 7).fill(WHITE);
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * TAU + 0.4;
      stroke(g, 0xcfe6ff, 2.4, [[Math.cos(a) * 11, Math.sin(a) * 11], [Math.cos(a) * 19, Math.sin(a) * 19]]);
    }
  },
  scan: (g) => {
    g.rect(-REACH / 2, -3.4, REACH, 6.8).fill({ color: 0xaa82ff, alpha: 0.6 });
    g.rect(-REACH / 2, -1.4, REACH, 2.8).fill(WHITE);
  },
  /** The light the thin beam is read by, opening from the eye to the width of the germ. */
  fan: (g) => {
    g.poly([-REACH / 2, 0, REACH / 2, -13, REACH / 2, 13], true).fill({ color: 0xbea0ff, alpha: 0.3 });
  },
  /** A column of moving air, wide at the germ and narrow at the mouth it is going into. */
  draught: (g) => {
    g.moveTo(-REACH / 2, -5).quadraticCurveTo(0, -8, REACH / 2, -19).lineTo(REACH / 2, 19)
      .quadraticCurveTo(0, 8, -REACH / 2, 5).closePath()
      .fill(cached('draught', () => new FillGradient({
        type: 'linear', start: { x: 0, y: 0 }, end: { x: 1, y: 0 },
        colorStops: [
          { offset: 0, color: '#d2fff800' }, { offset: 0.22, color: '#d2fff88c' }, { offset: 1, color: '#d2fff80f' },
        ],
      })));
  },
  streak: (g) => { stroke(g, WHITE, 2.2, [[-6, 0], [6, 0]]); },
  fibrin,
  ring: (g) => { g.circle(0, 0, SPREAD).stroke({ color: WHITE, width: 3.4 }); },
  cloud: (g) => { g.circle(0, 0, SPREAD).fill(soft('#ffffff', 1, 0.6)); },
  glow: (g) => { g.circle(0, 0, R).fill(soft('#ffffff', 1, 0.15)); },
  dot: (g) => { g.circle(0, 0, 5).fill(WHITE); },
  /** One bubble of a germ on the boil. Pale and inked: the whole board is orange by the time it shows. */
  bubble: (g) => {
    g.circle(0, 0, R * 0.32).fill(0xfff6dc).stroke({ color: INK, width: R * 0.12 });
  },
  photo: (g) => {
    g.rect(-11, -11, 26, 30).fill({ color: hex(BODY_INTERIOR.shade), alpha: 0.35 });
    g.rect(-13, -14, 26, 30).fill(WHITE);
    g.rect(-10, -11, 20, 19).fill(0x5c3a8c);
  },
} satisfies Record<string, Paint>;

const FURNITURE = {
  shadow: (g) => { oval(g, 0, 0, R, R * 0.35, 0).fill({ color: hex(BODY_INTERIOR.shade), alpha: 0.4 }); },
  /** An antibody, stuck on. Outlined, because it has to be read on top of any of nine colours. */
  tag: (g) => {
    for (const [width, color] of [[R * 0.42, INK], [R * 0.22, hex(CELL_RAMPS.anti.lit)]] as const) {
      stroke(g, color, width, [[0, R * 0.42], [0, 0]]);
      stroke(g, color, width, [[-R * 0.34, -R * 0.34], [0, 0], [R * 0.34, -R * 0.34]]);
    }
  },
  'bar-track': (g) => { g.roundRect(-13, -3, 26, 6, 3).fill(INK); },
  'bar-fill': (g) => { g.roundRect(-11.5, -1.5, 23, 3, 1.5).fill(WHITE); },
  'blood-cell': (g) => {
    oval(g, 0, 0, 5.5, 3.6, 0).fill(hex(BODY_INTERIOR.bloodCell));
    oval(g, 0, 0, 2.6, 1.5, 0).fill(hex(BODY_INTERIOR.bloodCellDip));
  },
  /** An open junction: a swollen rim round the place a cell could sit. */
  socket: (g) => {
    g.circle(0, 3, 19).fill({ color: hex(BODY_INTERIOR.shade), alpha: 0.4 });
    g.circle(0, 0, 19).fill(hex(BODY_INTERIOR.wallShine));
  },
  'socket-heart': (g) => {
    g.circle(0, 0, 14).fill(0xc22b55);
    g.roundRect(-6, -1.5, 12, 3, 1.5).roundRect(-1.5, -6, 3, 12, 1.5).fill(BONE);
  },
  /** Clear in the middle, heat at the edges. Stretched over the whole screen. */
  fringe: (g) => {
    g.rect(-SPREAD, -SPREAD, SPREAD * 2, SPREAD * 2).fill(cached('fringe', () => new FillGradient({
      type: 'radial', innerRadius: 0.3, outerRadius: 0.72,
      colorStops: [{ offset: 0, color: '#ffffff00' }, { offset: 1, color: '#ffffffff' }],
    })));
  },
} satisfies Record<string, Paint>;

const ALL = { ...CELLS, ...TRIMMINGS, ...GERMS, ...SPINNERS, ...FEATURES, ...ACTIONS, ...FURNITURE };

export type StencilName = keyof typeof ALL;

export const STENCILS: Readonly<Record<StencilName, Paint>> = ALL;

export const STENCIL_NAMES = Object.keys(ALL) as readonly StencilName[];
