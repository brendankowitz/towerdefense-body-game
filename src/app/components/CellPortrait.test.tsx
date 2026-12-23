import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFENDER_ORDER } from '@game/content/defenders';
import { CELL_RAMPS } from '@render/art/palette';
import { CAST, GERM_ORDER, PORTRAIT_POSES, publishPortraits } from '@render/portraits';
import { CellPortrait, GermPortrait, cellColor } from './CellPortrait';

const everybody = (alive = false) => render(
  <>
    {DEFENDER_ORDER.map((kind) => <CellPortrait key={kind} kind={kind} size={38} alive={alive} />)}
    {GERM_ORDER.map((kind) => <GermPortrait key={kind} kind={kind} size={38} alive={alive} />)}
  </>,
);
const portraits = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('.cell-portrait')];

afterEach(() => { act(() => { publishPortraits(''); }); });

describe('CellPortrait', () => {
  // One character more without a new picture, and every face after it would be somebody else's.
  it('has a picture with a square for every character in every pose', () => {
    const webp = readFileSync('src/app/components/portraits.webp');
    // How a WebP with see-through parts begins: its size, less one, in three bytes a side.
    expect(webp.toString('latin1', 12, 16)).toBe('VP8X');
    const width = webp.readUIntLE(24, 3) + 1;
    const height = webp.readUIntLE(27, 3) + 1;
    expect(width / CAST.length).toBe(height / PORTRAIT_POSES.length);
  });

  it('takes the colour round a portrait from the board, one to a cell', () => {
    for (const kind of DEFENDER_ORDER) expect(cellColor(kind)).toBe(CELL_RAMPS[kind].base);
    expect(new Set(DEFENDER_ORDER.map(cellColor)).size).toBe(DEFENDER_ORDER.length);
  });

  it('shows the picture as soon as it has arrived, a different piece for each character', () => {
    const { container } = everybody();
    act(() => { publishPortraits('data:image/png;base64,AAAA'); });

    const shown = portraits(container);
    expect(shown).toHaveLength(DEFENDER_ORDER.length + GERM_ORDER.length);
    for (const portrait of shown) expect(portrait.style.backgroundImage).toContain('AAAA');
    expect(new Set(shown.map((portrait) => portrait.style.backgroundPosition)).size).toBe(shown.length);
  });

  it('keeps its size when the picture arrives, so the dock does not move', () => {
    const { container } = everybody();
    const size = () => portraits(container).map(({ style }) => [style.width, style.height]);
    const before = size();
    act(() => { publishPortraits('data:image/png;base64,BBBB'); });
    expect(size()).toEqual(before);
  });

  it('looks about only where it is asked to and has a face, and no two in step', () => {
    act(() => { publishPortraits('data:image/png;base64,CCCC'); });
    const still = everybody();
    for (const portrait of portraits(still.container)) expect(portrait).not.toHaveClass('portrait-alive');
    still.unmount();

    const alive = portraits(everybody(true).container);
    for (const portrait of alive) expect(portrait).toHaveClass('portrait-alive');
    expect(new Set(alive.map(({ style }) => style.animationDelay)).size).toBeGreaterThan(alive.length / 2);
  });

  it('stays still when it is dizzy, and shows another picture than at its ease', () => {
    act(() => { publishPortraits('data:image/png;base64,DDDD'); });
    const { container } = render(<><GermPortrait kind="staph" size={38} alive dizzy /><GermPortrait kind="staph" size={38} alive /></>);
    const [dizzy, well] = portraits(container);
    expect(dizzy).not.toHaveClass('portrait-alive');
    expect(dizzy?.style.backgroundPosition).not.toBe(well?.style.backgroundPosition);
  });

  it('is left out of what a screen reader says, since the name is always beside it', () => {
    const { container } = everybody();
    for (const portrait of portraits(container)) expect(portrait).toHaveAttribute('aria-hidden', 'true');
  });
});
