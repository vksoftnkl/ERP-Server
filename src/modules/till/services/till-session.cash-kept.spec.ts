import { HttpException } from '@nestjs/common';
import { TillSessionStatus } from '../types/till-enum';
import { TillSessionService } from './till-session.service';

/** Cash of a counted drawer cannot be booked again in today's. */
describe('TillSessionService.assertCashNotKept', () => {
  const SESSION = '019c6f6c-be87-7a11-8905-36092c46c20e';
  const service = Object.create(TillSessionService.prototype) as TillSessionService;
  const ask = (status: TillSessionStatus | null, id: string | null = SESSION) =>
    service.assertCashNotKept(
      {
        tillSession: {
          findFirst: jest
            .fn()
            .mockResolvedValue(status && { tssSessionNo: 'C1-270101-01', tssStatus: status }),
        },
      } as never,
      id,
      'tenders',
    );

  it.each([
    TillSessionStatus.COUNTING,
    TillSessionStatus.PENDING_APPROVAL,
    TillSessionStatus.CLOSED,
  ])('refuses a %s session', async (status) => {
    const error = await ask(status).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(409);
    expect(JSON.stringify((error as HttpException).getResponse())).toContain(
      'TILL_SESSION_CLOSED_USE_RETURN',
    );
  });

  it.each([TillSessionStatus.OPEN, TillSessionStatus.SUSPENDED])('allows an %s one', (status) =>
    expect(ask(status)).resolves.toBeUndefined(),
  );

  it('allows a bill of no till', async () => {
    await expect(ask(null)).resolves.toBeUndefined();
    await expect(ask(TillSessionStatus.CLOSED, null)).resolves.toBeUndefined();
  });
});
