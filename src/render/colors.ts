import { palette, type PaletteToken } from '@theme/tokens';

/** The one place a role token becomes a number Pixi will accept. */
export function tokenHex(token: PaletteToken): number {
  return palette[token].hex;
}
