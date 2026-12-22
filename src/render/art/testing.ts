import { Sprite, Texture, type Container } from 'pixi.js';
import type { Art } from './ArtSheet';
import type { StencilName } from './stencils';

/**
 * Art with nothing painted on it, for asserting which shapes a layer reached for without a GPU to
 * paint them. Each texture is labelled with the name it was asked for by.
 */
export function blankArt(): Art {
  const textures = new Map<StencilName, Texture>();
  return {
    texture(name) {
      let texture = textures.get(name);
      if (texture === undefined) {
        texture = new Texture({ source: Texture.WHITE.source, label: name });
        textures.set(name, texture);
      }
      return texture;
    },
  };
}

/** Every sprite on show under this container, in the order it is drawn, whatever holds it. */
export function shown(container: Container): Sprite[] {
  const found: Sprite[] = [];
  const walk = (node: Container): void => {
    if (!node.visible) return;
    if (node instanceof Sprite) found.push(node);
    for (const child of node.children) walk(child);
  };
  walk(container);
  return found;
}

/** The names of the stencils on show, in the order they are drawn. */
export function shownNames(container: Container): (string | undefined)[] {
  return shown(container).map((sprite) => sprite.texture.label);
}
