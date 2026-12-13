import { seedAllowedOnThisServer } from './seed-runner';

/** Bug capture review N8 (owner 13-12): Bug_Checks.sql runs only where SERVER_ROLE=SITE is written. */
describe('seed manifest serverRole', () => {
  it('a seed with no serverRole runs everywhere', () => {
    expect(seedAllowedOnThisServer({}, {})).toBe(true);
    expect(seedAllowedOnThisServer({}, { SERVER_ROLE: 'LIVE' })).toBe(true);
  });

  it('a SITE seed runs only where SERVER_ROLE=SITE is written (any case, trimmed)', () => {
    expect(seedAllowedOnThisServer({ serverRole: 'SITE' }, { SERVER_ROLE: 'SITE' })).toBe(true);
    expect(seedAllowedOnThisServer({ serverRole: 'SITE' }, { SERVER_ROLE: ' site ' })).toBe(true);
    expect(seedAllowedOnThisServer({ serverRole: 'SITE' }, { SERVER_ROLE: 'LIVE' })).toBe(false);
    expect(seedAllowedOnThisServer({ serverRole: 'SITE' }, { SERVER_ROLE: '' })).toBe(false);
    expect(seedAllowedOnThisServer({ serverRole: 'SITE' }, {})).toBe(false);
  });

  it('the manifest ties Bug_Checks.sql to SITE', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const manifest = require('../../../prisma/seed/seed.manifest.json') as { seeds: { file: string; serverRole?: string }[] };
    expect(manifest.seeds.find((entry) => entry.file === 'Bug_Checks.sql')).toMatchObject({ serverRole: 'SITE' });
  });
});
