import { Application, Container } from 'pixi.js';
import { BODY_TEMPERATURE, FAST_MULTIPLIER, FEVER_BURN_AT } from '@game/content/rules';
import { MAX_FRAME_SECONDS } from '@game/loop';
import type { CaseId, SimState } from '@game/types';
import { BODY_INTERIOR } from '@theme/tokens';
import type { Box } from './acting/Counters';
import { Director } from './acting/Director';
import { ArtSheet } from './art/ArtSheet';
import { portraitStrip, publishPortraits } from './portraits';
import { castLettering, warmLettering } from './figures/Lettering';
import { printPortraits } from './figures/printPortraits';
import { ArrivalLayer } from './layers/ArrivalLayer';
import { EnemyLayer } from './layers/EnemyLayer';
import { ShotLayer } from './layers/ShotLayer';
import { SplatLayer } from './layers/SplatLayer';
import { SpotLayer } from './layers/SpotLayer';
import { TetherLayer } from './layers/TetherLayer';
import { TissueLayer } from './layers/TissueLayer';
import { TowerLayer } from './layers/TowerLayer';
import { WeatherLayer } from './layers/WeatherLayer';
import { WordLayer } from './layers/WordLayer';
import { motionOf, reducedMotionQuery } from './motion';
import { IDENTITY_VIEWPORT, fitViewport, type Viewport } from './viewport';

/** How far a jolt throws the board, at its hardest, in world units. */
const JOLT_REACH = 4;

/**
 * The board, drawn imperatively from sim state.
 *
 * It still has no clock. Nothing here advances on its own: every frame is a pure function of
 * the state it is handed plus the elapsed time the caller measured, and whoever owns the
 * animation frame decides when that happens. That is what makes "the simulation pauses when
 * the page is hidden" true of the picture as well as the rules — a hidden page simply stops
 * calling `draw`, and the effects freeze with everything else.
 *
 * Each frame the `Director` looks at the state first and works out what everybody is in the middle
 * of doing; the layers then draw that. No layer watches the simulation for itself.
 */
export class BoardRenderer {
  readonly #app: Application;
  readonly #host: HTMLElement;
  readonly #art: ArtSheet;
  readonly #world = new Container();
  readonly #director = new Director();
  readonly #tissue: TissueLayer;
  readonly #spots: SpotLayer;
  readonly #tethers: TetherLayer;
  readonly #towers: TowerLayer;
  readonly #arrivals: ArrivalLayer;
  readonly #enemies: EnemyLayer;
  readonly #shots: ShotLayer;
  readonly #splats: SplatLayer;
  readonly #words = new WordLayer();
  readonly #weather: WeatherLayer;
  readonly #reducedMotion = reducedMotionQuery();
  #viewport: Viewport = IDENTITY_VIEWPORT;

  private constructor(app: Application, host: HTMLElement, caseId: CaseId) {
    this.#app = app;
    this.#host = host;
    const { scale } = fitViewport(host.clientWidth, host.clientHeight);
    this.#art = new ArtSheet(app.renderer, app.renderer.resolution * Math.max(1, scale));
    this.#tissue = new TissueLayer(this.#art, caseId);
    this.#spots = new SpotLayer(this.#art, caseId);
    this.#tethers = new TetherLayer(this.#art);
    this.#towers = new TowerLayer(this.#art);
    this.#arrivals = new ArrivalLayer(this.#art, caseId);
    this.#enemies = new EnemyLayer(this.#art);
    this.#shots = new ShotLayer(this.#art);
    this.#splats = new SplatLayer(this.#art);
    this.#weather = new WeatherLayer(this.#art);

    // Draw order: the body and any fever it is running, which colours the ground and
    // never the characters, then the places a cell can stand and the cells and help standing on
    // it, then what has hold of a germ, then the germs, then what is being thrown at them. A germ
    // is never hidden behind anything that lasts — only a moment's light goes over the top of one,
    // and the words over everything, because they are gone soonest.
    this.#world.addChild(
      this.#tissue.container,
      this.#weather.container,
      this.#spots.container,
      this.#arrivals.container,
      this.#towers.container,
      this.#tethers.container,
      this.#enemies.container,
      this.#shots.container,
      this.#splats.container,
      this.#words.container,
    );
    this.#app.stage.addChild(this.#world);
    this.resize();
    app.renderer.runners.contextChange.add(this);
    performance.mark('p17 layers done');
    warmLettering(app.renderer);
    performance.mark('p17 warmed');
    if (portraitStrip() === null) publishPortraits(printPortraits(app.renderer, this.#art));
  }

  static async create(host: HTMLElement, caseId: CaseId): Promise<BoardRenderer> {
    performance.mark('p17 create');
    const app = new Application();
    await app.init({
      background: BODY_INTERIOR.tissueDeep,
      antialias: true,
      autoDensity: true,
      // Pixi must not own a frame loop or listen for resizes. There is one animation frame
      // in this application and it drives the simulation; this class is called from it.
      autoStart: false,
      sharedTicker: false,
      resolution: globalThis.devicePixelRatio,
      width: host.clientWidth,
      height: host.clientHeight,
    });
    performance.mark('p17 init done');
    await castLettering();
    performance.mark('p17 letters done');
    host.appendChild(app.canvas);
    const made = new BoardRenderer(app, host, caseId);
    performance.mark('p17 constructed');
    return made;
  }

  get canvas(): HTMLCanvasElement {
    return this.#app.canvas;
  }

  get viewport(): Viewport {
    return this.#viewport;
  }

  /** Re-fits the board to the host element. Reprints the ground, so only for a real change of size. */
  resize(): void {
    const width = this.#host.clientWidth;
    const height = this.#host.clientHeight;
    if (width <= 0 || height <= 0) return;

    const { renderer } = this.#app;
    renderer.resize(width, height);
    this.#viewport = fitViewport(width, height);
    this.#world.scale.set(this.#viewport.scale);
    this.#world.position.set(this.#viewport.offsetX, this.#viewport.offsetY);
    this.#paintGround();
  }

  /**
   * Pixi's own notice that the GPU context is new — which on a phone is what coming back from
   * another app can mean. Pictures that were only ever rendered are gone with the old one.
   */
  contextChange(): void {
    this.#art.reprint();
    this.#paintGround();
  }

  #paintGround(): void {
    const seen = this.#seen();
    this.#tissue.fit(this.#app.renderer, seen, this.#app.renderer.resolution * this.#viewport.scale);
    this.#weather.fit(seen);
  }

