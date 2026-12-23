import { describe, expect, it } from 'vitest';
import { parseProfile } from './parseProfile';
import savedOnMain from './__fixtures__/save-before-patients.json';
import { MUTATIONS, MUTATION_ORDER } from '@game/content/mutations';
import { IMMUNITY_MAX } from '@game/content/rules';
import { CASE_REGIONS } from '@game/content/body';
import { createFront, endDay, holdRegion, isFinalStand } from '@game/front';
import { createProfile, frontRules, germToughness, KEPT_SLOTS } from '@game/progression';
import { STORAGE_VERSION } from './ProgressRepository';

const valid = {
  cleared: ['forearm'],
  immunity: { staph: 1, film: 0, virus: 2 },
  bank: 700,
  kills: 42,
  front: createFront(1),
  patient: 'toddler',
  kept: ['longArms'],
  vaccines: [],
  carried: [],
};

describe('parseProfile', () => {
  it('accepts a well-formed profile', () => {
    expect(parseProfile(valid)).toEqual(valid);
  });

  it('rejects a non-object', () => {
    for (const raw of [null, undefined, 3, 'x', []]) expect(parseProfile(raw)).toBeNull();
  });

  it('rejects a missing field', () => {
    const rest: Record<string, unknown> = { ...valid };
    delete rest['bank'];
    expect(parseProfile(rest)).toBeNull();
  });

  it('rejects a field of the wrong type', () => {
    expect(parseProfile({ ...valid, bank: '700' })).toBeNull();
    expect(parseProfile({ ...valid, cleared: 'forearm' })).toBeNull();
  });

  it('rejects a cleared entry that is not a known case', () => {
    expect(parseProfile({ ...valid, cleared: ['elbow'] })).toBeNull();
  });

  it('rejects an immunity value outside 0 to the content-defined maximum', () => {
    expect(parseProfile({ ...valid, immunity: { staph: IMMUNITY_MAX + 1, film: 0, virus: 0 } })).toBeNull();
    expect(parseProfile({ ...valid, immunity: { staph: -1, film: 0, virus: 0 } })).toBeNull();
  });

  it('accepts an immunity value at the content-defined maximum', () => {
    expect(parseProfile({ ...valid, immunity: { staph: IMMUNITY_MAX, film: 0, virus: 0 } })).not.toBeNull();
  });

  it('rejects a missing strain', () => {
    expect(parseProfile({ ...valid, immunity: { staph: 1, virus: 0 } })).toBeNull();
  });

  it('rejects a non-integer counter', () => {
    expect(parseProfile({ ...valid, kills: 1.5 })).toBeNull();
  });

  it('rejects a negative counter', () => {
    expect(parseProfile({ ...valid, bank: -1 })).toBeNull();
  });

  it('drops unknown extra keys rather than carrying them forward', () => {
    const parsed = parseProfile({ ...valid, sneaky: true });
    if (parsed === null) throw new Error('a profile with an unknown key should still parse');
    expect(Object.keys(parsed)).toEqual(['cleared', 'immunity', 'bank', 'kills', 'front', 'patient', 'kept', 'vaccines', 'carried']);
  });

  /**
   * A version-1 save has a cleared list and no front — this is what it looks like once the
   * version check above it has already been stripped away, the way a hand-edited save would
   * reach `parseProfile` directly.
   */
  it('rejects a save written before the body had a front line', () => {
    const old = { cleared: [], immunity: { staph: 0, film: 0, virus: 0 }, day: 3, bank: 400, kills: 9 };
    expect(parseProfile(old)).toBeNull();
  });

  /**
   * A siege on ground the save does not claim to hold is not a shape the game can ever produce —
   * `holdRegion` and `stepSickness` both keep `siege` and `held` in lockstep. It is what a
   * hand-edited or half-written save looks like, and it is the one cross-field check worth making.
   */
  it('rejects a siege entry on a node the save does not claim to hold', () => {
    const front = { ...valid.front, siege: { forearm: 1 } };
    expect(parseProfile({ ...valid, front })).toBeNull();
  });

  /**
   * A save written before the last stand existed has no `lost` field at all, and that is a true
   * save rather than a corrupt one — the field's absence has to parse as `false`, not as a reject.
   */
  it('accepts a save from before the heart case existed, reading the missing loss as false', () => {
    const front = Object.fromEntries(
      Object.entries(valid.front).filter(([key]) => key !== 'lost'),
    );
    const parsed = parseProfile({ ...valid, front });
    expect(parsed?.front.lost).toBe(false);
  });

  it('rejects a lost flag that is not a boolean', () => {
    const front = { ...valid.front, lost: 'true' };
    expect(parseProfile({ ...valid, front })).toBeNull();
  });

  /**
   * Written by the app itself, by winning the forearm in a browser on the last build that had
   * neither patients nor kept mutations. Everything it recorded has to come back.
   */
  it('reads a real save from before patients as an ordinary body with nothing kept', () => {
    expect(savedOnMain.version).toBe(STORAGE_VERSION);
    expect(savedOnMain.profile.front.held).toContain('forearm');
    expect(parseProfile(savedOnMain.profile)).toEqual({
      ...savedOnMain.profile, patient: 'ordinary', kept: [], vaccines: [], carried: [],
    });
  });

  it('never loses a save over who the patient is or what was kept', () => {
    for (const patient of [undefined, null, 7, 'nobody', 'constructor']) {
      expect(parseProfile({ ...valid, patient })).toEqual({ ...valid, patient: 'ordinary' });
    }
    for (const kept of [undefined, null, 'longArms', {}, ['gone', 3, null, 'toString']]) {
      expect(parseProfile({ ...valid, kept })).toEqual({ ...valid, kept: [] });
    }
  });

  it('counts a vaccine held in a save from before they were kept as earned', () => {
    const { vaccines, ...before } = { ...valid, immunity: { staph: IMMUNITY_MAX, film: 2, virus: IMMUNITY_MAX } };
    expect(vaccines).toEqual([]);
    expect(parseProfile(before)?.vaccines).toEqual(['staph', 'virus']);
  });

  it('never loses a save over its vaccines, and gives the body every one it names', () => {
    for (const vaccines of [undefined, null, 'film', {}, ['gone', 3, null]]) {
      expect(parseProfile({ ...valid, vaccines })).toEqual(valid);
    }
    const parsed = parseProfile({ ...valid, vaccines: ['film', 'film'] });
    expect(parsed?.vaccines).toEqual(['film']);
    expect(parsed?.immunity).toEqual({ ...valid.immunity, film: IMMUNITY_MAX });
  });

  it('never loses a save over what the body started with, and keeps what it can read', () => {
    for (const carried of [undefined, null, 'film', {}, ['gone', 3, null]]) {
      expect(parseProfile({ ...valid, carried })).toEqual(valid);
    }
    expect(parseProfile({ ...valid, carried: ['gone', 'film', 'film'] })?.carried).toEqual(['film']);
    for (const lastStandOwed of [undefined, null, 'yes', 1, false, {}]) {
      expect(parseProfile({ ...valid, front: { ...valid.front, lastStandOwed } })).toEqual(valid);
    }
  });

  it('holds a body from before last stands to the rules it was started under', () => {
    const { carried, ...before } = { ...valid, vaccines: ['staph', 'film', 'virus'] };
    expect(carried).toEqual([]);
    const parsed = parseProfile(before);
    expect(parsed?.carried).toEqual([]);
    expect(parsed?.front).not.toHaveProperty('lastStandOwed');
  });

  it('still owes the last stand after the app is closed in the middle of it', () => {
    const body = createProfile('ordinary', 1, ['staph', 'film', 'virus']);
    const front = CASE_REGIONS.reduce((held, region) => holdRegion(held, region.id), body.front);
    const standing = { ...body, front };
    expect(isFinalStand(front)).toBe(true);

    const reopened = parseProfile(JSON.parse(JSON.stringify(standing)));
    expect(reopened).toEqual(standing);
    if (reopened === null) throw new Error('the save was lost');
    expect(germToughness(reopened)).toBeGreaterThan(0);
    // Walking out of the fight spends the day, and the stand is there the next one.
    expect(isFinalStand(endDay(reopened.front, reopened.immunity, frontRules(reopened)))).toBe(true);
  });

  it('reads back no more than a body could have kept, and nothing twice', () => {
    const keepable = MUTATION_ORDER.filter((id) => MUTATIONS[id].keepable);
    expect(parseProfile({ ...valid, kept: MUTATION_ORDER })?.kept).toEqual(keepable.slice(0, KEPT_SLOTS));
    expect(parseProfile({ ...valid, kept: ['longArms', 'longArms'] })?.kept).toEqual(['longArms']);
  });
});
