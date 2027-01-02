import { ConflictException, InternalServerErrorException, Logger } from '@nestjs/common';
import { askCancel, CancelQuestionService, endCancel } from './cancel-question';

const conflict = (code: string) =>
  new ConflictException({
    success: false,
    message: code,
    errors: [{ field: 'x', code, message: code }],
  });
const alive = () => Promise.reject(conflict('GST_CANCEL_FIRST'));
const gone = () => Promise.resolve();

describe('the cancel question', () => {
  afterEach(() => jest.restoreAllMocks());

  it('only a real cancel that is refused leaves a line in the log', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await askCancel(() => endCancel(alive, true, 'doc'));
    await endCancel(gone, false, 'doc');
    expect(warn).not.toHaveBeenCalled();
    await expect(endCancel(alive, false, 'doc')).rejects.toMatchObject({ status: 409 });
    expect(warn.mock.calls).toEqual([['Cancel of doc refused: GST_CANCEL_FIRST']]);
  });

  it('a real cancel ends as its number says', async () => {
    await expect(endCancel(gone, false, 'doc')).resolves.toBeUndefined();
    await expect(endCancel(alive, false, 'doc')).rejects.toMatchObject({ status: 409 });
  });

  it('a question never ends well: it always rolls back', async () => {
    await expect(endCancel(gone, true, 'doc')).rejects.toThrow('rolled back');
    await expect(endCancel(alive, true, 'doc')).rejects.toThrow('rolled back');
  });

  it('answers possible, with what the number says as a warning', async () => {
    await expect(askCancel(() => endCancel(gone, true, 'doc'))).resolves.toEqual({
      possible: true,
      refusals: [],
      warnings: [],
      by: 'CANCEL',
    });
    await expect(askCancel(() => endCancel(alive, true, 'doc'), 'VOID')).resolves.toMatchObject({
      possible: true,
      warnings: [{ code: 'GST_CANCEL_FIRST' }],
      by: 'VOID',
    });
  });

  it('answers a refusal with its own words', async () => {
    await expect(askCancel(() => Promise.reject(conflict('DAY_CLOSED')))).resolves.toEqual({
      possible: false,
      refusals: [{ field: 'x', code: 'DAY_CLOSED', message: 'DAY_CLOSED' }],
      warnings: [],
      by: 'CANCEL',
    });
  });

  it('a fault is a fault, not an answer', async () => {
    await expect(askCancel(() => Promise.reject(new Error('no connection')))).rejects.toThrow(
      'no connection',
    );
    await expect(
      askCancel(() => Promise.reject(new InternalServerErrorException())),
    ).rejects.toThrow();
    await expect(
      endCancel(() => Promise.reject(new Error('no connection')), true, 'doc'),
    ).rejects.toThrow('no connection');
  });

  it('asks who signed in for the kind; nobody = null', async () => {
    const answer = { possible: true, refusals: [], warnings: [], by: 'CANCEL' as const };
    class Bills {
      askCancel = jest.fn(async () => answer);
    }
    const resolve = jest.fn(async () => new Bills());
    const questions = new CancelQuestionService({ resolve } as never);
    const keys = { id: 'i', companyId: 'c', branchId: 'b', accYear: 'y' };
    questions.answerFor('sb', Bills);
    await expect(questions.ask('sb', keys)).resolves.toBe(answer);
    await expect(questions.ask('avh', keys)).resolves.toBeNull();
    await expect(questions.ask(null, keys)).resolves.toBeNull();
  });
});