  /**
   * The part of the world on screen, which is the board and whatever is left over round it, plus
   * the little more that a jolt can swing into view.
   */
  #seen(): Box {
    const { scale, offsetX, offsetY } = this.#viewport;
    const { width, height } = this.#app.screen;
    return {
      left: -offsetX / scale - JOLT_REACH, right: (width - offsetX) / scale + JOLT_REACH,
      top: -offsetY / scale - JOLT_REACH, bottom: (height - offsetY) / scale + JOLT_REACH,
    };
  }

  /**
   * `elapsedSeconds` is the wall time the caller measured for this frame — the same number it
   * handed the simulation, before the simulation scaled it. It is clamped and scaled here the
   * way `GameLoop.advance` clamps and scales its own, so an effect ages on the clock the board
   * is actually running on: a stalled frame does not jump one, and 2× is over twice as fast.
   */
  draw(state: SimState, elapsedSeconds: number): void {
    const motion = motionOf(this.#reducedMotion);
    const seconds = Math.min(elapsedSeconds, MAX_FRAME_SECONDS) * (state.fast ? FAST_MULTIPLIER : 1);
    const director = this.#director;
    director.observe(state, seconds, motion);

    const temperature = state.heat?.temperature ?? BODY_TEMPERATURE;
    this.#tissue.draw(director.clock, (temperature - BODY_TEMPERATURE) / (FEVER_BURN_AT - BODY_TEMPERATURE));
    this.#spots.draw(state, director.clock);
    this.#arrivals.draw(state, director, seconds, motion);
    this.#towers.draw(state, director, seconds, motion);
    this.#tethers.draw(state, director);
    this.#enemies.draw(state, director, seconds, motion);
    this.#shots.draw(director, motion);
    this.#splats.draw(state, director, seconds, motion);
    this.#weather.draw(state);
    this.#words.draw(state, director, seconds, motion);
    this.#shake(motion === 'full' ? director.jolt : 0, director.clock);
    this.#app.render();
  }

  #shake(jolt: number, clock: number): void {
    const { offsetX, offsetY, scale } = this.#viewport;
    const reach = jolt * JOLT_REACH * scale;
    this.#world.position.set(
      offsetX + Math.sin(clock * 91) * reach, offsetY + Math.sin(clock * 73 + 1) * reach,
    );
  }

  destroy(): void {
    this.#app.renderer.runners.contextChange.remove(this);
    this.#tissue.destroy();
    this.#spots.destroy();
    this.#arrivals.destroy();
    this.#towers.destroy();
    this.#tethers.destroy();
    this.#enemies.destroy();
    this.#shots.destroy();
    this.#splats.destroy();
    this.#weather.destroy();
    this.#words.destroy();
    this.#art.destroy();
    // Not `texture: true`: the layers have let go of what was theirs, and what is left over is
    // Pixi's own shared white pixel, which the next board is going to want.
    this.#app.destroy(true, { children: true });
  }
}
