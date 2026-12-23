import { describe, expect, it } from 'vitest';
import { CASES, caseHasRule } from './cases';

describe('the germ that stands for a case', () => {
  it('is one the case sends, and nothing on a case that keeps what it sends to itself', () => {
    for (const definition of CASES) {
      if (caseHasRule(definition, 'novel')) {
        expect(definition.poster, definition.id).toBeUndefined();
        continue;
      }
      expect(definition.waves.flat().map(({ kind }) => kind), definition.id).toContain(definition.poster);
    }
  });
});
