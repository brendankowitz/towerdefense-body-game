import type { CaseDefinition } from '@game/content/cases';
import { GermPortrait } from './CellPortrait';
import { RuleSymbol } from './RuleSymbol';

/** A case as a picture: the germ it is about, or its rule where no one germ stands for it. */
export function CasePoster({ definition, size, beaten = false }: {
  readonly definition: CaseDefinition;
  readonly size: number;
  readonly beaten?: boolean;
}) {
  return definition.poster === undefined
    ? <RuleSymbol rule={definition.rules[0].kind} />
    : <GermPortrait kind={definition.poster} size={size} alive dizzy={beaten} />;
}
