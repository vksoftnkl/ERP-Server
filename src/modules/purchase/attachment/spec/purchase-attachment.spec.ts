import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { refusal, zip } from '../../bill-read/spec/sheet-maker';
import { PurchaseAttachmentService, type UploadAttachmentDto } from '../purchase-attachment';

// Attachments of a document — the supplier's Excel file goes only with a purchase bill
const XLSX = readFileSync(join(__dirname, '../../bill-read/spec/fixtures-sheet/sample-supplier-bill.xlsx'));
const dto = (bytes: Buffer, over: Partial<UploadAttachmentDto> = {}): UploadAttachmentDto => ({ companyId: 'c', branchId: 'b', accYear: '2026-2027', docType: 'PURCHASE_BILL', docId: 'd', fileName: 'bill.xlsx', mime: 'application/xlsx', contentBase64: bytes.toString('base64'), ...over });
function build(fail?: Error) {
  const $queryRaw = jest.fn(async (..._a: unknown[]) => { if (fail) throw fail; return [{ tat_id: 't1', tat_page_no: 1 }]; });
  return { $queryRaw, service: new PurchaseAttachmentService({ $queryRaw } as never, { getUserId: () => 'u' } as never) };
}

it('a purchase bill takes .xlsx and .csv, kept under the short name', async () => {
  const t = build();
  expect(await t.service.upload(dto(XLSX))).toEqual({ tatId: 't1', accYear: '2026-2027', pageNo: 1, size: XLSX.length });
  expect(t.$queryRaw.mock.calls[0]).toContain('application/xlsx');
  await t.service.upload(dto(Buffer.from('Item,Qty\nRice,2'), { mime: 'text/csv' }));
  expect(t.$queryRaw.mock.calls[1]).toContain('text/csv');
});
it.each([['bill.xlsx', 'application/xlsx', 'bill.xlsx'], ['BILL.XLSX', 'application/xlsx', 'BILL.XLSX'], ['bill.exe', 'application/xlsx', 'bill.exe.xlsx'], ['bill.xlsx.', 'application/xlsx', 'bill.xlsx..xlsx'], ['bill.bat', 'text/csv', 'bill.bat.csv'], ['bill.xlsx', 'text/csv', 'bill.xlsx.csv'], ['x'.repeat(200), 'text/csv', `${'x'.repeat(196)}.csv`]])(
  'the desktop opens it by its name: %s as %s is kept as %s', async (fileName, mime, kept) => {
    const t = build();
    await t.service.upload(dto(mime === 'text/csv' ? Buffer.from('a,b') : XLSX, { fileName, mime }));
    expect(t.$queryRaw.mock.calls[0]).toContain(kept);
  });
it('the name of a photo or PDF stays as it came', async () => {
  const t = build();
  await t.service.upload(dto(Buffer.from('x'), { fileName: 'scan', mime: 'image/png' }));
  expect(t.$queryRaw.mock.calls[0]).toContain('scan');
});
it.each(['GRN', 'PURCHASE_RETURN', 'PURCHASE_ORDER', 'SHORTAGE_RECEIPT'])('%s does not', async (docType) => {
  for (const mime of ['application/xlsx', 'text/csv']) {
    const t = build();
    expect(await refusal(() => t.service.upload(dto(XLSX, { docType, mime })))).toEqual({ status: 422, code: 'ATTACHMENT_EXCEL_NOT_HERE' });
    expect(t.$queryRaw).not.toHaveBeenCalled();
  }
});
it.each<[string, Buffer, string]>([
  ['a PDF called Excel', Buffer.from('%PDF-1.4 x'), 'application/xlsx'], ['another zip', zip({ 'word/document.xml': '<w/>' }), 'application/xlsx'], ['a cut .xlsx', XLSX.subarray(0, 900), 'application/xlsx'], ['CSV called Excel', Buffer.from('a,b'), 'application/xlsx'],
  ['Excel called CSV', XLSX, 'text/csv'], ['a page called CSV', Buffer.from('<html><script>'), 'text/csv'], ['a PDF called CSV', Buffer.from('%PDF-1.4'), 'text/csv'], ['bytes that are no text', Buffer.from([1, 2, 0, 3]), 'text/csv'], ['nothing', Buffer.alloc(0), 'text/csv'],
])('%s is refused by its bytes', async (_n, bytes, mime) => expect(await refusal(() => build().service.upload(dto(bytes, { mime })))).toEqual({ status: 422, code: 'ATTACHMENT_INVALID' }));
it('a database without the change says so for an Excel file; a photo\'s error stays what it is', async () => {
  const check = new Error('Raw query failed. Code: `23514`. Message: `violates check constraint "ck_tat_mime"`');
  expect(await refusal(() => build(check).service.upload(dto(XLSX)))).toEqual({ status: 422, code: 'PUR_BILL_EXCEL_NOT_READY' });
  await expect(build(check).service.upload(dto(Buffer.from('x'), { mime: 'image/png', docType: 'GRN' }))).rejects.toBe(check);
});
