import { useId, type ReactNode } from 'react';
import type { PatientId } from '@game/types';
import type { Ramp } from '@render/art/palette';

/**
 * Four characters modelled the way the board's cells are: one lump with a light on it, two dots
 * for eyes and a mouth. Drawn here rather than printed by the board, because the map needs one
 * before any board has been opened.
 */
interface Look {
  readonly ramp: Ramp;
  /** Half the width and half the height of the body, in a 100 by 100 square. */
  readonly width: number;
  readonly height: number;
  /** Behind the body, and in front of its face. */
  readonly behind?: ReactNode;
  readonly front?: ReactNode;
}

const INK = '#2B0618';
const GREY = '#BDB6D2';
const line = { fill: 'none', stroke: INK, strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

const LOOKS: { readonly [K in PatientId]: Look } = {
  ordinary: {
    ramp: { lit: '#ffd0b8', base: '#f28a6c', deep: '#a5432f' }, width: 33, height: 33,
    behind: <path d="M44 24 Q46 10 58 12 Q52 16 54 25" fill="#a5432f" />,
  },
  marathoner: {
    ramp: { lit: '#b9ecff', base: '#38aee0', deep: '#135f8c' }, width: 26, height: 38,
    front: (
      <>
        <path d="M26 41 Q50 32 74 41 L73 33 Q50 24 27 33 Z" fill="#ff5d6c" />
        <path d="M73 34 L88 28 L84 37 L91 43 L74 40 Z" fill="#d63a4d" />
      </>
    ),
  },
  toddler: {
    ramp: { lit: '#fff3b0', base: '#f6c433', deep: '#a8740a' }, width: 30, height: 27,
    behind: <path d="M50 34 C40 14 62 10 58 21 C56 27 49 24 52 18" {...line} stroke="#a8740a" />,
    front: (
      <>
        <ellipse cx="50" cy="69" rx="9" ry="6.5" fill="#6fd0c4" />
        <circle cx="50" cy="69" r="3.6" fill="#ffffff" />
      </>
    ),
  },
  grandparent: {
    ramp: { lit: '#e6d8ff', base: '#a68adf', deep: '#5c4196' }, width: 32, height: 31,
    behind: (
      <>
        <circle cx="50" cy="19" r="10" fill={GREY} />
        <circle cx="25" cy="38" r="10" fill={GREY} />
        <circle cx="75" cy="38" r="10" fill={GREY} />
      </>
    ),
    front: (
      <>
        <circle cx="39" cy="53" r="10.5" {...line} strokeWidth="2.6" />
        <circle cx="61" cy="53" r="10.5" {...line} strokeWidth="2.6" />
        <path d="M49 52 Q50 50 51 52" {...line} strokeWidth="2.6" />
      </>
    ),
  },
};

const MIDDLE = 55;

interface PatientPortraitProps {
  readonly patient: PatientId;
  readonly size: number;
}

/** Always beside the patient's name, so it is hidden from a screen reader. */
export function PatientPortrait({ patient, size }: PatientPortraitProps) {
  const light = useId();
  const { ramp, width, height, behind, front } = LOOKS[patient];
  return (
    <svg
      className="patient-portrait" data-patient={patient} viewBox="0 0 100 100"
      width={size} height={size} aria-hidden="true"
    >
      <defs>
        <radialGradient id={light} cx="0.38" cy="0.26" r="0.8">
          <stop offset="0" stopColor={ramp.lit} />
          <stop offset="0.45" stopColor={ramp.base} />
          <stop offset="1" stopColor={ramp.deep} />
        </radialGradient>
      </defs>
      <ellipse cx="50" cy={MIDDLE + height} rx={width * 0.8} ry="4" fill={INK} opacity="0.16" />
      {behind}
      <ellipse cx="50" cy={MIDDLE} rx={width} ry={height} fill={`url(#${light})`} />
      {[39, 61].map((x) => (
        <g key={x}>
          <circle cx={x} cy="53" r="7" fill="#ffffff" />
          <circle cx={x} cy="54" r="3.8" fill={INK} />
          <circle cx={x - 1.3} cy="52.4" r="1.2" fill="#ffffff" />
        </g>
      ))}
      <path d="M43 67 Q50 74 57 67" {...line} />
      {front}
    </svg>
  );
}
