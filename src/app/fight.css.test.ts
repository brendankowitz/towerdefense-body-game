import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BODY_INTERIOR } from '@theme/tokens';

const css = readFileSync(resolve(process.cwd(), 'src/app/fight.css'), 'utf8');

describe('the frame round the board', () => {
  it('is the colour the board itself is painted, so the edge of the canvas cannot be seen', () => {
    expect(css).toContain(`--tissue-deep: ${BODY_INTERIOR.tissueDeep};`);
    expect(css).toContain(`--bone: ${BODY_INTERIOR.bone};`);
  });
});
