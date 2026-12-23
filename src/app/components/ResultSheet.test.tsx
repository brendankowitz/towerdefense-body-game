import '@testing-library/jest-dom/vitest';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CASE_CLEAR_BANK, INFLAMMATION_PER_PIP, TISSUE_PIPS, WAVE_CLEAR_ENERGY } from '@game/content/rules';
import { STRAIN_NAME } from '@game/content/vaccines';
import type { ResultKind } from '@game/types';
import { ResultSheet } from './ResultSheet';

const RESULTS: readonly ResultKind[] = ['wave', 'case', 'lost'];

const base = {
  waveIndex: 0,
  waveCount: 5,
  kills: 12,
  leaks: 1,
  losses: { through: 0, overreaction: 0, burn: 0 },
  caseTitle: 'Deep cut',
  lastStand: false,
  finalStand: false,
  vaccinated: false,
  lesson: 'learned' as const,
  offer: [],
  keepable: [],
  kept: [],
  onTake: () => undefined,
  onPrimary: () => undefined,
  onLeave: () => undefined,
};

/** The core's own sheet, which is a different result to announce — see `copyFor`. */
const lastStand = { ...base, caseTitle: 'The last stand', lastStand: true };

describe('ResultSheet', () => {
  /**
   * Reported from play: a run that had already lost four pips showed "1 got through" on the
   * loss sheet, because the figure was the wave's. One leak reads as the thing that ended the
   * run. On a loss the number that explains it is the case total.
   */
  it('reports the case total on a loss, not the leaks of the final wave', () => {
    render(<ResultSheet {...base} result="lost" leaks={1} losses={{ ...base.losses, through: TISSUE_PIPS }} />);
    expect(screen.getByTestId('result-leaks').textContent).toBe(String(TISSUE_PIPS));
    expect(screen.getByText('Tissue lost')).toBeInTheDocument();
  });

  describe('says what took the tissue', () => {
    const lose = (through: number, overreaction: number, burn: number, more = {}): string => {
      const { unmount } = render(
        <ResultSheet {...base} {...more} result="lost" losses={{ through, overreaction, burn }} />,
      );
      // Whatever the mix, the figure is the sum of the causes above it.
      expect(screen.getByTestId('result-leaks').textContent).toBe(String(through + overreaction + burn));
      const said = document.querySelector('.result-head')?.textContent ?? '';
      unmount();
      return said;
    };

    it('leaves a loss to germs as it was', () => {
      expect(lose(5, 0, 0)).toContain('It got into the blood.');
      expect(lose(5, 0, 0)).not.toMatch(/took|inflamed|burned/);
    });

    it('never says anything got into the blood when nothing did', () => {
      for (const said of [lose(0, 5, 0), lose(0, 4, 1)]) {
        expect(said).not.toContain('blood');
        expect(said).toContain('Your own body did this.');
        expect(said).toContain('Nothing that got through did harm.');
        expect(said).toContain(`Every ${String(INFLAMMATION_PER_PIP)} kills`);
        expect(said).toContain('let pollen pass');
      }
    });

    it('lists what applies and nothing else, the most of it first', () => {
      const said = lose(1, 3, 2);
      const at = ['inflamed the tissue: 3', 'burned 2', 'got through took 1'].map((words) => said.indexOf(words));
      expect(at).not.toContain(-1);
      expect(at).toEqual([...at].sort((a, b) => a - b));
      expect(said).toContain('most of this');
      expect(lose(4, 0, 1)).not.toContain('inflamed');
      expect(lose(4, 0, 1)).toContain('It got into the blood.');
    });

    it('warns of the burn in the unit the player reads', () => {
      const spy = vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-US');
      expect(lose(1, 0, 4)).toContain('105.8°');
      spy.mockReturnValue('en-GB');
      expect(lose(1, 0, 4)).toContain('41°');
      spy.mockRestore();
    });

    it('keeps the end of a run the end of a run', () => {
      const said = lose(2, 0, 3, { lastStand: true });
      expect(said).toContain('The sickness reached the heart.');
      expect(said).toContain('The fever burned 3.');
      expect(said).toContain('This run is over.');
      expect(said).not.toContain('Next time');
    });
  });

  it('still reports the wave figure when a wave is held', () => {
    render(<ResultSheet {...base} result="wave" leaks={2} />);
    expect(screen.getByTestId('result-leaks').textContent).toBe('2');
    expect(screen.getByText('Got through')).toBeInTheDocument();
  });

  it('announces a vaccine on the win that earns it, and says it is for good', () => {
    render(<ResultSheet {...base} result="case" lesson={{ vaccine: 'virus' }} />);
    expect(screen.getByTestId('result-vaccine')).toHaveTextContent(`${STRAIN_NAME.virus} vaccine earned`);
    expect(screen.getByTestId('result-vaccine')).toHaveTextContent('Every body after this one');
    expect(screen.queryByText(/Immunity to this strain went up/)).not.toBeInTheDocument();
  });

  it('claims no more was learned than was', () => {
    const { rerender } = render(<ResultSheet {...base} result="case" lesson="learned" />);
    expect(screen.getByText(/Immunity to this strain went up/)).toBeInTheDocument();
    rerender(<ResultSheet {...base} result="case" lesson="known" />);
    expect(screen.queryByText(/Immunity to this strain went up/)).not.toBeInTheDocument();
    // Neither a wave nor a loss earns anything, whatever winning would have.
    for (const result of ['wave', 'lost'] as const) {
      rerender(<ResultSheet {...base} result={result} lesson={{ vaccine: 'virus' }} />);
      expect(screen.queryByTestId('result-vaccine')).not.toBeInTheDocument();
    }
  });

  it('states which wave was held and offers the next one', () => {
    render(<ResultSheet {...base} result="wave" waveIndex={2} waveCount={5} />);
    expect(screen.getByTestId('result-kicker').textContent).toBe('WAVE 3 OF 5 HELD');
    expect(screen.getByTestId('result-cta').textContent).toBe('Build for wave 4');
  });

  it('reports the wave reward from the constant that pays it', () => {
    render(<ResultSheet {...base} result="wave" />);
    expect(screen.getByTestId('result-reward').textContent).toBe(`+${String(WAVE_CLEAR_ENERGY)}`);
  });

  it('reports the banked reward on a cleared case, not the wave reward', () => {
    render(<ResultSheet {...base} result="case" />);
    expect(screen.getByTestId('result-kicker').textContent).toBe('DEEP CUT CLEARED');
    expect(screen.getByTestId('result-cta').textContent).toBe('Back to the body');
    expect(screen.getByTestId('result-reward').textContent).toBe(`+${String(CASE_CLEAR_BANK)}`);
  });

  it('pays nothing for a loss', () => {
    render(<ResultSheet {...base} result="lost" />);
    expect(screen.getByTestId('result-reward').textContent).toBe('0');
  });

  it('states a loss without scolding and offers the next move', () => {
    render(<ResultSheet {...base} result="lost" waveIndex={3} />);
    expect(screen.getByTestId('result-kicker').textContent).toBe('TISSUE FAILED · WAVE 4');
    expect(screen.getByTestId('result-title').textContent).toBe('It got into the blood.');
    expect(screen.getByTestId('result-cta').textContent).toBe('Come back tomorrow');
  });

  /**
   * The one result in the game that is not about a region and not about today. Written out here
   * rather than asserted as "not the ordinary copy", because what it must not do is specific:
   * losing the run used to be announced as a region lost "for today" under a button reading
   * "Come back tomorrow", one tap from a map that says the run is over.
   */
  it('announces the end of the run on a lost last stand, rather than a bad day', () => {
    render(<ResultSheet {...lastStand} result="lost" waveIndex={4} />);
    expect(screen.getByTestId('result-kicker').textContent).toBe('THE CORE FAILED · WAVE 5');
    expect(screen.getByTestId('result-title').textContent).toBe('The sickness reached the heart.');
    expect(screen.getByTestId('result-cta').textContent).toBe('End the run');
    expect(screen.getByTestId('result-cta').textContent).not.toBe('Come back tomorrow');
  });

  it('offers no second way out of a lost last stand, the way a cleared case offers none', () => {
    render(<ResultSheet {...lastStand} result="lost" />);
    expect(screen.queryByTestId('result-leave')).not.toBeInTheDocument();
  });

  it('says the run is over for good when the final stand is won, and offers no way out of one', () => {
    const { rerender } = render(<ResultSheet {...lastStand} finalStand result="case" />);
    expect(screen.getByText('The sickness has nowhere left to go.')).toBeInTheDocument();
    rerender(<ResultSheet {...lastStand} finalStand result="wave" />);
    expect(screen.queryByTestId('result-leave')).not.toBeInTheDocument();
  });

  it('says that vaccines outlive the body, when there are any', () => {
    const { rerender } = render(<ResultSheet {...lastStand} vaccinated result="lost" />);
    expect(screen.getByText(/Your vaccines go with you\./)).toBeInTheDocument();
    rerender(<ResultSheet {...lastStand} result="lost" />);
    expect(screen.queryByText(/vaccines/)).not.toBeInTheDocument();
  });

  it('says what winning the last stand did to the map, which is more than the core', () => {
    render(<ResultSheet {...lastStand} result="case" />);
    expect(screen.getByTestId('result-kicker').textContent).toBe('THE CORE HELD');
    expect(screen.getByTestId('result-title').textContent).toBe('The body rallied.');
    expect(screen.getByTestId('result-cta').textContent).toBe('Back to the body');
  });

  it('reports what the wave cost, both ways', () => {
    render(<ResultSheet {...base} result="wave" kills={17} leaks={2} />);
    expect(screen.getByTestId('result-kills').textContent).toBe('17');
    expect(screen.getByTestId('result-leaks').textContent).toBe('2');
  });

  it('uses no exclamation marks and no emoji anywhere, the last stand\'s own copy included', () => {
    for (const props of [base, lastStand]) {
      for (const result of RESULTS) {
        const { container, unmount } = render(<ResultSheet {...props} result={result} />);
        const text = container.textContent;
        expect(text).not.toMatch(/!/);
        expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
        unmount();
      }
    }
  });

  it('offers a way out of a held wave and of a loss, but not out of a cleared case', () => {
    const { rerender } = render(<ResultSheet {...base} result="wave" />);
    expect(screen.queryByTestId('result-leave')).toBeInTheDocument();

    rerender(<ResultSheet {...base} result="lost" />);
    expect(screen.queryByTestId('result-leave')).toBeInTheDocument();

    rerender(<ResultSheet {...base} result="case" />);
    expect(screen.queryByTestId('result-leave')).not.toBeInTheDocument();
  });

  it('reports the primary action and the way out separately', () => {
    const onPrimary = vi.fn();
    const onLeave = vi.fn();
    render(<ResultSheet {...base} result="wave" onPrimary={onPrimary} onLeave={onLeave} />);

    fireEvent.click(screen.getByTestId('result-cta'));
    expect(onPrimary).toHaveBeenCalledOnce();
    expect(onLeave).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('result-leave'));
    expect(onLeave).toHaveBeenCalledOnce();
    expect(onPrimary).toHaveBeenCalledOnce();
  });

  it('rises rather than sliding or bouncing', () => {
    const { container } = render(<ResultSheet {...base} result="wave" />);
    expect(container.querySelectorAll('.rise')).toHaveLength(1);
  });
});
