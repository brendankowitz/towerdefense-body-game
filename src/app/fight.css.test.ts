import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BODY_INTERIOR } from '@theme/tokens';

const read = (file: string): string => readFileSync(resolve(process.cwd(), 'src/app', file), 'utf8');

describe('the frame round the board', () => {
  it('is the colour the board itself is painted, so the edge of the canvas cannot be seen', () => {
    const css = read('fight.css');
    expect(css).toContain(`--tissue-deep: ${BODY_INTERIOR.tissueDeep};`);
    expect(css).toContain(`--bone: ${BODY_INTERIOR.bone};`);
  });

  it('is the colour the body map is painted on too, so both are inside the same body', () => {
    const css = read('screens.css');
    expect(css).toContain(`--tissue-deep: ${BODY_INTERIOR.tissueDeep};`);
    expect(css).toContain(`--bone: ${BODY_INTERIOR.bone};`);
  });
});
