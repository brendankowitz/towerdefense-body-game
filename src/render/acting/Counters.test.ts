import { describe, expect, it } from 'vitest';
import { BOARD_HEIGHT, BOARD_WIDTH } from '@game/content/rules';
import { noise } from '../art/noise';
import { CLUSTER_RADIUS, Counters, boxOf, overlaps } from './Counters';

const COLOR = 0xffffff;

describe('Counters', () => {
  it('keeps one count for a cluster, however many die in it', () => {
    const counters = new Counters();
    for (let count = 2; count < 9; count += 1) counters.combo(count, 180 + count * 3, 200, COLOR);
    expect(counters.live.map((counter) => counter.text)).toEqual(['×8']);
  });

  it('gives a cluster somewhere else its own', () => {
    const counters = new Counters();
    counters.combo(2, 60, 120, COLOR);
    counters.combo(3, 60 + CLUSTER_RADIUS * 2, 320, COLOR);
    expect(counters.live).toHaveLength(2);
  });

  /** Kills arrive wherever they like, words among them. What is on screen has to stay legible. */
  it('never lets two overlap, at any moment of a busy fight', () => {
    const counters = new Counters();
    for (let i = 0; i < 600; i += 1) {
      counters.advance(1 / 60, true);
      if (i % 4 === 0) counters.combo(2 + (i % 40), noise(i) * BOARD_WIDTH, noise(i + 1000) * BOARD_HEIGHT, COLOR);
      if (i % 90 === 0) counters.say('Professor!', noise(i + 7) * BOARD_WIDTH, noise(i + 77) * BOARD_HEIGHT, 22, COLOR);

      const boxes = counters.live.map(boxOf);
      boxes.forEach((box, at) => {
        for (const other of boxes.slice(at + 1)) expect(overlaps(box, other)).toBe(false);
      });
    }
  });

  it('keeps a word on the board however close to the edge it was said', () => {
    for (const [x, y] of [[0, 0], [BOARD_WIDTH, 0], [0, BOARD_HEIGHT], [BOARD_WIDTH, BOARD_HEIGHT]] as const) {
      const counters = new Counters();
      counters.say('Scholar!', x, y, 22, COLOR);
      const [counter] = counters.live;
      if (counter === undefined) throw new Error('Nothing was said');
      const box = boxOf(counter);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(BOARD_WIDTH);
      expect(box.top).toBeGreaterThanOrEqual(0);
    }
  });

  it('does not follow the kills back down onto their faces', () => {
    const counters = new Counters();
    counters.combo(2, 180, 200, COLOR);
    counters.combo(3, 180, 240, COLOR);
    expect(counters.live[0]?.y).toBeLessThanOrEqual(200);
  });

  it('rises only when asked to, and goes in its own time either way', () => {
    const counters = new Counters();
    counters.combo(2, 180, 200, COLOR);
    counters.advance(0.1, false);
    expect(counters.live[0]?.y).toBe(200);
    counters.advance(0.1, true);
    expect(counters.live[0]?.y).toBeLessThan(200);
    counters.advance(60, false);
    expect(counters.live).toHaveLength(0);
  });
});
