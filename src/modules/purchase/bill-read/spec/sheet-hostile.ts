import { monitorEventLoopDelay } from 'node:perf_hooks';
import { readBillSheet } from '../bill-read.sheet';
import { readSheetFile } from '../bill-read.sheet-file';
import { zip } from './sheet-maker';

/**
 * Small .xlsx files whose XML asks for a lot (a column up to 2,000,000,000, a name over every cell …), read one after the
 * other in ONE process with a small heap: bill-read.sheet-hostile.spec.ts starts it. A line per file: name, answer, ms, longest
 * time the server was held. When a file ends the process, its line and all later ones are missing.
 */
const cell = '<sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData>';
const sheet = (body: string): string => `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${body}</worksheet>`;
const workbook = (more = '', sheets = '<sheet name="S" sheetId="1" r:id="r1"/>') => `<workbook><sheets>${sheets}</sheets>${more}</workbook>`;
const rel = (id: string, target: string, type = 'worksheet') => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
const book = (parts: Record<string, string>): Record<string, string> => ({
  '[Content_Types].xml': '<Types/>', 'xl/workbook.xml': workbook(), 'xl/_rels/workbook.xml.rels': `<Relationships>${rel('r1', 'worksheets/sheet1.xml')}${rel('r8', 'styles.xml', 'styles')}${rel('r9', 'sharedStrings.xml', 'sharedStrings')}</Relationships>`,
  'xl/worksheets/sheet1.xml': sheet(cell), ...parts });
const S1 = 'xl/worksheets/sheet1.xml';
const name = (ref: string, which = 'x') => book({ 'xl/workbook.xml': workbook(`<definedNames><definedName name="${which}" localSheetId="0">${ref}</definedName></definedNames>`) });
const after = (tail: string) => book({ [S1]: sheet(cell + tail) });
const data = (rows: string) => book({ [S1]: sheet(`<sheetData>${rows}</sheetData>`) });

const tail = (t: string) => book({ [S1]: `<worksheet><sheetData/>${t}` });
/** Many sheets in the list, all of them the same part. */
const onePart = (n: number, t: string, state = '') => ({ ...tail(t), 'xl/workbook.xml': workbook('', `<sheet name="S"${state} r:id="r1"/>`.repeat(n)) });

