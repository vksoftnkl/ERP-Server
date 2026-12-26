import { ConfigService } from '@nestjs/config';
import { DISCONNECT_MS, PrismaService } from './prisma.service';

describe('PrismaService.onModuleDestroy', () => {
  afterEach(() => jest.useRealTimers());

  const service = () => new PrismaService({ get: () => undefined } as unknown as ConfigService);

  it('waits for the disconnect', async () => {
    const prisma = service();
    const disconnect = jest.spyOn(prisma, '$disconnect').mockResolvedValue(undefined);
    await prisma.onModuleDestroy();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it('goes on after the limit when an open transaction holds the disconnect', async () => {
    jest.useFakeTimers();
    const prisma = service();
    jest.spyOn(prisma, '$disconnect').mockReturnValue(new Promise(() => undefined));
    const done = jest.fn();
    void prisma.onModuleDestroy().then(done);
    await jest.advanceTimersByTimeAsync(DISCONNECT_MS - 1);
    expect(done).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalled();
  });
});
