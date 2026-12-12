import { SupplierImportController } from './supplier-import.controller';

const SCOPE = { companyId: '019c8ea6-19e9-78a8-b15f-749e1cde7292', branchId: '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab' };
const FILE = { buffer: Buffer.from('Supplier name\nA'), originalname: 'suppliers.csv' };

function build() {
  const service = {
    template: jest.fn().mockResolvedValue({ bytes: Buffer.from('xlsx'), fileName: 'supplier-import-template.xlsx' }),
    check: jest.fn().mockResolvedValue({ counts: { all: 3, ready: 1, warning: 1, duplicate: 0, error: 1 } }),
    run: jest.fn(),
    problemFile: jest.fn().mockResolvedValue({ bytes: Buffer.from('p'), fileName: 'my file (1)-problems.xlsx' }),
  };
  const dataChanges = { publish: jest.fn() };
  const controller = new SupplierImportController(service as never, dataChanges as never);
  const response = { setHeader: jest.fn(), end: jest.fn() };
  return { controller, service, dataChanges, response };
}

describe('SupplierImportController (plan rev 1 §4.1)', () => {
  it('check answers the house envelope', async () => {
    const { controller } = build();
    await expect(controller.check({ ...SCOPE }, FILE)).resolves.toEqual({
      success: true,
      message: '3 row(s) checked: 1 ready, 1 warning, 0 duplicate, 1 error',
      data: { counts: { all: 3, ready: 1, warning: 1, duplicate: 0, error: 1 } },
    });
  });

  it('import publishes { resource: "suppliers" } only after a batch that added a row', async () => {
    const { controller, service, dataChanges } = build();
    service.run.mockResolvedValueOnce({ fileName: 'f', counts: { sent: 2, added: 1, notAdded: 1 }, results: [] });
    const answer = await controller.run({ ...SCOPE, fileHash: 'a'.repeat(64), rows: '2,3' }, { user: { sid: 's1' } }, FILE);
    expect(answer.message).toBe('1 of 2 row(s) added');
    expect(dataChanges.publish).toHaveBeenCalledWith(
      expect.objectContaining({ resource: 'suppliers', method: 'POST', originSessionId: 's1' }),
    );
    service.run.mockResolvedValueOnce({ fileName: 'f', counts: { sent: 1, added: 0, notAdded: 1 }, results: [] });
    await controller.run({ ...SCOPE, fileHash: 'a'.repeat(64), rows: '3' }, {}, FILE);
    expect(dataChanges.publish).toHaveBeenCalledTimes(1);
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
      'attachment; filename="supplier-import-template.xlsx"',
    );
    expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    response.setHeader.mockClear();
    await controller.problemFile({ ...SCOPE, fileHash: 'a'.repeat(64), problems: '[]' }, response as never, FILE);
    expect(response.setHeader).toHaveBeenCalledWith('Content-Disposition', 'attachment; filename="my-file-1--problems.xlsx"');
  });
});
