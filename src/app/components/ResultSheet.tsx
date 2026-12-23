import { CASE_CLEAR_BANK, WAVE_CLEAR_ENERGY } from '@game/content/rules';
import { STRAIN_NAME } from '@game/content/vaccines';
import type { Lesson } from '@game/progression';
import { palette } from '@theme/tokens';
import { GERM_RAMPS } from '@render/art/palette';
import type { MutationId, ResultKind } from '@game/types';
import { KeepPicks, type KeepChoice } from './KeepPicks';
import { MutationPicks } from './MutationPicks';
import { RiseSheet } from './RiseSheet';

interface ResultSheetProps {
  readonly result: ResultKind;
  readonly waveIndex: number;
  readonly waveCount: number;
  readonly kills: number;
  readonly leaks: number;
  /** Pips remaining. On a loss the sheet reports the case total, not this wave's. */
  readonly tissue: number;
  /** Pips the case opened with, which is not the same for every patient. */
  readonly openingTissue: number;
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
  readonly body: string;
  readonly cta: string;
  readonly accent: string;
  readonly reward: string;
  readonly canLeave: boolean;
  /** What the "got through" figure counts, and the caption that says which. */
  readonly leaks: number;
  readonly leaksCaption: string;
}

/**
 * The reward line reports what was actually awarded rather than a fixed `+50` (decision D5),
 * and it reads the constant rather than restating it: a tuning pass moves both together.
 */
function copyFor(props: ResultSheetProps): Copy {
  const wave = props.waveIndex + 1;

  switch (props.result) {
    case 'wave':
      return {
        kicker: `WAVE ${String(wave)} OF ${String(props.waveCount)} HELD`,
        title: 'Swelling going down.',
        body: 'Build before the next one arrives. Unspent energy carries over.',
        cta: `Build for wave ${String(wave + 1)}`,
        accent: palette.frontline.css,
        reward: `+${String(WAVE_CLEAR_ENERGY)}`,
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
    case 'lost':
      return {
        kicker: props.lastStand
          ? `THE CORE FAILED · WAVE ${String(wave)}`
          : `TISSUE FAILED · WAVE ${String(wave)}`,
        title: props.lastStand ? 'The sickness reached the heart.' : 'It got into the blood.',
        // The ordinary loss is a bad day and says so. The last stand is the end of the run, and
        // the same words — a region lost "for today", a call to come back tomorrow — would
        // promise a tomorrow the map is about to say does not exist. Stated as a fact, once,
        // because that is all it is.
        body: props.lastStand
          ? `This run is over. A new body starts from day one.${props.vaccinated ? ' Your vaccines go with you.' : ''}`
          : 'The region is lost for today. What you learned stays with you.',
        cta: props.lastStand ? 'End the run' : 'Come back tomorrow',
        accent: palette.threat.css,
        reward: '0',
        // No second way off a lost last stand: the run ended here, so "leave the region" is not a
        // choice the player has, and offering it was how a lost run could be walked away from.
        canLeave: !props.lastStand,
        // The wave figure is what made this sheet confusing in play: losing the last pip after
        // four earlier waves reported "1 got through", which reads as one leak ending the run.
        // The case total is the number that explains the loss.
        leaks: Math.max(0, props.openingTissue - Math.max(0, props.tissue)),
        // Not "got through": a fever and an allergy both take pips that nothing leaked for.
        leaksCaption: 'Tissue lost',
      };
  }
}

/**
 * The prototype's titles carried a hard newline (lines 1018–1020). Here the break is CSS
 * (`text-wrap: balance`), so the sentence reads correctly to a screen reader.
 */
export function ResultSheet(props: ResultSheetProps) {
  const copy = copyFor(props);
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
