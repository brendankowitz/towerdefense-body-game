import { BODY_MAP_VIEWBOX, BODY_NODES, type BodyNode } from '@game/content/body';
import type { BodyNodeId } from '@game/types';

/**
 * How the figure on the map stands. Content draws a tall one. The room the map gets is often wider
 * than it is tall, and shrinking a tall figure into it shrank every name with it, so here the figure
 * spreads its arms and legs instead: the less height there is, the wider it stands.
 *
 * One unit is one pixel on a phone `POSE_WIDTH` wide, which is what lets a name be given a size that
 * is known to be readable and a region a size that is known to be big enough to tap.
 */
export const POSE_WIDTH = BODY_MAP_VIEWBOX.width;
export const TALLEST = BODY_MAP_VIEWBOX.height;
export const SHORTEST = 300;

type Point = readonly [x: number, y: number];

const SHORT_NODES: Readonly<Record<BodyNodeId, readonly [x: number, y: number, r: number]>> = {
  sinus: [187, 31, 18],
  throat: [187, 78, 16],
  lungL: [124, 124, 18],
  lungR: [250, 124, 18],
  heart: [187, 136, 24],
  stomach: [187, 194, 18],
  gut: [187, 249, 16],
  shoulder: [96, 158, 15],
  forearm: [44, 176, 19],
  shoulderR: [278, 158, 15],
  handR: [330, 176, 18],
  kneeL: [138, 262, 15],
  kneeR: [236, 262, 15],
  footL: [92, 272, 18],
  footR: [282, 272, 18],
};

/** A fat round-ended stroke, in both stances. The two always have the same number of points. */
interface Limb {
  readonly name: string;
  readonly tall: readonly Point[];
  readonly short: readonly Point[];
  readonly width: readonly [short: number, tall: number];
  readonly closed?: true;
}

const LIMBS: readonly Limb[] = [
  { name: 'head', tall: [[187, 54], [187, 56]], short: [[187, 36], [187, 38]], width: [62, 92] },
  { name: 'neck', tall: [[187, 90], [187, 130]], short: [[187, 60], [187, 100]], width: [40, 44] },
  {
    name: 'trunk',
    tall: [[150, 158], [224, 158], [214, 250], [216, 326], [158, 326], [160, 250]],
    short: [[140, 132], [234, 132], [224, 190], [222, 246], [152, 246], [150, 190]],
    width: [52, 62],
    closed: true,
  },
  { name: 'armL', tall: [[136, 156], [102, 194], [64, 256]], short: [[136, 132], [92, 160], [42, 176]], width: [48, 56] },
  { name: 'armR', tall: [[238, 156], [272, 194], [310, 256]], short: [[238, 132], [282, 160], [332, 176]], width: [48, 56] },
  { name: 'legL', tall: [[160, 330], [146, 388], [146, 452]], short: [[160, 246], [126, 262], [92, 270]], width: [46, 58] },
  { name: 'legR', tall: [[214, 330], [228, 388], [228, 452]], short: [[214, 246], [248, 262], [282, 270]], width: [46, 58] },
];

export interface Pose {
  readonly height: number;
  readonly nodes: readonly BodyNode[];
  readonly limbs: readonly { readonly name: string; readonly d: string; readonly width: number }[];
}

/** The tallest the figure can stand in a box this size without drawing anything under full size. */
export function poseHeightFor(boxWidth: number, boxHeight: number): number {
  const scale = Math.min(1, boxWidth / POSE_WIDTH);
  if (scale <= 0) return TALLEST;
  return Math.min(TALLEST, Math.max(SHORTEST, Math.floor(boxHeight / scale)));
}

export function poseFor(height: number): Pose {
  const stretch = (height - SHORTEST) / (TALLEST - SHORTEST);
  const between = (short: number, tall: number): number => (
    Math.round((short + (tall - short) * stretch) * 10) / 10
  );
  return {
    height,
    nodes: BODY_NODES.map((node) => {
      const [x, y, r] = SHORT_NODES[node.id];
      return { ...node, x: between(x, node.x), y: between(y, node.y), r: between(r, node.r) };
    }),
    limbs: LIMBS.map(({ name, tall, short, width, closed }) => ({
      name,
      width: between(...width),
      d: `M${tall.map(([x, y], i) => {
        const [sx, sy] = short[i] ?? [x, y];
        return `${String(between(sx, x))} ${String(between(sy, y))}`;
      }).join('L')}${closed === true ? 'Z' : ''}`,
    })),
  };
}
