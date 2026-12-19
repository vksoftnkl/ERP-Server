import {
  billLineGodownRefusals,
  godownNotInBranchRefusals,
  type BillGodownFact,
  type BillGodownReader,
} from './bill-line-godown.rule';

/**
 * Sales Bill rework R2, C8 (b) (addendum §5.2 S5): a line whose godown is of
 * another branch is refused, one entry per line; same branch, no godown and an
 * unknown godown pass. bil00054 on dev: Coimbatore with Chennai's godown.
 */
const CBE = 'b-cbe';
const CHN = 'b-chn';
const MAIN: BillGodownFact = { gdlId: 'g-main', gdlName: 'Main', gdlBranchId: CBE };
const CHENNAI: BillGodownFact = { gdlId: 'g-chn', gdlName: 'Chennai Godown', gdlBranchId: CHN };
const godowns = new Map([MAIN, CHENNAI].map((g) => [g.gdlId, g]));

describe('godownNotInBranchRefusals', () => {
  it('passes lines on the bill branch, with no godown, or with an unknown godown', () => {
    expect(
      godownNotInBranchRefusals(
        CBE,
        'Coimbatore',
        [
          { lineNo: 1, godownId: 'g-main' },
          { lineNo: 2, godownId: null },
          { lineNo: 3, godownId: undefined },
          { lineNo: 4, godownId: 'g-gone' },
        ],
        godowns,
      ),
    ).toEqual([]);
  });

  it('refuses a line on another branch: code, field, line, params, message', () => {
    expect(
      godownNotInBranchRefusals(
        CBE,
        'Coimbatore',
        [
          { lineNo: 1, godownId: 'g-main' },
          { lineNo: 2, godownId: 'g-chn' },
        ],
        godowns,
      ),
    ).toEqual([
      {
        code: 'SALE_BILL_GODOWN_NOT_IN_BRANCH',
        field: 'sbiGodownId',
        line: 2,
        params: { godown: 'Chennai Godown', branch: 'Coimbatore' },
        message: 'Line 2: Chennai Godown is not a godown of Coimbatore.',
      },
    ]);
  });

  it('one entry per line: a line split over lots is refused once', () => {
    const r = godownNotInBranchRefusals(
      CBE,
      'Coimbatore',
      [
        { lineNo: 3, godownId: 'g-chn' },
        { lineNo: 3, godownId: 'g-chn' },
        { lineNo: 5, godownId: 'g-chn' },
      ],
      godowns,
    );
    expect(r.map((x) => x.line)).toEqual([3, 5]);
  });
});

describe('billLineGodownRefusals (reads)', () => {
  const reader = (rows: BillGodownFact[], brName = 'Coimbatore') => {
    const client = {
      godownLocation: { findMany: jest.fn(async () => rows) },
      branchMaster: { findFirst: jest.fn(async () => ({ brName })) },
    };
    return client as unknown as BillGodownReader & typeof client;
  };

  it('reads nothing for lines with no godown', async () => {
    const c = reader([]);
    await expect(billLineGodownRefusals(c, CBE, [{ lineNo: 1, godownId: null }])).resolves.toEqual(
      [],
    );
    expect(c.godownLocation.findMany).not.toHaveBeenCalled();
  });

  it('a stored draft whose godowns are all this branch: no branch read, no refusal', async () => {
    const c = reader([MAIN]);
    await expect(
      billLineGodownRefusals(c, CBE, [
        { lineNo: 1, godownId: 'g-main' },
        { lineNo: 2, godownId: 'g-main' },
      ]),
    ).resolves.toEqual([]);
    expect(c.godownLocation.findMany).toHaveBeenCalledWith({
      where: { gdlId: { in: ['g-main'] } },
      select: { gdlId: true, gdlName: true, gdlBranchId: true },
    });
    expect(c.branchMaster.findFirst).not.toHaveBeenCalled();
  });

  it('names the bill branch in the refusal', async () => {
    const c = reader([MAIN, CHENNAI]);
    const r = await billLineGodownRefusals(c, CBE, [
      { lineNo: 1, godownId: 'g-main' },
      { lineNo: 2, godownId: 'g-chn' },
    ]);
    expect(r).toEqual([
      expect.objectContaining({
        code: 'SALE_BILL_GODOWN_NOT_IN_BRANCH',
        line: 2,
        params: { godown: 'Chennai Godown', branch: 'Coimbatore' },
      }),
    ]);
    expect(c.branchMaster.findFirst).toHaveBeenCalledWith({
      where: { brId: CBE },
      select: { brName: true },
    });
  });
});
