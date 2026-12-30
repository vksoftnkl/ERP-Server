import { Body, Controller, Post, UploadedFile, UseFilters, UseInterceptors, type INestApplication } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { readFileSync } from 'node:fs';
import * as request from 'supertest';
import type { App } from 'supertest/types';
import { AllExceptionsFilter } from 'src/common/filters/all-exceptions.filter';
import { BILL_SHEET_UPLOAD, BillSheetUploadFilter } from '../bill-read.upload';

// Read bill from Excel — what multer cuts off is refused under our own code
@Controller('up')
class UpController {
  @Post() @UseFilters(BillSheetUploadFilter) @UseInterceptors(FileInterceptor('file', BILL_SHEET_UPLOAD))
  up(@Body() body: { pasted?: string }, @UploadedFile() file?: { originalname: string; size: number }) { return { name: file?.originalname, size: file?.size, pasted: body?.pasted?.length }; }
}
let app: INestApplication<App>;
beforeAll(async () => {
  app = (await Test.createTestingModule({ controllers: [UpController] }).overrideFilter(AllExceptionsFilter).useValue({}).compile()).createNestApplication({ logger: false });
  await app.init();
});
afterAll(() => app.close());
const code = (r: request.Response) => [r.status, (r.body as { errors?: { code: string }[] }).errors?.[0]?.code];

it('takes a file with a Tamil name, and copied rows up to 1 MB', async () => {
  expect((await request(app.getHttpServer()).post('/up').attach('file', Buffer.from('a,b'), 'பில்.csv')).body).toMatchObject({ name: 'பில்.csv', size: 3 });
  expect((await request(app.getHttpServer()).post('/up').field('pasted', 'x'.repeat(1024 * 1024))).body).toEqual({ pasted: 1024 * 1024 });
});
it('too big: 413 PUR_BILL_SHEET_FILE_TOO_BIG, a file and a text', async () => {
  expect(code(await request(app.getHttpServer()).post('/up').attach('file', Buffer.alloc(5 * 1024 * 1024 + 2), 'a.xlsx'))).toEqual([413, 'PUR_BILL_SHEET_FILE_TOO_BIG']);
  expect(code(await request(app.getHttpServer()).post('/up').field('pasted', 'x'.repeat(1024 * 1024 + 2)))).toEqual([413, 'PUR_BILL_SHEET_FILE_TOO_BIG']);
});
it('more fields than the form has: refused by the upload', async () => {
  let r = request(app.getHttpServer()).post('/up');
  for (let i = 0; i < 12; i++) r = r.field(`f${i}`, 'x');
  expect((await r).status).toBe(400);
});
it('every code of the bill from Excel has its wording', () => {
  const rows = (JSON.parse(readFileSync('prisma/seed/Error_Messages.json', 'utf8')) as { rows: { code: string; title: string; line: string; todo: string }[] }).rows;
  const named = [...readFileSync('src/modules/purchase/bill-read/bill-read.sheet-file.ts', 'utf8').matchAll(/'(PUR_BILL_SHEET_\w+)'/g)].map((m) => m[1]);
  expect(named.length).toBe(9);
  for (const c of [...named, 'PUR_BILL_SHEET_PASTE_EMPTY', 'PUR_BILL_SHEET_BUSY', 'PUR_BILL_EXCEL_NOT_READY', 'VALIDATION_BILL_SHEET_LAYOUT', 'ATTACHMENT_EXCEL_NOT_HERE', 'ATTACHMENT_INVALID', 'ATTACHMENT_TOO_BIG'])
    expect(rows.filter((r) => r.code === c && r.title && r.line && r.todo)).toHaveLength(1);
});
