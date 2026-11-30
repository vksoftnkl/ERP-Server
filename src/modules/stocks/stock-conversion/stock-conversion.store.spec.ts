import { Prisma } from '@prisma/client';
import { StockConversionStore } from './stock-conversion.store';

describe('StockConversionStore.totals', () => {
  it('keeps a packing of -0.01 signed on the header (V1), the other totals are never negative', () => {
    const D = (v: string | number) => new Prisma.Decimal(v);
    const store = new StockConversionStore({} as never);
    const work = {
      doc: { mode: 'MAKE' },
      lines: [{}],
      madeQty: D(30000),
      outValue: D('100.00'),
      backValue: D(0),
      packingValue: D('-0.01'),
      scrapValue: D('-1'),
      writtenOff: D(0),
      madeValue: D('99.99'),
    };
    const t = store.totals(work as never);
    expect(t.scvPackingValue.toFixed(2)).toBe('-0.01');
    expect(t.scvScrapValue.toFixed(2)).toBe('0.00');
    expect(t.scvInputValue.toFixed(2)).toBe('100.00');
    expect(t.scvLineCount).toBe(1);
  });
});
