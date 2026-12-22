import { BODY_LINKS, BODY_MAP_VIEWBOX, BODY_NODES } from '@game/content/body';
import { stateOf as frontStateOf, type Front } from '@game/front';
import { BODY_INTERIOR, palette } from '@theme/tokens';
import type { BodyNodeId } from '@game/types';
import { ORBIT_KEYFRAMES } from './orbit';

type NodeState = 'held' | 'hot' | 'besieged' | 'core' | 'link' | 'cold';

interface BodyMapProps {
  readonly front: Front;
  readonly onSelectCase: (node: BodyNodeId) => void;
  /**
   * Whether the page would let the player shore up ground right now — drawn as a hint on the
   * ground itself, nothing more. `<svg>` is `role="img"`, which flattens everything inside it for
   * assistive technology, so this can never be the control that actually spends the bank; that
   * control is a real button the page renders itself, next to the day's choices. This prop only
   * decides whether the map hints that the button exists.
   */
  readonly canShoreUp?: boolean;
}

/** A region nobody has reached: there, and not yet anybody's business. */
const ASLEEP = '#C4718A';

const STATE_TOKEN: Record<NodeState, string> = {
  held: palette.frontline.css,
  hot: palette.threat.css,
  // Besieged ground is still the player's, so it wears the held colour — the ring around it,
  // not the ground itself, is what says a wall is coming down.
  besieged: palette.frontline.css,
  core: palette.core.css,
  link: BODY_INTERIOR.lumenEdge,
  cold: ASLEEP,
};

/**
 * The figure the graph sits in: a head, a trunk, two arms and two legs, each a fat round-ended
 * stroke. Drawn twice, the first a little fatter and lighter, which is what gives it an edge without
 * the limbs showing seams where they cross.
 */
const LIMBS: readonly { readonly d: string; readonly width: number }[] = [
  { d: 'M187 54 L187 56', width: 92 },
  { d: 'M187 90 L187 130', width: 44 },
  { d: 'M150 158 L224 158 L214 250 L216 326 L158 326 L160 250 Z', width: 62 },
  { d: 'M136 156 L102 194 L64 256', width: 56 },
  { d: 'M238 156 L272 194 L310 256', width: 56 },
  { d: 'M160 330 L146 388 L146 452', width: 58 },
  { d: 'M214 330 L228 388 L228 452', width: 58 },
];
const RIM = 5;

function Figure() {
  const coat = (extra: number, color: string) => LIMBS.map(({ d, width }) => (
    <path
      key={d}
      d={d}
      fill={color}
      stroke={color}
      strokeWidth={width + extra}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ));
  return (
    <g pointerEvents="none">
      {coat(RIM * 2, BODY_INTERIOR.wallLight)}
      {coat(0, BODY_INTERIOR.tissueLit)}
    </g>
  );
}

/** How a region feels about its state: asleep, pleased, alarmed or under strain. */
function Face({ x, y, r, state }: { readonly x: number; readonly y: number; readonly r: number; readonly state: NodeState }) {
  const mouths: Record<NodeState, string> = {
    held: 'M-5 4 Q0 10 5 4',
    core: 'M-5 4 Q0 9 5 4',
    hot: 'M-5 8 Q0 2 5 8',
    besieged: 'M-5 6 L-2.5 4 L0 6 L2.5 4 L5 6',
    cold: 'M-2.5 6 L2.5 6',
    link: '',
  };
  const line = {
    stroke: BODY_INTERIOR.ink, strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none',
  } as const;
  return (
    <g transform={`translate(${String(x)} ${String(y)}) scale(${String(r / 20)})`} pointerEvents="none">
      {state === 'cold'
        ? <path d="M-9 -2 Q-6 1 -3 -2 M3 -2 Q6 1 9 -2" {...line} />
        : [-6, 6].map((eye) => (
          <g key={eye}>
            <ellipse cx={eye} cy={-3} rx={4.2} ry={4.8} fill="#FFFFFF" />
            <ellipse cx={eye} cy={-2.4} rx={2} ry={2.4} fill={BODY_INTERIOR.ink} />
          </g>
        ))}
      {state === 'hot' && <path d="M-11 -11 L-3 -8 M11 -11 L3 -8" {...line} />}
      <path d={mouths[state]} {...line} />
    </g>
  );
}

/** Which side of a region its name goes, so that no name crosses a vessel, a neighbour or the edge. */
const NAME_SIDE: Readonly<Partial<Record<BodyNodeId, 'left' | 'below'>>> = {
  lungL: 'left', footL: 'left', forearm: 'below', handR: 'below',
};
const LINE_HEIGHT = 13;

interface NamePlace {
  readonly x: number;
  readonly y: number;
  readonly anchor: 'start' | 'middle' | 'end';
}

function namePlace(node: { readonly id: BodyNodeId; readonly x: number; readonly y: number; readonly r: number }): NamePlace {
  const side = NAME_SIDE[node.id];
  if (side === 'below') return { x: node.x, y: node.y + node.r + 17, anchor: 'middle' };
  if (side === 'left') return { x: node.x - node.r - 9, y: node.y + 4, anchor: 'end' };
  return { x: node.x + node.r + 9, y: node.y + 4, anchor: 'start' };
}

/**
 * The body graph: every node, every link, the core, and the case under attack circling.
 *
 * Most nodes are regions a case can be fought over; the rest are the heart and the joints the body
 * only routes through. A joint is drawn faintly and without the ring a region carries, because the
 * legend beside this reads NOT REACHED and a joint is never going to be reached — it is not
 * somewhere the season is failing to take you. Which nodes those are is content's to say.
 *
 * It is the same body the fights happen in: the same tissue, and vessels with the same lit wall.
 *
 * State is read straight off `Front` through `stateOf` rather than kept here, so the map and the
 * model it draws can never disagree about which ground is whose.
 */
