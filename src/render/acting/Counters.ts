import { BOARD_HEIGHT, BOARD_WIDTH } from '@game/content/rules';

/**
 * Words that float up off the board, and the rule that no two of them are ever on top of each
 * other. A run of kills would otherwise print ×4 over ×5 over ×6 on the same few pixels, which is
 * when a player most wants to read one.
 */

/** Kills this close to a live counter belong to it, and bump it rather than starting another. */
export const CLUSTER_RADIUS = 95;

const COMBO_SECONDS_SHOWN = 0.9;
const NEWS_SECONDS = 1.5;
const RISE_PER_SECOND = 26;

export interface Counter {
  readonly id: number;
  /** A run of kills, or something said in words. Words win: they are only said once. */
  readonly kind: 'combo' | 'news';
  text: string;
  x: number;
  y: number;
  size: number;
  readonly color: number;
  age: number;
  readonly life: number;
}

export interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** Measured generously rather than exactly, so it holds whichever font turned up. */
export function boxOf(counter: Pick<Counter, 'text' | 'x' | 'y' | 'size'>): Box {
  const halfWidth = halfWidthOf(counter.text, counter.size);
  const halfHeight = counter.size * 0.6;
  return {
    left: counter.x - halfWidth, right: counter.x + halfWidth,
    top: counter.y - halfHeight, bottom: counter.y + halfHeight,
  };
}

function halfWidthOf(text: string, size: number): number {
  return text.length * size * 0.31 + 4;
}

export function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function comboSize(count: number): number {
  return Math.min(34, 15 + count * 1.6);
}

export class Counters {
  readonly #live: Counter[] = [];
  #nextId = 0;

  get live(): readonly Counter[] {
    return this.#live;
  }

  /** Everything rises at one speed, so two that started apart stay apart. */
  advance(seconds: number, rising: boolean): void {
    let kept = 0;
    for (const counter of this.#live) {
      counter.age += seconds;
      if (counter.age >= counter.life) continue;
      if (rising) counter.y -= RISE_PER_SECOND * seconds;
      this.#live[kept] = counter;
      kept += 1;
    }
    this.#live.length = kept;
  }

  clear(): void {
    this.#live.length = 0;
  }

  combo(count: number, x: number, y: number, color: number): void {
    const text = `×${String(count)}`;
    const size = comboSize(count);
    const spot = { text, size, ...this.#within(text, size, x, y) };
    const mine = this.#live.find((other) => other.kind === 'combo'
      && ((other.x - x) ** 2 + (other.y - y) ** 2 < CLUSTER_RADIUS ** 2 || overlaps(boxOf(other), boxOf(spot))));

    if (mine === undefined) {
      this.#place({ ...spot, kind: 'combo', color, life: COMBO_SECONDS_SHOWN });
      return;
    }
    mine.text = text;
    mine.size = size;
    mine.age = 0;
    // It stays where it has risen to. Following the kills back down would put it on their faces.
    Object.assign(mine, this.#within(text, size, mine.x, mine.y));
    this.#settle(mine);
  }

  say(text: string, x: number, y: number, size: number, color: number): void {
    this.#place({ text, size, ...this.#within(text, size, x, y), kind: 'news', color, life: NEWS_SECONDS });
  }

  #place(counter: Omit<Counter, 'id' | 'age'>): void {
    const placed: Counter = { ...counter, id: this.#nextId, age: 0 };
    this.#nextId += 1;
    this.#live.push(placed);
    this.#settle(placed);
  }

  /** Clears the ground around a counter that has just appeared, moved or grown. */
  #settle(placed: Counter): void {
    const clash = (): Counter | undefined => this.#live.find(
      (other) => other !== placed && overlaps(boxOf(other), boxOf(placed)),
    );
    for (let other = clash(); other !== undefined; other = clash()) {
      // The older of two alike has been read. A run of kills gives way to anything in words.
      const loser = placed.kind === 'combo' && other.kind === 'news' ? placed : other;
      this.#live.splice(this.#live.indexOf(loser), 1);
      if (loser === placed) return;
    }
  }

  /** On the board for the whole of its life, however close to an edge the kill was. */
  #within(text: string, size: number, x: number, y: number): { x: number; y: number } {
    const halfWidth = halfWidthOf(text, size);
    const top = size * 0.6 + RISE_PER_SECOND * NEWS_SECONDS;
    return {
      x: Math.min(BOARD_WIDTH - halfWidth, Math.max(halfWidth, x)),
      y: Math.min(BOARD_HEIGHT - size, Math.max(top, y)),
    };
  }
}
