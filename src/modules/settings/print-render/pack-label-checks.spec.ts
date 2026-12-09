import { PrismaService } from 'src/database/prisma/prisma.service';
import { errorWordingVersion, setErrorWording } from 'src/common/error-wording/error-wording';
import { FontRegistry } from './engine/fonts/font.registry';
import { TextMeasurer } from './engine/layout/text-measure';
import {
  PackLabelChecks,
  areaBand,
  figureText,
  labelBindings,
  missingPackFields,
  wordedWarning,
} from './pack-label-checks';
import { TemplateDefinition } from './definition/template-definition.schema';

/**
 * Kit phase 1 B2 (plan §14.2 item 3): a PACK_LABEL design's legal checks as
 * render warnings — the must-have fields and the net qty's figure height.
 */

const BANDS = ['UPTO_100', 'UPTO_500', 'UPTO_2500', 'ABOVE_2500'];
const MIN: Record<string, number> = { UPTO_100: 1, UPTO_500: 2, UPTO_2500: 4, ABOVE_2500: 6 };

const field = (id: string, value: string, size?: number) => ({
  id,
  kind: 'FIELD',
  value,
  ...(size ? { font: { family: 'NotoSans', size, bold: true } } : {}),
});

const definitionOf = (elements: Array<Record<string, unknown>>) =>
  ({ bands: [{ elements }] }) as unknown as Pick<TemplateDefinition, 'bands'>;

const FULL = [
  field('n', 'Net qty: {{ label.net_qty }}', 10),
  field('m', "MRP ₹{{ label.mrp|fmt('0.00') }}", 12),
  field('u', 'Use by: {{ label.use_by_text }}'),
  field('b', 'Batch: {{ label.batch }}'),
  field('p', 'Packed by {{ label.packer_name }}, {{ label.packer_address }}'),
  field('f', 'Lic. No. {{ label.fssai_no }}'),
];

describe('pure rules', () => {
  it('labelBindings reads the label dataset (its own name too) from {{ }} values only', () => {
    const bindings = labelBindings(
      definitionOf([
        field('a', '{{ label.item_name|upper }}'),
        field('b', '{{ pack.batch }} {{ other.mrp }}'),
        { id: 'c', kind: 'TEXT', value: 'label.mrp (typed text, no binding)' },
        { id: 'd', kind: 'RECT' },
      ]),
      ['pack', 'label'],
    );
    expect(bindings.map((binding) => [...binding.fields])).toEqual([['item_name'], ['batch']]);
  });

  it('NIT 10: only TEXT / FIELD print a field; a BARCODE / QRCODE bound to it does not', () => {
    const bindings = labelBindings(
      definitionOf([
        { id: 'bc', kind: 'BARCODE', value: '{{ label.batch }}' },
        { id: 'qr', kind: 'QRCODE', value: '{{ label.fssai_no }} {{ label.batch }}' },
        { id: 'img', kind: 'IMAGE', source: '{{ label.mrp }}', value: '{{ label.mrp }}' },
        { id: 'no-kind', value: '{{ label.use_by }}' },
        { id: 't', kind: 'TEXT', value: 'Net {{ label.net_qty }}' },
      ]),
      ['label'],
    );
    expect(bindings.map((binding) => [...binding.fields])).toEqual([['net_qty']]);
    const bound = new Set(bindings.flatMap((binding) => [...binding.fields]));
    expect(missingPackFields(bound)).toEqual([
      'mrp',
      'use_by',
      'batch',
      'packer_name',
      'packer_address',
      'fssai_no',
    ]);
  });

  it('missingPackFields: in order; use_by_text stands for use_by', () => {
    expect(missingPackFields(new Set(['mrp', 'batch']))).toEqual([
      'net_qty',
      'use_by',
      'packer_name',
      'packer_address',
      'fssai_no',
    ]);
    expect(
      missingPackFields(
        new Set([
          'net_qty',
          'mrp',
          'use_by_text',
          'batch',
          'packer_name',
          'packer_address',
          'fssai_no',
        ]),
      ),
    ).toEqual([]);
  });

  it('areaBand: smallest UPTO that holds the area, else the largest ABOVE below it', () => {
    expect(areaBand(12.5, BANDS)).toBe('UPTO_100');
    expect(areaBand(100, BANDS)).toBe('UPTO_100');
    expect(areaBand(100.5, BANDS)).toBe('UPTO_500');
    expect(areaBand(2500, BANDS)).toBe('UPTO_2500');
    expect(areaBand(3000, BANDS)).toBe('ABOVE_2500');
    expect(areaBand(50, [])).toBeNull();
  });

  it('wordedWarning: the catalogue’s line + todo, params filled (catalogue 2026-12-09.1)', () => {
    const before = errorWordingVersion();
    setErrorWording(
      [
        {
          code: 'STICKER_NETQTY_TOO_SMALL',
          variant: '',
          lang: 'en',
          title: 'Net qty too small',
          line: 'Net qty prints {height} mm high; a {area} cm² label needs at least {min} mm.',
          todo: 'Make the Net qty text taller in the Print Designer.',
        },
      ],
      'spec',
    );
    try {
      expect(
        wordedWarning(
          'STICKER_NETQTY_TOO_SMALL',
          { height: '0.5', area: '60', min: '1' },
          'fallback',
        ),
      ).toEqual({
        kind: 'STICKER_NETQTY_TOO_SMALL',
        message:
          'Net qty prints 0.5 mm high; a 60 cm² label needs at least 1 mm. ' +
          'Make the Net qty text taller in the Print Designer.',
      });
    } finally {
      setErrorWording([], before);
    }
  });

  it('figureText: 1 dp, no ".0"', () => {
    expect(figureText(1.7856)).toBe('1.8');
    expect(figureText(2)).toBe('2');
    expect(figureText(37.5)).toBe('37.5');
  });
});

