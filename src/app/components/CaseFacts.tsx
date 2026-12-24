import { caseHasRule, type CaseDefinition } from '@game/content/cases';
import { PATHOGENS } from '@game/content/pathogens';
import type { PathogenKind } from '@game/types';
import { GermPortrait } from './CellPortrait';
import { RuleSymbol } from './RuleSymbol';

const PORTRAIT_SIZE = 42;

/** What is different about this case, in its own words. */
export function RuleCards({ definition }: { readonly definition: CaseDefinition }) {
  return (
    <>
      {definition.rules.map((rule) => (
        <div key={rule.kind} className="rule-card" data-testid="brief-rule">
          <RuleSymbol rule={rule.kind} />
          <div>
            <span className="rule-name">{rule.label}</span>
            <span className="rule-sub">{rule.sub}</span>
          </div>
        </div>
      ))}
    </>
  );
}

/** Every germ the case sends, and how many. */
export function ComingThrough({ definition }: { readonly definition: CaseDefinition }) {
  const totals = new Map<PathogenKind, number>();
  for (const wave of definition.waves) {
    for (const entry of wave) totals.set(entry.kind, (totals.get(entry.kind) ?? 0) + entry.count);
  }

  // The novel rule, and the whole of what it does: this screen exists to be read before a case,
  // and the finale's rule is that there is nothing to read. Hiding the list here rather than
  // emptying the wave table keeps the case a case — the simulation, the sweep and the result
  // sheet all see exactly what is coming; only the player does not.
  const unknown = caseHasRule(definition, 'novel');

  return (
    <section>
      <span className="mono kicker">COMING THROUGH</span>
      {unknown
        ? (
          <p className="row-note" data-testid="brief-unknown">
            Nobody has fought this strain before, so there is nothing to list. You will find out
            what is in each wave when it arrives.
          </p>
        )
        : [...totals].map(([kind, count]) => (
          <div key={kind} className="row" data-testid="brief-enemy">
            <GermPortrait kind={kind} size={PORTRAIT_SIZE} alive />
            <span className="row-name">{PATHOGENS[kind].name}</span>
            <span className="row-note">{PATHOGENS[kind].note}</span>
            <span className="mono">{`×${String(count)}`}</span>
          </div>
        ))}
    </section>
  );
}
