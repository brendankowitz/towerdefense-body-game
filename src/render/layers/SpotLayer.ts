import { Container, Graphics } from 'pixi.js';
import { CASE_BY_ID } from '@game/content/cases';
import { boardStats } from '@game/systems/stats';
import type { CaseId, SimState } from '@game/types';
import type { Art } from '../art/ArtSheet';
import { Stamps } from '../art/Stamps';
import { BONE, CELL_RAMPS, hex } from '../art/palette';
import { dashedRing, filledCircle } from '../shapes';

const PREVIEW_ALPHA = 0.1;
const PREVIEW_RING_ALPHA = 0.55;
/** Still there during a wave, because the flesh is, but plainly not taking anything. */
const CLOSED_ALPHA = 0.35;

/** The places a cell can stand, and how far the one in hand would reach from each of them. */
export class SpotLayer {
  readonly container = new Container();
  readonly #caseId: CaseId;
  readonly #reaches = new Graphics();
  readonly #sockets: Stamps;
  #painted = '';

  constructor(art: Art, caseId: CaseId) {
    this.#caseId = caseId;
    this.#sockets = new Stamps(art);
    this.container.addChild(this.#reaches, this.#sockets.container);
  }

  draw(state: SimState, clock: number): void {
    const open = state.phase === 'build' || state.phase === 'built';
    const taken = new Set(state.towers.map((tower) => tower.spotIndex));
    this.#drawReaches(state, open, taken);

    this.#sockets.begin();
    CASE_BY_ID[this.#caseId].spots.forEach(([x, y], index) => {
      if (taken.has(index)) return;
      const alpha = open ? 0.95 : CLOSED_ALPHA;
      this.#sockets.stamp('socket', x, y).alpha = alpha;
      const heart = this.#sockets.stamp('socket-heart', x, y);
      heart.alpha = alpha;
      if (open) heart.scale.set(1 + Math.sin(clock * 4 + index) * 0.1);
    });
    this.#sockets.end();
  }

  /**
   * Reach preview. Spots sit as far as 93 from the vessel while most cells reach 54-78, so without
   * this a player can spend on a cell that can never fire and only find out by losing the wave.
   * Showing the ring before the tap answers "will this reach".
   *
   * The range is a tunable, so it is an arbitrary float rather than one of a small set of states,
   * and it has to be in the comparison: otherwise a range moved in the tuning panel would leave
   * the old ring on screen, which is the one thing a balance session most needs to see change.
   */
  #drawReaches(state: SimState, open: boolean, taken: ReadonlySet<number>): void {
    const picked = !open || state.selected === null
      ? null
      : boardStats(state, { kind: state.selected, matured: false });
    const wanted = picked === null ? '' : `${picked.kind}:${String(picked.range)}:${[...taken].sort().join()}`;
    if (wanted === this.#painted) return;
    this.#painted = wanted;

    this.#reaches.clear();
    if (picked === null) return;
    const color = hex(CELL_RAMPS[picked.kind].lit);
    CASE_BY_ID[this.#caseId].spots.forEach(([x, y], index) => {
      if (taken.has(index)) return;
      filledCircle(this.#reaches, x, y, picked.range, BONE, PREVIEW_ALPHA / 2);
      dashedRing(this.#reaches, x, y, picked.range, color, 1.5, 5, 7, PREVIEW_RING_ALPHA);
    });
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}