export function BodyMap({ front, onSelectCase, canShoreUp }: BodyMapProps) {
  const joints = new Set(BODY_NODES.filter((node) => node.connective === true).map((n) => n.id));

  /**
   * `core` and `link` are drawings, not states: they are what the map shows for a node the front
   * line has no claim on either way. So both are only ever a substitute for `cold`, never for a
   * node the player holds.
   *
   * The heart is why that distinction has to be written this way round. A heart the player has
   * won and now holds is not infected, so short-circuiting on `infected` alone drew the serene
   * untouched core over the one wall the entire run exists to protect — no besieged ring, no
   * countdown — for the whole of a second siege the model spends thirteen lines making visible.
   */
  const stateOf = (id: BodyNodeId): NodeState => {
    const state = frontStateOf(front, id);
    if (state !== 'cold') return state;
    if (id === 'heart') return 'core';
    return joints.has(id) ? 'link' : 'cold';
  };

  const isHeld = (state: NodeState): boolean => state === 'held' || state === 'besieged';

  return (
    <svg
      className="body-map"
      viewBox={`0 0 ${String(BODY_MAP_VIEWBOX.width)} ${String(BODY_MAP_VIEWBOX.height)}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="The body"
    >
      {/* Generated from the ellipse, so the shape is stated once. `.orbit` and the reduced
          motion rule that switches it off both live in typography.css. */}
      <style>{ORBIT_KEYFRAMES}</style>

      <Figure />

      {/* Every vessel's wall goes down before any vessel's inside, so they join rather than cross. */}
      <path
        d={BODY_LINKS.map(([from, to]) => {
          const a = BODY_NODES.find((n) => n.id === from);
          const b = BODY_NODES.find((n) => n.id === to);
          return a === undefined || b === undefined ? '' : `M${String(a.x)} ${String(a.y)}L${String(b.x)} ${String(b.y)}`;
        }).join('')}
        fill="none"
        stroke={BODY_INTERIOR.wallLight}
        strokeWidth={13}
        strokeLinecap="round"
        pointerEvents="none"
      />

      {BODY_LINKS.map(([from, to]) => {
        const a = BODY_NODES.find((n) => n.id === from);
        const b = BODY_NODES.find((n) => n.id === to);
        if (a === undefined || b === undefined) return null;
        const hot = stateOf(from) === 'hot' || stateOf(to) === 'hot';
        const held = isHeld(stateOf(from)) || isHeld(stateOf(to));
        return (
          <line
            key={`${from}-${to}`}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            stroke={hot ? STATE_TOKEN.hot : held ? STATE_TOKEN.held : STATE_TOKEN.link}
            strokeWidth={8}
            strokeLinecap="round"
          />
        );
      })}

      {BODY_NODES.map((node) => {
        const state = stateOf(node.id);
        const interactive = state === 'hot';
        const shoreable = isHeld(state) && canShoreUp === true;
        const name = namePlace(node);
        const joint = joints.has(node.id);
        return (
          <g key={node.id}>
            {/* The sickness itself, circling the region it has taken. Still the only thing on
                this screen that moves, and still only ever on a threat.
                Besieged ground wears the same ring — the danger reads the same way at a glance
                — but it never orbits. The orbit is the sickness circling ground it already
                holds; a besieged region is still the player's, so there is nothing there to
                circle, and the board's one rule is that only a threat pulses. */}
            {(state === 'hot' || state === 'besieged') && (
              <circle
                className={state === 'hot' ? 'orbit' : undefined}
                cx={node.x}
                cy={node.y}
                r={node.r + 16}
                fill={STATE_TOKEN.hot}
                opacity={0.4}
              />
            )}
            <circle
              data-testid={`map-node-${node.id}`}
              data-state={state}
              cx={node.x}
              cy={node.y}
              // A joint is a bend in a vessel, so it is as wide as one and wears no ring.
              r={joint ? 4 : node.r}
              fill={STATE_TOKEN[state]}
              stroke={joint ? 'none' : BODY_INTERIOR.bone}
              strokeWidth={state === 'core' ? 4 : 3}
              style={{ cursor: interactive ? 'pointer' : 'default' }}
              onClick={interactive ? () => { onSelectCase(node.id); } : undefined}
            />
            {!joint && <Face x={node.x} y={node.y} r={node.r} state={state} />}
            {state === 'besieged' && (
              <text
                className="mono map-siege"
                data-testid={`map-siege-${node.id}`}
                x={node.x - node.r * 0.8 - 5}
                y={node.y - node.r * 0.8}
                textAnchor="end"
              >
                {String(front.siege[node.id] ?? 0)}
              </text>
            )}
            {/* A hint only — never a control. The real, focusable "shore up" button lives in
                the page's own DOM, next to the day's choices, because everything inside an
                `role="img"` svg is invisible to assistive technology. */}
            {shoreable && (
              <text
                className="mono map-shoreup"
                data-testid={`map-shoreup-${node.id}`}
                x={name.x}
                y={name.y + LINE_HEIGHT}
                textAnchor={name.anchor}
                pointerEvents="none"
              >
                SHORE UP
              </text>
            )}
            {node.label !== undefined && (
              <text
                className="mono map-label"
                x={name.x}
                y={name.y}
                textAnchor={name.anchor}
                opacity={state === 'cold' ? 0.75 : 1}
              >
                {node.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
