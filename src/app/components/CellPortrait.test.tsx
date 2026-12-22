import '@testing-library/jest-dom/vitest';
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFENDER_ORDER } from '@game/content/defenders';
import { CELL_RAMPS } from '@render/art/palette';
import { publishPortraits } from '@render/portraits';
import { CellPortrait, cellColor } from './CellPortrait';

const everyCell = () => render(
  <>{DEFENDER_ORDER.map((kind) => <CellPortrait key={kind} kind={kind} size={38} />)}</>,
);
const portraits = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('.cell-portrait')];

afterEach(() => { act(() => { publishPortraits(''); }); });

describe('CellPortrait', () => {
  it('takes the colour round a portrait from the board, one to a cell', () => {
    for (const kind of DEFENDER_ORDER) expect(cellColor(kind)).toBe(CELL_RAMPS[kind].base);
    expect(new Set(DEFENDER_ORDER.map(cellColor)).size).toBe(DEFENDER_ORDER.length);
  });

  it('shows what the board printed as soon as it has printed it, a different piece for each cell', () => {
    const { container } = everyCell();
    act(() => { publishPortraits('data:image/png;base64,AAAA'); });

    const shown = portraits(container);
    expect(shown).toHaveLength(DEFENDER_ORDER.length);
    for (const portrait of shown) expect(portrait.style.backgroundImage).toContain('AAAA');
    expect(new Set(shown.map((portrait) => portrait.style.backgroundPosition)).size).toBe(shown.length);
  });

  it('keeps its size when the picture arrives, so the dock does not move', () => {
    const { container } = everyCell();
    const size = () => portraits(container).map(({ style }) => [style.width, style.height]);
    const before = size();
    act(() => { publishPortraits('data:image/png;base64,BBBB'); });
    expect(size()).toEqual(before);
  });

  it('is left out of what a screen reader says, since the name is always beside it', () => {
    const { container } = everyCell();
    for (const portrait of portraits(container)) expect(portrait).toHaveAttribute('aria-hidden', 'true');
  });
});
