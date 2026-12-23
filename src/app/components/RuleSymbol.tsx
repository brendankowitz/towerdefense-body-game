import type { ReactNode } from 'react';
import type { CaseRuleKind } from '@game/types';

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** What each rule does, as a picture: 24 by 24, in one colour. */
const SYMBOLS: Readonly<Record<CaseRuleKind, ReactNode>> = {
  // A drop of blood.
  wound: <path d="M12 3 C15.5 8 18 11 18 14.5 A6 6 0 0 1 6 14.5 C6 11 8.5 8 12 3 Z" fill="currentColor" />,
  // One that becomes two.
  virus: (
    <>
      <circle cx="12" cy="6" r="3.4" fill="currentColor" />
      <path d="M10 10.5 L7.5 14 M14 10.5 L16.5 14" {...line} />
      <circle cx="6.2" cy="18" r="2.9" fill="currentColor" />
      <circle cx="17.8" cy="18" r="2.9" fill="currentColor" />
    </>
  ),
  // A flask, half full.
  poison: (
    <>
      <path d="M9.5 3.5 H14.5 M10.5 4 V9.5 L5.5 18 A2 2 0 0 0 7.3 21 H16.7 A2 2 0 0 0 18.5 18 L13.5 9.5 V4" {...line} />
      <path d="M8.6 15 H15.4 L17 18 Q17.3 19.3 16 19.3 H8 Q6.7 19.3 7 18 Z" fill="currentColor" />
    </>
  ),
  // Round again.
  dormant: <path d="M19 12 A7 7 0 1 1 16.6 6.7 M17.4 2.8 V7.2 H13" {...line} />,
  // A shield with a crack down it.
  amnesia: (
    <>
      <path d="M12 3 L19.5 5.6 V11 C19.5 15.8 16.5 19.3 12 21 C7.5 19.3 4.5 15.8 4.5 11 V5.6 Z" {...line} />
      <path d="M13 6.5 L10.4 10.6 H13.6 L11 16" {...line} strokeWidth="2.2" />
    </>
  ),
  // A flower.
  allergy: (
    <>
      {[0, 72, 144, 216, 288].map((turn) => (
        <ellipse key={turn} cx="12" cy="6.6" rx="3" ry="3.9" fill="currentColor" transform={`rotate(${String(turn)} 12 12)`} />
      ))}
      <circle cx="12" cy="12" r="2.6" fill="var(--threat)" />
    </>
  ),
  novel: (
    <>
      <path d="M8.2 8.6 A3.9 3.9 0 1 1 13.6 12.2 Q12 13 12 15" {...line} strokeWidth="3" />
      <circle cx="12" cy="19.4" r="1.9" fill="currentColor" />
    </>
  ),
};

/** Always beside the rule's name, so it is hidden from a screen reader. */
export function RuleSymbol({ rule }: { readonly rule: CaseRuleKind }) {
  return (
    <svg className="rule-symbol" data-rule={rule} viewBox="-4 -4 32 32" aria-hidden="true">
      {SYMBOLS[rule]}
    </svg>
  );
}
