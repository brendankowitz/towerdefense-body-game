import { Container } from 'pixi.js';
import { BOARD_HEIGHT, BOARD_WIDTH } from '@game/content/rules';
import type { SimState } from '@game/types';
import { Counters, type Counter } from '../acting/Counters';
import type { Director } from '../acting/Director';
import { clamp01 } from '../effects';
import { Lettering } from '../figures/Lettering';
import type { Motion } from '../motion';
import { ViewPool } from '../pool';

const COMBO_COLOR = 0xfff3a0;
const RANK_COLOR = 0xdccbff;
const RELIEF_COLOR = 0x7ff5e4;
const BURNED_COLOR = 0xff9a5c;
const INFLAMED_COLOR = 0xff8fc4;

const POP_SECONDS = 0.12;
const FADE_SECONDS = 0.4;

/** Combo counts and the few things worth a word: a promotion, a fever broken, a burn, an overreaction, a germ that did no harm. */
export class WordLayer {
  readonly container = new Container();
  readonly #counters = new Counters();
  readonly #pool: ViewPool<Lettering>;
  #state: SimState | null = null;

  constructor() {
    this.#pool = new ViewPool<Lettering>({
      create: () => {
        const view = new Lettering();
        view.visible = false;
        this.container.addChild(view);
        return view;
      },
      attach: (view) => { view.visible = true; },
      detach: (view) => { view.visible = false; },
      destroy: (view) => { view.destroy({ children: true }); },
    });
  }

  draw(state: SimState, director: Director, elapsedSeconds: number, motion: Motion): void {
    if (state !== this.#state) {
      this.#state = state;
      this.#counters.clear();
    }
    this.#counters.advance(elapsedSeconds, motion === 'full');
    this.#listen(state, director);

    this.#pool.beginFrame();
    for (const counter of this.#counters.live) this.#show(counter, motion);
    this.#pool.endFrame();
  }

  #listen(state: SimState, director: Director): void {
    for (const kill of director.kills) {
      if (kill.combo < 2) continue;
      const eater = state.towers.find((tower) => tower.spotIndex === kill.eatenBy);
      if (eater === undefined) this.#counters.combo(kill.combo, kill.x, kill.y - 18, COMBO_COLOR);
      else this.#counters.combo(kill.combo, eater.x, eater.y - 32, COMBO_COLOR);
    }
    for (const news of director.news) {
      switch (news.kind) {
        case 'rank':
          this.#counters.say(news.stage === 1 ? 'Scholar!' : 'Professor!', news.x, news.y - 44, 22, RANK_COLOR);
          break;
        case 'relief':
          this.#counters.say(`+${String(news.payout)} energy`, BOARD_WIDTH / 2, BOARD_HEIGHT / 2, 36, RELIEF_COLOR);
          break;
        case 'burned':
          this.#counters.say('Burning yourself!', BOARD_WIDTH / 2, 100, 28, BURNED_COLOR);
          break;
        case 'inflamed':
          // Under a burn, not over it: the two can come on one frame, and both are worth reading.
          this.#counters.say('Overreacting!', BOARD_WIDTH / 2, 150, 28, INFLAMED_COLOR);
          break;
        case 'harmless':
          this.#counters.say('Harmless!', news.x, news.y, 22, RELIEF_COLOR);
          break;
      }
    }
  }

  #show(counter: Counter, motion: Motion): void {
    const view = this.#pool.acquire(counter.id);
    const pop = motion === 'reduced' ? 1 : 0.7 + 0.3 * clamp01(counter.age / POP_SECONDS);
    view.say(counter.text, counter.size * pop, counter.color);
    view.position.set(counter.x, counter.y);
    view.alpha = clamp01((counter.life - counter.age) / FADE_SECONDS);
  }

  destroy(): void {
    this.#pool.destroyAll();
    this.container.destroy({ children: true });
  }
}