export const HOSTILE: Record<string, () => Record<string, string>> = {
  'a column of 2,000,000,000': () => book({ [S1]: sheet('<cols><col min="1" max="2000000000" width="5" hidden="1"/></cols>' + cell) }),
  '2,000 times all columns': () => book({ [S1]: sheet(`<cols>${'<col min="1" max="16384" width="5"/>'.repeat(2000)}</cols>${cell}`) }),
  'a column from -2,000,000,000': () => book({ [S1]: sheet('<cols><col min="-2000000000" max="5" hidden="1"/></cols>' + cell) }),
  'a name over every cell': () => name('S!$A$1:$XFD$1048576'),
  'print titles': () => name('S!$A:$XFD,S!$1:$1048576', '_xlnm.Print_Titles'),
  'a print area': () => name('S!$A$1:$XFD$1048576', '_xlnm.Print_Area'),
  'merged over every cell': () => after('<mergeCells><mergeCell ref="A1:XFD1048576"/></mergeCells>'),
  '550,000 merged ranges': () => after(`<mergeCells>${'<mergeCell ref="A1:XFD1048576"/>'.repeat(550_000)}</mergeCells>`),
  'a list on every cell': () => after('<dataValidations count="1"><dataValidation type="list" sqref="A1:XFD1048576 A1:XFD1048576"><formula1>"a"</formula1></dataValidation></dataValidations>'),
  'a colour rule on every cell': () => after('<conditionalFormatting sqref="A1:XFD1048576"><cfRule type="cellIs" priority="1"><formula>1</formula></cfRule></conditionalFormatting>'),
  '150,000 colour rules': () => after('<conditionalFormatting sqref="A1:XFD1048576"><cfRule type="cellIs" priority="1"/></conditionalFormatting>'.repeat(150_000)),
  'a filter, links and breaks on every cell': () => after('<autoFilter ref="A1:XFD1048576"/><hyperlinks><hyperlink ref="A1:XFD1048576" r:id="r5"/></hyperlinks><rowBreaks count="2000000000" manualBreakCount="2000000000"><brk id="2000000000" max="2000000000"/></rowBreaks>'),
  'a table over every cell': () => ({ ...after('<tableParts count="1"><tablePart r:id="t1"/></tableParts>'), 'xl/worksheets/_rels/sheet1.xml.rels': `<Relationships>${rel('t1', '../tables/table1.xml', 'table')}</Relationships>`, 'xl/tables/table1.xml': '<table id="1" name="T" displayName="T" ref="A1:XFD1048576"><autoFilter ref="A1:XFD1048576"/><tableColumns count="1"><tableColumn id="1" name="a"/></tableColumns></table>' }),
  'row 4,000,000,000': () => data('<row r="4000000000"><c r="A4000000000"><v>1</v></c></row>'),
  'a row that is no number': () => data('<row r="1e9" spans="1:2000000000"><c><v>1</v></c></row>'),
  'the last cell of a sheet': () => data('<row r="1"><c r="XFD1"><v>1</v></c></row><row r="1048576"><c r="XFD1048576"><v>1</v></c></row>'),
  'a cell address out of this world': () => data('<row r="1"><c r="ZZZZZZZZ99999999999999"><v>1</v></c></row>'),
  'indexes out of this world': () => data('<row r="1" s="2000000000"><c r="A1" s="2000000000"><v>1</v></c><c r="B1" t="s"><v>2000000000</v></c><c r="C1"><f t="shared" si="2000000000"/><v>1</v></c></row>'),
  'a shared formula over every cell': () => data(`<row r="1"><c r="A1"><f t="shared" ref="A1:XFD1048576" si="0">${'A1+'.repeat(100_000)}1</f><v>1</v></c>${Array.from({ length: 59 }, () => '<c><f t="shared" si="0"/><v>1</v></c>').join('')}</row>` + `<row>${'<c><f t="shared" si="0"/><v>1</v></c>'.repeat(60)}</row>`.repeat(4000)),
  'an array formula over every cell': () => data('<row r="1"><c r="A1"><f t="array" ref="A1:XFD1048576">1</f><v>1</v></c></row>'),
  '290,000 cells of one long text': () => ({ ...data(`<row>${'<c t="s"><v>0</v></c>'.repeat(58)}</row>`.repeat(5000)), 'xl/sharedStrings.xml': `<sst count="2000000000" uniqueCount="2000000000"><si><t>${'long '.repeat(400_000)}</t></si></sst>` }),
  '1,200,000 pieces in one text': () => ({ ...data('<row><c t="s"><v>0</v></c></row>'), 'xl/sharedStrings.xml': `<sst><si>${'<r><t>a</t></r>'.repeat(1_200_000)}</si></sst>` }),
  '400,000 pieces in one cell': () => data(`<row><c t="inlineStr"><is>${'<r><t>ab</t></r>'.repeat(400_000)}</is></c></row>`),
  '1,900,000 styles': () => book({ 'xl/styles.xml': `<styleSheet><numFmts count="2000000000"><numFmt numFmtId="2000000000" formatCode="0"/></numFmts><cellXfs count="2000000000">${'<xf/>'.repeat(1_900_000)}</cellXfs></styleSheet>` }),
  '1,000,000 links to parts': () => book({ 'xl/_rels/workbook.xml.rels': `<Relationships>${rel('r1', 'worksheets/sheet1.xml')}${'<Relationship '.repeat(1_000_000)}` }),
  '400 sheets': () => { const all = Array.from({ length: 400 }, (_, i) => i + 1); return { ...book({ 'xl/workbook.xml': workbook('', all.map((i) => `<sheet name="S${i}" sheetId="${i}" r:id="r${i}"/>`).join('')), 'xl/_rels/workbook.xml.rels': `<Relationships>${all.map((i) => rel(`r${i}`, `worksheets/sheet${i}.xml`)).join('')}</Relationships>` }), ...Object.fromEntries(all.map((i) => [`xl/worksheets/sheet${i}.xml`, sheet(cell)])) }; },
  'tags never closed': () => data('<c t="str">'.repeat(290_000)),
  '5,000,000 unknown tags in a row': () => data(`<row r="1">${'<x/>'.repeat(5_000_000)}</row>`),
  '2,800,000 comments': () => data('<!---->'.repeat(2_800_000)),
  'a tag of 19,000,000 letters': () => data(`<row r="1"><c ${'a="b" '.repeat(3_100_000)}><v>1</v></c></row>`),
  '19,000,000 spaces in a value': () => data(`<row r="1"><c r="A1" t="str"><f>A1</f><v>${' '.repeat(19_000_000)}</v></c></row>`),
  'a prefix on 3,300,000 tags': () => book({ [S1]: `<x:worksheet>${'<x:a/>'.repeat(3_300_000)}</x:worksheet>` }),
  '499 sheets on one part, half tags behind the cells': () => onePart(499, ('<' + 'a'.repeat(40)).repeat(460_000)),
  '499 sheets on one part, spaces behind the cells': () => onePart(499, ' '.repeat(19_000_000)),
  '499 sheets on one part, < behind the cells': () => onePart(499, '<'.repeat(19_000_000)),
  '20 sheets on one part': () => onePart(20, '<'.repeat(19_000_000)),
  '20 hidden sheets on one part': () => onePart(20, '<'.repeat(19_000_000), ' state="hidden"'),
  'one tail of half tags': () => tail(('<' + 'a'.repeat(40)).repeat(460_000)),
  'one tail of spaces': () => tail(' '.repeat(19_000_000)),
  'one tail of <': () => tail('<'.repeat(19_000_000)),
  'one tail of almost merged cells': () => tail(':mergeCells>'.repeat(1_500_000)),
  'one tail of long prefixes': () => tail(`<${'a'.repeat(60)}:mergeCells `.repeat(260_000)),
  'a tail of 40,000,000 letters': () => tail('<'.repeat(40_000_000)),
  '1,500,000 empty CDATA in a value': () => data(`<row r="1"><c r="A1" t="str"><v>${'<![CDATA[]]>'.repeat(1_500_000)}</v></c></row>`),
  '2,500,000 comments in a value': () => data(`<row r="1"><c r="A1" t="str"><v>${'<!---->'.repeat(2_500_000)}</v></c></row>`),
  '9,000 cells of &amp;': () => data(`<row r="1">${`<c t="inlineStr"><is><t>${'&amp;'.repeat(400)}</t></is></c>`.repeat(9000)}</row>`),
  '9,000 rows with 2,000 spaces in the tag': () => data(`<row${' '.repeat(2000)}r="1"/>`.repeat(9000)),
  '6,000,000 tags without an end': () => data('<a '.repeat(6_000_000)),
  'another file of the same kind after all of them': () => book({}),
};

async function run(): Promise<void> {
  for (const [what, make] of Object.entries(HOSTILE)) {
    const buffer = zip(make());
    await new Promise((r) => setTimeout(r, 30));
    const held = monitorEventLoopDelay({ resolution: 5 });
    held.enable();
    const from = performance.now();
    let answer: string;
    try { const p = readBillSheet(await readSheetFile(buffer)); answer = JSON.stringify(p).length < 6_000_000 ? 'ok' : 'answer too large'; } catch (e) { answer = (e as { getResponse?: () => { errors: { code: string }[] } }).getResponse?.().errors[0].code ?? String(e); }
    const ms = performance.now() - from;
    await new Promise((r) => setTimeout(r, 15));
    held.disable();
    console.log(['HOSTILE', what, answer, Math.round(ms), Math.round(held.max / 1e6), Math.round(buffer.length / 1024)].join('|'));
  }
}
if (require.main === module) void run();
