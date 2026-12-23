import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BODY_LINKS, BODY_NODES } from '@game/content/body';
import { stateOf as frontStateOf, type Front } from '@game/front';
import { BODY_INTERIOR, palette } from '@theme/tokens';
import type { BodyNodeId } from '@game/types';
import { POSE_WIDTH, TALLEST, poseFor, poseHeightFor, type Pose } from './bodyPose';
import { ORBIT_KEYFRAMES } from './orbit';

type NodeState = 'held' | 'hot' | 'besieged' | 'core' | 'link' | 'cold';

interface BodyMapProps {
  readonly front: Front;
  readonly onSelectCase: (node: BodyNodeId) => void;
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
const RIM = 5;

function Figure({ limbs }: { readonly limbs: Pose['limbs'] }) {
  const coat = (extra: number, color: string) => limbs.map(({ name, d, width }) => (
    <path
      key={name}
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

/**
 * What a region's state is, said in a shape as well as a colour: a shield on ground that is held, a
 * warning on ground that is not, a heart on the core. Ground nobody has reached has nothing to say.
 *
 * Not faces. Faces belong to the cells and germs in a fight; a whole body of them is unsettling.
 */
const MARKS: Readonly<Partial<Record<NodeState, string>>> = {
  held: 'M0 -9 L8 -6 V0 Q8 6 0 10 Q-8 6 -8 0 V-6 Z',
  besieged: 'M0 -9 L8 -6 V0 Q8 6 0 10 Q-8 6 -8 0 V-6 Z',
  hot: 'M-2.2 -10 H2.2 L1.4 3 H-1.4 Z M-2.2 7.5 A2.2 2.2 0 1 0 2.2 7.5 A2.2 2.2 0 1 0 -2.2 7.5 Z',
  core: 'M0 9 C-14 0 -9 -10 -4 -8.5 Q-1 -8 0 -4.5 Q1 -8 4 -8.5 C9 -10 14 0 0 9 Z',
};

function Mark({ x, y, r, state }: { readonly x: number; readonly y: number; readonly r: number; readonly state: NodeState }) {
  const d = MARKS[state];
  if (d === undefined) return null;
  return (
    <path
      d={d}
      transform={`translate(${String(x)} ${String(y)}) scale(${String(r / 20)})`}
      fill={BODY_INTERIOR.bone}
      pointerEvents="none"
    />
  );
}

/** A state as the map draws it, for the legend: some of the colours are too close to tell apart alone. */
export function StateDot({ state }: { readonly state: NodeState }) {
  return (
    <svg className="state-dot" viewBox="-20 -20 40 40" aria-hidden="true">
      <circle r={20} fill={STATE_TOKEN[state]} />
      <Mark x={0} y={0} r={22} state={state} />
    </svg>
  );
}

/** Which side of a region its name goes, so that no name crosses a vessel, a neighbour or the screen's edge. */
const NAME_SIDE: Readonly<Partial<Record<BodyNodeId, 'left' | 'below' | 'under-right' | 'over-left'>>> = {
  lungL: 'left', footL: 'left', forearm: 'below', handR: 'below', heart: 'under-right', stomach: 'under-right', gut: 'over-left',
};

/**
 * The least a region can be across and still be easy to hit with a thumb, as a radius. A little over
 * the 22 that makes 44px, because the shortest phones draw the map slightly under full size.
 */
const TAP_RADIUS = 24;

/**
 * Where a besieged region's days go: its upper left, unless a vessel or a neighbour is there. The
 * heart's would land on the left lung and read as the lung's own.
 */
const DAYS_CORNER: Readonly<Partial<Record<BodyNodeId, readonly [x: -1 | 1, y: -1 | 1]>>> = {
  lungR: [1, -1], stomach: [-1, 1], handR: [1, -1], heart: [-1, 1],
};

function daysPlace(node: { readonly id: BodyNodeId; readonly x: number; readonly y: number; readonly r: number }): NamePlace {
  const [dx, dy] = DAYS_CORNER[node.id] ?? [-1, -1];
  return {
    x: node.x + dx * (node.r * 0.8 + 5),
    y: node.y + dy * node.r * 0.8 + (dy > 0 ? 12 : 0),
    anchor: dx > 0 ? 'start' : 'end',
  };
}

interface NamePlace {
  readonly x: number;
  readonly y: number;
  readonly anchor: 'start' | 'middle' | 'end';
}

function namePlace(node: { readonly id: BodyNodeId; readonly x: number; readonly y: number; readonly r: number }): NamePlace {
  switch (NAME_SIDE[node.id]) {
    case 'below': return { x: node.x, y: node.y + node.r + 17, anchor: 'middle' };
    case 'left': return { x: node.x - node.r - 7, y: node.y + 4, anchor: 'end' };
    case 'under-right': return { x: node.x + node.r * 0.75 + 5, y: node.y + node.r + 9, anchor: 'start' };
    case 'over-left': return { x: node.x - node.r - 6, y: node.y - 4, anchor: 'end' };
    default: return { x: node.x + node.r + 7, y: node.y + 4, anchor: 'start' };
  }
}

/**
 * The body graph: every node, every link, the core, and the case under attack circling.
 *
 * Most nodes are regions a case can be fought over; the rest are the heart and the joints the body
 * only routes through. A joint is drawn as a bend in a vessel, without the ring a region carries, because the
 * legend beside this reads NOT REACHED and a joint is never going to be reached — it is not
 * somewhere the season is failing to take you. Which nodes those are is content's to say.
 *
 * It is the same body the fights happen in: the same tissue, and vessels with the same lit wall.
 *
 * State is read straight off `Front` through `stateOf` rather than kept here, so the map and the
 * model it draws can never disagree about which ground is whose.
 */
export function BodyMap({ front, onSelectCase }: BodyMapProps) {
  const svg = useRef<SVGSVGElement>(null);
  const [height, setHeight] = useState<number>(TALLEST);
  // Before the first paint, or the figure would be seen to change its stance.
  useLayoutEffect(() => {
    const element = svg.current;
    if (element === null || typeof ResizeObserver === 'undefined') return;
    const measure = (): void => {
      const box = element.getBoundingClientRect();
      // Nothing to stand in while the page is hidden behind another one.
      if (box.width > 0 && box.height > 0) setHeight(poseHeightFor(box.width, box.height));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => { observer.disconnect(); };
  }, []);
  const { nodes, limbs } = useMemo(() => poseFor(height), [height]);
  const nodeOfId = (id: BodyNodeId) => nodes.find((node) => node.id === id);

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
      ref={svg}
      className="body-map"
      viewBox={`0 0 ${String(POSE_WIDTH)} ${String(height)}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="The body"
    >
      {/* Generated from the ellipse, so the shape is stated once. `.orbit` and the reduced
          motion rule that switches it off both live in typography.css. */}
      <style>{ORBIT_KEYFRAMES}</style>

      <Figure limbs={limbs} />

      {/* Every vessel's wall goes down before any vessel's inside, so they join rather than cross. */}
      <path
        d={BODY_LINKS.map(([from, to]) => {
          const a = nodeOfId(from);
          const b = nodeOfId(to);
          return a === undefined || b === undefined ? '' : `M${String(a.x)} ${String(a.y)}L${String(b.x)} ${String(b.y)}`;
        }).join('')}
        fill="none"
        stroke={BODY_INTERIOR.wallLight}
        strokeWidth={13}
        strokeLinecap="round"
        pointerEvents="none"
      />

      {BODY_LINKS.map(([from, to]) => {
        const a = nodeOfId(from);
        const b = nodeOfId(to);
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

      {/* Three passes rather than one: a region drawn later must not cover the words of one drawn
          earlier, and in a long siege most of them have a ring and something to say. */}
      {nodes.map((node) => {
        const state = stateOf(node.id);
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
                r={node.r + 12}
                fill={STATE_TOKEN.hot}
                opacity={0.4}
              />
            )}
          </g>
        );
      })}

      {nodes.map((node) => {
        const state = stateOf(node.id);
        const interactive = state === 'hot';
        const joint = joints.has(node.id);
        return (
          <g
            key={node.id}
            style={{ cursor: interactive ? 'pointer' : 'default' }}
            onClick={interactive ? () => { onSelectCase(node.id); } : undefined}
          >
            {interactive && <circle cx={node.x} cy={node.y} r={Math.max(TAP_RADIUS, node.r)} fill="transparent" />}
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
            />
            {!joint && <Mark x={node.x} y={node.y} r={node.r} state={state} />}
          </g>
        );
      })}

      {nodes.map((node) => {
        const state = stateOf(node.id);
        const name = namePlace(node);
        const days = daysPlace(node);
        return (
          <g key={node.id} pointerEvents="none">
            {state === 'besieged' && (
              <text
                className="mono map-siege"
                data-testid={`map-siege-${node.id}`}
                x={days.x}
                y={days.y}
                textAnchor={days.anchor}
              >
                {String(front.siege[node.id] ?? 0)}
              </text>
            )}
            {node.label !== undefined && (
              <text
                className="map-label"
                x={name.x}
                y={name.y}
                textAnchor={name.anchor}
                data-testid={`map-label-${node.id}`}
                opacity={state === 'cold' ? 0.85 : 1}
              >
                {/* The heart's colour and symbol already say it is the core. */}
                {node.label.split(' · ')[0]}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
