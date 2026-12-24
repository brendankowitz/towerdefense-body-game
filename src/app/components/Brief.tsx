import { arrivalKindFor, strainOf } from '@game/arrivals';
import { caseHasRule, type CaseDefinition } from '@game/content/cases';
import { DEFENDER_BLURBS, DEFENDER_ORDER } from '@game/content/defenders';
import { MUTATIONS } from '@game/content/mutations';
import { ARRIVALS_ENABLED, IMMUNITY_MAX } from '@game/content/rules';
import { STRAIN_ROWS } from '@game/content/vaccines';
import type { MutationId, StrainId } from '@game/types';
import { useThermometer } from '@app/temperature';
import { CellPortrait } from './CellPortrait';
import { ComingThrough, RuleCards } from './CaseFacts';

interface BriefProps {
  readonly definition: CaseDefinition;
  /** Clears banked toward the strain this case credits — profile-derived, passed by the page. */
  readonly strainClears: number;
  /**
   * What the profile's immunity reads as *on this board*: the amnesia mask already applied, from
   * the same `immunityFor` the simulation is built with. Profile-derived and passed by the page,
   * like `strainClears` — this screen never sees a `Profile`.
   */
  readonly memory: Readonly<Record<StrainId, number>>;
  /** Mutations this body carries into the case. */
  readonly kept: readonly MutationId[];
  readonly onStartCase: () => void;
  readonly onBack: () => void;
}

const PORTRAIT_SIZE = 42;

/** What memory will send against a wave table, when it will send anything at all. */
type MemoryResponse = 'marks' | 'killers';

/**
 * The two answers, and the second is the first with teeth — `arrivalKindFor` is what decides
 * which, so a call at full memory that can only ever buy an antibody says "marks" here without a
 * word of this copy changing.
 */
const MEMORY_COPY: Readonly<Record<MemoryResponse, string>> = {
  marks: 'Your body remembers some of what is coming. Tag bodies and help arrives — antibodies that mark, and nothing that kills.',
  killers: 'Your body remembers some of what is coming. Tag bodies and help arrives — antibodies that mark, and killers for what is already marked.',
};

/**
 * What memory will send against *this* case's wave table, or nothing at all.
 *
 * Derived rather than authored per case, so a case that changes what it sends changes what this
 * screen promises with no copy edit — and read off the wave table rather than `definition.credits`,
 * because the strain a case credits is a fact about what clearing it *earns*, not about what walks
 * down its vessel. Every case in the season but one sends a strain it does not credit, so reading
 * `credits` here would quietly drop the help all of those strains are owed.
 *
 * A memory of zero sends nothing, which is the same read `noteRecognition` makes before it banks a
 * mark: no memory, no secondary response, and no separate rule saying so.
 */
function memoryResponseFor(
  definition: CaseDefinition,
  memory: Readonly<Record<StrainId, number>>,
): MemoryResponse | null {
  // The one read of the flag this screen makes. Off, nothing lands on any board, and a brief that
  // promised help anyway would be the one promise the build cannot keep.
  if (!ARRIVALS_ENABLED) return null;

  const remembered = new Set<StrainId>();
  for (const wave of definition.waves) {
    for (const entry of wave) {
      const strain = strainOf(memory, entry.kind);
      if (strain !== undefined && memory[strain] > 0) remembered.add(strain);
    }
  }
  if (remembered.size === 0) return null;

  // A roll of zero takes the killer branch whenever the mix permits one at all, so this asks
  // `arrivalKindFor` whether a killer is reachable rather than comparing to `IMMUNITY_MAX` a
  // second time — the gate that says only a held vaccine buys one lives there and nowhere else.
  const kinds = [...remembered].map((strain) => arrivalKindFor(memory[strain], 0));
  return kinds.includes('killer') ? 'killers' : 'marks';
}

/** The case brief: region, story, the rule, what's coming, how to stop it, the shield line. */
export function Brief({ definition, strainClears, memory, kept, onStartCase, onBack }: BriefProps) {
  const { words } = useThermometer();
  // Hidden on a novel case for the reason the wave table is: there is nothing to read before this
  // one, and what the body would answer with is read off the same table the rule hides.
  const response = caseHasRule(definition, 'novel') ? null : memoryResponseFor(definition, memory);

  const strainRow = STRAIN_ROWS.find((row) => row.key === definition.credits);
  const shield = strainClears >= IMMUNITY_MAX && strainRow !== undefined
    ? strainRow.heldCopy
    : `No vaccine for this strain yet — ${String(strainClears)} of ${String(IMMUNITY_MAX)} learned. Earned, never bought.`;

  return (
    <div className="screen rise brief-screen">
      <div className="screen-body">
        <div className="screen-title">
          <span className="mono kicker">{definition.region}</span>
          <h2 className="screen-heading">{definition.title}</h2>
          <p className="screen-lede">{definition.story}</p>
        </div>

        <RuleCards definition={definition} />

        <ComingThrough definition={definition} />

        {kept.length > 0 && (
          <section data-testid="brief-kept">
            <span className="mono kicker">YOU BRING WITH YOU</span>
            {kept.map((id) => (
              <div key={id} className="row row-stacked">
                <CellPortrait kind={MUTATIONS[id].kind} size={PORTRAIT_SIZE} alive />
                <div className="row-text">
                  <span className="row-name">{MUTATIONS[id].name}</span>
                  <span className="row-note">{words(MUTATIONS[id].text)}</span>
                </div>
              </div>
            ))}
          </section>
        )}

        <section>
          <span className="mono kicker">WAYS TO STOP THEM</span>
          {DEFENDER_ORDER.map((kind) => (
            <div key={kind} className="row row-stacked" data-testid="brief-verb">
              <CellPortrait kind={kind} size={PORTRAIT_SIZE} alive />
              <div className="row-text">
                <span className="row-name">{DEFENDER_BLURBS[kind].name}</span>
                <span className="row-note">{DEFENDER_BLURBS[kind].text}</span>
              </div>
            </div>
          ))}
        </section>

        <div className="shield-card" data-testid="brief-shield">{shield}</div>

        {response !== null && (
          <div className="memory-card" data-response={response} data-testid="brief-memory">
            {MEMORY_COPY[response]}
          </div>
        )}
      </div>

      <footer className="screen-footer">
        <button type="button" className="primary" data-testid="get-in-there" onClick={onStartCase}>
          Get in there
        </button>
        <button type="button" className="secondary" onClick={onBack}>
          Back to the body
        </button>
      </footer>
    </div>
  );
}