describe('PackLabelChecks.check', () => {
  const fonts = new FontRegistry();
  fonts.load();
  const measurer = new TextMeasurer(fonts);

  function checks(purposeCode: string | null) {
    const prisma = {
      printPurpose: {
        findFirst: jest.fn(() => Promise.resolve(purposeCode ? { ppoCode: purposeCode } : null)),
      },
      $queryRaw: jest.fn((strings: TemplateStringsArray, ...values: unknown[]) => {
        const sql = strings.join('?');
        if (sql.includes('SELECT DISTINCT s.stl_applies_to')) {
          return Promise.resolve(BANDS.map((band) => ({ band })));
        }
        // resolveStatutoryLimit: the band is its 3rd bound value (code, company, applies_to, …)
        const band = values.find((value) => typeof value === 'string' && value in MIN) as string;
        return Promise.resolve([
          {
            stl_id: 'x',
            stl_code: 'LM_NETQTY_MIN_HEIGHT',
            stl_section: null,
            stl_label: 'LM',
            stl_value_type: 'MM',
            stl_value: MIN[band],
            stl_value_text: null,
            stl_enforce: 'WARN',
            stl_effective_from: new Date('2011-04-01'),
            stl_effective_to: null,
            stl_source_ref: null,
            stl_applies_to: band,
            is_company_override: false,
          },
        ]);
      }),
    } as unknown as PrismaService;
    return new PackLabelChecks(prisma, measurer);
  }

  const args = (elements: Array<Record<string, unknown>>, w = 75, h = 50) => ({
    purposeId: 'purpose',
    companyId: 'c0000000-0000-7000-8000-000000000001',
    definition: definitionOf(elements),
    datasetNames: ['label'],
    labelWidthMm: w,
    labelHeightMm: h,
  });

  it('another purpose → no checks', async () => {
    expect(await checks('ITEM_LABEL').check(args([]))).toEqual([]);
    expect(await checks(null).check(args([]))).toEqual([]);
  });

  it('the SAMPLE-PACK-75X50 layout passes (all fields; 10 pt net qty on 37.5 cm² ≥ 1 mm)', async () => {
    expect(await checks('PACK_LABEL').check(args(FULL))).toEqual([]);
  });

  it('NIT 10: batch and FSSAI no only in a barcode / QR → still missing', async () => {
    const coded = [
      ...FULL.filter((element) => element.id !== 'b' && element.id !== 'f'),
      { id: 'bc', kind: 'BARCODE', value: '{{ label.batch }}' },
      { id: 'qr', kind: 'QRCODE', value: '{{ label.fssai_no }}' },
    ];
    expect(await checks('PACK_LABEL').check(args(coded))).toEqual([
      {
        kind: 'STICKER_PACK_FIELD_MISSING',
        message: expect.stringContaining('Batch, FSSAI no'),
      },
    ]);
  });

  it('missing fields → STICKER_PACK_FIELD_MISSING naming them by the Data panel’s labels', async () => {
    const warnings = await checks('PACK_LABEL').check(args(FULL.slice(0, 2)));
    expect(warnings).toEqual([
      {
        kind: 'STICKER_PACK_FIELD_MISSING',
        message: expect.stringContaining('Use by, Batch, Packer name, Packer address, FSSAI no'),
      },
    ]);
  });

  it('net qty too small for the area → STICKER_NETQTY_TOO_SMALL with height, area, min', async () => {
    // 100 × 60 mm = 60 cm² → UPTO_100, 1 mm; 2 pt NotoSans figures are 0.5 mm
    const small = [field('n', 'Net qty: {{ label.net_qty }}', 2), ...FULL.slice(1)];
    const warnings = await checks('PACK_LABEL').check(args(small, 100, 60));
    expect(warnings).toEqual([
      {
        kind: 'STICKER_NETQTY_TOO_SMALL',
        message: expect.stringMatching(/0\.5 mm high; a 60 cm² label needs at least 1 mm/),
      },
    ]);
    // a 10 pt net qty (2.5 mm) on a 200 × 150 mm label (300 cm², UPTO_500 → 2 mm) passes; at 6 pt it does not
    expect(await checks('PACK_LABEL').check(args(FULL, 200, 150))).toEqual([]);
    const six = [field('n', '{{ label.net_qty }}', 6), ...FULL.slice(1)];
    expect((await checks('PACK_LABEL').check(args(six, 200, 150)))[0]).toMatchObject({
      kind: 'STICKER_NETQTY_TOO_SMALL',
      message: expect.stringContaining('1.5 mm high; a 300 cm² label needs at least 2 mm'),
    });
  });

  it('the tallest binding counts; the default size is 9 pt', async () => {
    const two = [
      field('a', '{{ label.net_qty }}', 2),
      field('b', '{{ label.net_qty }}', 12),
      ...FULL.slice(1),
    ];
    expect(await checks('PACK_LABEL').check(args(two, 100, 60))).toEqual([]);
    const plain = [field('a', '{{ label.net_qty }}'), ...FULL.slice(1)];
    // 9 pt → 2.27 mm: passes 2 mm (300 cm², UPTO_500), fails 4 mm (2,000 cm², UPTO_2500)
    expect(await checks('PACK_LABEL').check(args(plain, 200, 150))).toEqual([]);
    expect((await checks('PACK_LABEL').check(args(plain, 500, 400)))[0]?.kind).toBe(
      'STICKER_NETQTY_TOO_SMALL',
    );
  });
});
