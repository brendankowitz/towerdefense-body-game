import { Container, Text } from 'pixi.js';
import { BOARD_HEIGHT, BOARD_WIDTH } from '@game/content/rules';
import type { SimState } from '@game/types';
import { Counters, type Counter } from '../acting/Counters';
import type { Director } from '../acting/Director';
import { INK } from '../art/palette';
import { clamp01 } from '../effects';
import type { Motion } from '../motion';
import { ViewPool } from '../pool';

const COMBO_COLOR = 0xfff3a0;
const RANK_COLOR = 0xdccbff;
const RELIEF_COLOR = 0x7ff5e4;
const BURNED_COLOR = 0xff9a5c;

/** Set once at the largest size anything is said in, and scaled down: text only ever shrinks. */
const TYPE_SIZE = 40;
const POP_SECONDS = 0.12;
const FADE_SECONDS = 0.4;

class WordView {
  readonly text = new Text({
    text: '',
    style: {
      fontFamily: 'Outfit Variable, system-ui, sans-serif', fontSize: TYPE_SIZE, fontWeight: '800',
      fill: 0xffffff, stroke: { color: INK, width: 9, join: 'round' },
    },
  });
  said = '';
}

/** Combo counts and the few things worth a word: a promotion, a fever broken, a burn. */
export class WordLayer {
  readonly container = new Container();
  readonly #counters = new Counters();
  readonly #pool: ViewPool<WordView>;
  #state: SimState | null = null;

  constructor() {
    this.#pool = new ViewPool<WordView>({
      create: () => {
        const view = new WordView();
        view.text.anchor.set(0.5);
        view.text.visible = false;
        this.container.addChild(view.text);
        return view;
      },
      attach: (view) => { view.text.visible = true; },
      detach: (view) => { view.text.visible = false; },
      destroy: (view) => { view.text.destroy(); },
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
      }
    }
  }

  #show(counter: Counter, motion: Motion): void {
    const view = this.#pool.acquire(counter.id);
    if (view.said !== counter.text) {
      view.text.text = counter.text;
      view.said = counter.text;
    }
    const pop = motion === 'reduced' ? 1 : 0.7 + 0.3 * clamp01(counter.age / POP_SECONDS);
    view.text.tint = counter.color;
    view.text.scale.set((counter.size / TYPE_SIZE) * pop);
    view.text.position.set(counter.x, counter.y);
    view.text.alpha = clamp01((counter.life - counter.age) / FADE_SECONDS);
  }

  destroy(): void {
    this.#pool.destroyAll();
    this.container.destroy({ children: true });
  }
}
