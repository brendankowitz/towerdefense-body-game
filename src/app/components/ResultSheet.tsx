import { CASE_CLEAR_BANK, FEVER_BURN_AT, INFLAMMATION_PER_PIP, WAVE_CLEAR_ENERGY } from '@game/content/rules';
import { STRAIN_NAME } from '@game/content/vaccines';
import type { Lesson } from '@game/progression';
import { palette } from '@theme/tokens';
import { GERM_RAMPS } from '@render/art/palette';
import type { LossCause, MutationId, ResultKind } from '@game/types';
import { useThermometer } from '@app/temperature';
import { KeepPicks, type KeepChoice } from './KeepPicks';
import { MutationPicks } from './MutationPicks';
import { RiseSheet } from './RiseSheet';

interface ResultSheetProps {
  readonly result: ResultKind;
  readonly waveIndex: number;
  readonly waveCount: number;
  /** Of the wave, or of the whole case on a loss, which is what `losses` has to add up against. */
  readonly kills: number;
  readonly leaks: number;
  /** Pips the whole case has cost, by what took them. */
  /** Energy the wave paid, where it is not the usual. */
  readonly waveReward?: number;
  readonly losses: Readonly<Record<LossCause, number>>;
  readonly caseTitle: string;
  /** The core, fought once at the end of a run: the only case whose result ends or spares it. */
  readonly lastStand: boolean;
  /** That same fight with every region held, so that winning it wins the run. */
  readonly finalStand: boolean;
  /** Whether the next body starts with any vaccine: the one thing a lost run leaves behind. */
  readonly vaccinated: boolean;
  /** What winning this case teaches the body. Only read on a case won. */
  readonly lesson: Lesson;
  /** Mutations to choose from. While there are any, choosing one is how the player goes on. */
  readonly offer: readonly MutationId[];
  readonly onTake: (id: MutationId) => void;
  /** What was drafted in a case just won that this body could carry on. */
  readonly keepable: readonly MutationId[];
  readonly kept: readonly MutationId[];
  /** The way on. Carries what the player chose to keep, when there was anything to choose. */
  readonly onPrimary: (keep: KeepChoice | null) => void;
  readonly onLeave: () => void;
}

interface Copy {
  readonly kicker: string;
  readonly title: string;
  /** What took the tissue, when it was not simply germs getting through. */
  readonly cause?: string;
  readonly body: string;
  readonly cta: string;
  readonly accent: string;
  readonly reward: string;
  readonly canLeave: boolean;
  /** What the "got through" figure counts, and the caption that says which. */
  readonly leaks: number;
  readonly leaksCaption: string;
}

const CAUSE: Readonly<Record<LossCause, (pips: string) => string>> = {
  through: (pips) => `Germs that got through took ${pips}.`,
  overreaction: (pips) => `Every ${String(INFLAMMATION_PER_PIP)} kills inflamed the tissue: ${pips}\u00a0lost.`,
  burn: (pips) => `The fever burned ${pips}.`,
};

export interface Blame {
  readonly title: string;
  /** Null when germs getting through is all there was, which the title has already said. */
  readonly cause: string | null;
  /** What to do about it, when most of it was the body's own doing. */
  readonly hint: string | null;
}

/** Why the tissue went, most of it first. */
export function blameFor(losses: ResultSheetProps['losses'], words: (text: string) => string): Blame {
  const { through, overreaction, burn } = losses;
  const own = overreaction + burn;
  if (own === 0) return { title: 'It got into the blood.', cause: null, hint: null };

  const said = (['through', 'overreaction', 'burn'] as const)
    .filter((cause) => losses[cause] > 0)
    .sort((a, b) => losses[b] - losses[a])
    .map((cause) => CAUSE[cause](String(losses[cause])));
  // Not "nothing got through": pollen may well have, and is meant to.
  if (through === 0) said.unshift('Nothing that got through did harm.');
  const cause = said.join(' ');
  if (own <= through) return { title: 'It got into the blood.', cause, hint: null };

  return {
    title: through === 0 ? 'Your own body did this.' : 'Your own body did most of this.',
    cause,
    hint: overreaction >= burn
      ? 'Next time, let pollen pass: Tag marks only real germs, and Engulf eats those first. Breaking a hot fever calms the tissue.'
      : words(`Next time, break the fever before it reaches ${String(FEVER_BURN_AT)}°.`),
  };
}

/**
 * The reward line reports what was actually awarded rather than a fixed `+50` (decision D5),
 * and it reads the constant rather than restating it: a tuning pass moves both together.
 */
