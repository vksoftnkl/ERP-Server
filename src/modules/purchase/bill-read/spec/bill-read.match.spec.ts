import { nameSimilarity, normaliseBillItemName, rankSimilar, sameUnit } from '../bill-read.match';

// OCR Read bill — plan 5.4 step 4: similar name among the supplier's items, in code (no pg_trgm)
describe('normaliseBillItemName (the key of a learned name)', () => {
  it('one form for the ways a bill prints the same name', () => {
    expect(normaliseBillItemName('Daily Choice Aloe Moisturizer 100g')).toBe('DAILY CHOICE ALOE MOISTURIZER 100 G');
    expect(normaliseBillItemName('daily  choice aloe moisturizer 100 GM.')).toBe('DAILY CHOICE ALOE MOISTURIZER 100 G');
    expect(normaliseBillItemName('TASTY TIME W/WHEAT NOODLES 180 G')).toBe('TASTY TIME W WHEAT NOODLES 180 G');
    expect(normaliseBillItemName('Oil 1.5 Ltr')).toBe('OIL 1.5 L');
  });
});

describe('nameSimilarity', () => {
  it('the same name is 1, abbreviations stay close, another pack size drops', () => {
    expect(nameSimilarity('Fresh Sip Classic Energy Drink 500 ml', 'FRESH SIP CLASSIC ENERGY DRINK 500 ML')).toBe(1);
    const abbr = nameSimilarity('FRESH SIP CLSC ENERGY DRINK 500 ML', 'Fresh Sip Classic Energy Drink 500 ml');
    const size = nameSimilarity('Fresh Sip Classic Energy Drink 250 ml', 'Fresh Sip Classic Energy Drink 500 ml');
    expect(abbr).toBeGreaterThan(0.8);
    expect(size).toBeLessThan(abbr - 0.2);
    expect(nameSimilarity('Bright Smile Mint Toothbrush 150 g', 'Daily Choice Organic Sona Masoori Rice 5 kg')).toBeLessThan(0.2);
  });
});

describe('rankSimilar', () => {
  const items = [
    { itemId: 'a', itemName: 'Fresh Sip Classic Energy Drink 500 ml', hsn: '220210', gstPct: 18, mrp: 60 },
    { itemId: 'b', itemName: 'Fresh Sip Classic Energy Drink 250 ml', hsn: '220210', gstPct: 18, mrp: 35 },
    { itemId: 'c', itemName: 'Daily Choice Paneer 200 g', hsn: '040120', gstPct: 5, mrp: 90 },
  ];
  it('picks the alike one that is clearly ahead', () => {
    const r = rankSimilar({ name: 'FRESH SIP CLSC ENERGY DRINK 500 ML', hsn: '220210', gstPct: 18, mrp: null }, items);
    expect(r.pick?.itemId).toBe('a');
    expect(r.candidates.map((c) => c.itemId).slice(0, 2)).toEqual(['a', 'b']);
  });
  it('picks none when two are equally alike (the pack size was not printed)', () => {
    const r = rankSimilar({ name: 'Fresh Sip Classic Energy Drink', hsn: null, gstPct: null, mrp: null }, items);
    expect(r.pick).toBeNull();
    expect(r.candidates.length).toBeGreaterThanOrEqual(2);
  });
  it('MRP settles between two packs', () => expect(rankSimilar({ name: 'Fresh Sip Classic Energy Drink', hsn: null, gstPct: null, mrp: 35 }, items).pick?.itemId).toBe('b'));
  it('picks none for a name nothing resembles, and lists nothing far off', () => expect(rankSimilar({ name: 'Garden Hose 20 m', hsn: null, gstPct: null, mrp: null }, items)).toEqual({ pick: null, candidates: [] }));
});

describe('sameUnit', () => {
  it('the same word only: NOS is not PCS', () => {
    expect(sameUnit('PCS', ['PCS', 'pcs', 'PCS', 'PCS'])).toBe(true);
    expect(sameUnit('pkt', ['Packet', 'Pkt', 'PAC', 'PAC'])).toBe(true);
    expect(sameUnit('NOS', ['PCS', 'pcs', 'PCS', 'PCS'])).toBe(false);
    expect(sameUnit('', ['PCS'])).toBe(false);
  });
});
