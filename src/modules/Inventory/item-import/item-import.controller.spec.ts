import { HttpException } from '@nestjs/common';
import { ItemImportController } from './item-import.controller';
import { assertNotOldTemplate } from './item-import.service';

const SCOPE = { companyId: '019c8ea6-19e9-78a8-b15f-749e1cde7292', branchId: '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab' };
const FILE = { buffer: Buffer.from('Item name\nA'), originalname: 'items.csv' };

function build() {
  const service = {
    template: jest.fn().mockResolvedValue({ bytes: Buffer.from('xlsx'), fileName: 'item-import-template.xlsx' }),
    check: jest.fn().mockResolvedValue({ counts: { all: 3, ready: 1, warning: 1, duplicate: 0, error: 1 } }),
    run: jest.fn(),
    problemFile: jest.fn().mockResolvedValue({ bytes: Buffer.from('p'), fileName: 'my file (1)-problems.xlsx' }),
  };
  const dataChanges = { publish: jest.fn() };
  const controller = new ItemImportController(service as never, dataChanges as never);
  const response = { setHeader: jest.fn(), end: jest.fn() };
  return { controller, service, dataChanges, response };
}

describe('ItemImportController (plan rev 2 §4.1)', () => {
  it('check answers the house envelope', async () => {
    const { controller } = build();
    await expect(controller.check({ ...SCOPE }, FILE)).resolves.toEqual({
      success: true,
      message: '3 row(s) checked: 1 ready, 1 warning, 0 duplicate, 1 error',
      data: { counts: { all: 3, ready: 1, warning: 1, duplicate: 0, error: 1 } },
    });
  });

  it('import publishes the items, and the groups / brands it created; nothing when no row was added', async () => {
    const { controller, service, dataChanges } = build();
    service.run.mockResolvedValueOnce({ fileName: 'f', counts: { sent: 2, added: 1, notAdded: 1 }, created: { groups: ['G'], brands: ['B'] }, results: [] });
    const answer = await controller.run({ ...SCOPE, fileHash: 'a'.repeat(64), rows: '2,3' }, { user: { sid: 's1' } }, FILE);
    expect(answer.message).toBe('1 of 2 row(s) added');
    expect(dataChanges.publish).toHaveBeenCalledWith(
      expect.objectContaining({ resource: 'items', method: 'POST', originSessionId: 's1' }),
    );
    expect(dataChanges.publish.mock.calls.map(([event]) => event.resource)).toEqual(['items', 'item-groups', 'item-brands']);
    service.run.mockResolvedValueOnce({ fileName: 'f', counts: { sent: 1, added: 0, notAdded: 1 }, created: { groups: [], brands: [] }, results: [] });
    await controller.run({ ...SCOPE, fileHash: 'a'.repeat(64), rows: '3' }, {}, FILE);
    expect(dataChanges.publish).toHaveBeenCalledTimes(3);
  });

  it('the template and the problem file go out as an attachment, never cached', async () => {
    const { controller, response } = build();
    await controller.template({ ...SCOPE }, response as never);
    expect(response.setHeader).toHaveBeenCalledWith(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(response.setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      'attachment; filename="item-import-template.xlsx"',
    );
    expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    response.setHeader.mockClear();
    await controller.problemFile({ ...SCOPE, fileHash: 'a'.repeat(64), problems: '[]' }, response as never, FILE);
    expect(response.setHeader).toHaveBeenCalledWith('Content-Disposition', 'attachment; filename="my-file-1--problems.xlsx"');
  });

  it('fix batch 5: OLD_TEMPLATE names the column and the sheet, never a sheets list (no Sheet box to offer)', () => {
    const sheet = { sheet: 'Items', sheets: ['Items', 'How to fill', 'Lists'], headers: ['Item name *', 'Base unit *'], rows: [] };
    let caught: unknown = null;
    try {
      assertNotOldTemplate(sheet as never);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(HttpException);
    const body = (caught as HttpException).getResponse() as { errors: { code: string; params: Record<string, unknown> }[] };
    expect(body.errors[0]).toMatchObject({ code: 'ITEM_IMPORT_OLD_TEMPLATE', params: { column: 'Base unit *', sheet: 'Items' } });
    expect(body.errors[0].params).not.toHaveProperty('sheets');
    expect(() => assertNotOldTemplate({ ...sheet, headers: ['Item name *', 'Unit 1 *'] } as never)).not.toThrow();
  });
});