function copyFor(props: ResultSheetProps, words: (text: string) => string): Copy {
  const wave = props.waveIndex + 1;

  switch (props.result) {
    case 'wave':
      return {
        kicker: `WAVE ${String(wave)} OF ${String(props.waveCount)} HELD`,
        title: 'Swelling going down.',
        body: 'Build before the next one arrives. Unspent energy carries over.',
        cta: `Build for wave ${String(wave + 1)}`,
        accent: palette.frontline.css,
        reward: `+${String(props.waveReward ?? WAVE_CLEAR_ENERGY)}`,
        // Nothing presses on a body at its final stand, so leaving would be a free second try.
        canLeave: !props.finalStand,
        leaks: props.leaks,
        leaksCaption: 'Got through',
      };
    case 'case':
      return {
        kicker: props.lastStand ? 'THE CORE HELD' : `${props.caseTitle.toUpperCase()} CLEARED`,
        title: props.lastStand ? 'The body rallied.' : 'The region is yours.',
        body: props.lastStand
          // What the win actually did to the map, said here because it is the one result in the
          // game that changes more ground than the region it was fought over (`holdCore`).
          ? props.finalStand
            ? 'The sickness has nowhere left to go.'
            : 'The sickness is off the core and off every road to it. It has to take all of them again to come back.'
          : `Tissue is closing on its own now.${props.lesson === 'learned' ? ' Immunity to this strain went up.' : ''}`,
        cta: 'Back to the body',
        accent: palette.support.css,
        reward: `+${String(CASE_CLEAR_BANK)}`,
        canLeave: false,
        leaks: props.leaks,
        leaksCaption: 'Got through',
      };
    case 'lost': {
      const { title, cause, hint } = blameFor(props.losses, words);
      return {
        kicker: props.lastStand
          ? `THE CORE FAILED · WAVE ${String(wave)}`
          : `TISSUE FAILED · WAVE ${String(wave)}`,
        title: props.lastStand ? 'The sickness reached the heart.' : title,
        ...(cause === null ? {} : { cause }),
        // The ordinary loss is a bad day and says so. The last stand is the end of the run, and
        // the same words — a region lost "for today", a call to come back tomorrow — would
        // promise a tomorrow the map is about to say does not exist. Stated as a fact, once,
        // because that is all it is.
        body: props.lastStand
          ? `This run is over. A new body starts from day one.${props.vaccinated ? ' Your vaccines go with you.' : ''}`
          : `The region is lost for today. ${hint ?? 'What you learned stays with you.'}`,
        cta: props.lastStand ? 'End the run' : 'Come back tomorrow',
        accent: palette.threat.css,
        reward: '0',
        // No second way off a lost last stand: the run ended here, so "leave the region" is not a
        // choice the player has, and offering it was how a lost run could be walked away from.
        canLeave: !props.lastStand,
        // The wave figure is what made this sheet confusing in play: losing the last pip after
        // four earlier waves reported "1 got through", which reads as one leak ending the run.
        // The case total is the number that explains the loss, and it is what the causes add up to.
        leaks: props.losses.through + props.losses.overreaction + props.losses.burn,
        // Not "got through": a fever and an allergy both take pips that nothing leaked for.
        leaksCaption: 'Tissue lost',
      };
    }
  }
}

/**
 * The prototype's titles carried a hard newline (lines 1018–1020). Here the break is CSS
 * (`text-wrap: balance`), so the sentence reads correctly to a screen reader.
 */
export function ResultSheet(props: ResultSheetProps) {
  const { words } = useThermometer();
  const copy = copyFor(props, words);
  const vaccine = props.result === 'case' && typeof props.lesson === 'object' ? props.lesson.vaccine : null;

  return (
    <RiseSheet>
      <div className="result-head">
        <span
          className="mono result-kicker"
          data-testid="result-kicker"
          style={{ color: copy.accent }}
        >
          {copy.kicker}
        </span>
        <h2 className="result-title" data-testid="result-title">{copy.title}</h2>
        {copy.cause !== undefined && <p className="result-cause" data-testid="result-cause">{copy.cause}</p>}
        <p className="result-body">{copy.body}</p>
        {vaccine !== null && (
          <p className="result-vaccine" data-testid="result-vaccine">
            <span className="result-vaccine-dot" style={{ background: GERM_RAMPS[vaccine].base }} />
            <span><b>{`${STRAIN_NAME[vaccine]} vaccine earned.`}</b> Every body after this one starts with it.</span>
          </p>
        )}
      </div>

      <div className="result-stats">
        <div className="result-stat">
          <span className="mono result-figure" data-testid="result-kills">{String(props.kills)}</span>
          <span className="result-caption">Cleared</span>
        </div>
        <div className="result-stat">
          <span className="mono result-figure result-leaks" data-testid="result-leaks">
            {String(copy.leaks)}
          </span>
          <span className="result-caption">{copy.leaksCaption}</span>
        </div>
        <div className="result-stat result-stat-energy">
          <span className="mono result-figure" data-testid="result-reward">{copy.reward}</span>
          <span className="result-caption">Energy</span>
        </div>
      </div>

      <div className="result-actions">
        {props.offer.length > 0 && <MutationPicks offer={props.offer} onTake={props.onTake} />}
        {props.keepable.length > 0 && (
          <KeepPicks keepable={props.keepable} kept={props.kept} onDone={props.onPrimary} />
        )}
        {props.offer.length === 0 && props.keepable.length === 0 && (
          <button
            type="button"
            className="fight-primary"
            data-testid="result-cta"
            style={{ background: copy.accent }}
            onClick={() => { props.onPrimary(null); }}
          >
            {copy.cta}
          </button>
        )}
        {copy.canLeave && (
          <button
            type="button"
            className="fight-secondary"
            data-testid="result-leave"
            onClick={props.onLeave}
          >
            Leave the region
          </button>
        )}
      </div>
    </RiseSheet>
  );
}
