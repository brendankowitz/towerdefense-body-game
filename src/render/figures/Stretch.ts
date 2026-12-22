import { Container } from 'pixi.js';

/**
 * A body that can be pulled out along any line, not only up and down.
 *
 * Two containers turned against each other: the outer one is turned to face the pull and stretched
 * there, and the inner one is turned back so that what it holds stays upright.
 */
export class Stretch extends Container {
  readonly body = new Container();

  constructor() {
    super();
    this.addChild(this.body);
  }

  pull(angle: number, along: number, across: number): void {
    this.rotation = angle;
    this.body.rotation = -angle;
    this.scale.set(along, across);
  }

  squash(wide: number, tall: number): void {
    this.pull(0, wide, tall);
  }
}
