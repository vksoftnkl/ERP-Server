import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { type MenuRight, NO_RIGHTS, RIGHT_COLUMN } from 'src/common/posting/rights';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { COUPON_MENU_ID, CouponController } from './coupon.controller';
import { CouponService } from './coupon.service';
import { BlockCouponsDto, CouponRangeDto, GiveCouponsDto } from './dto/coupon-numbers.dto';
import { SaveCouponDto } from './dto/save-coupon.dto';

const LCB_ID = '019c6f6c-be87-7a11-8905-36092c46e501';
const USER_ID = '019c6f6c-be87-7a11-8905-36092c46e502';
const RESULT = { lcb_id: LCB_ID };

const newCoupon = { lcb_code: 'PONGAL27' } as SaveCouponDto;
const oldCoupon = { lcb_id: LCB_ID, lcb_name: 'RENAMED' } as SaveCouponDto;
const range: CouponRangeDto = { lcb_id: LCB_ID, from_no: 1, to_no: 5 };
const give: GiveCouponsDto = { ...range, cust_id: USER_ID };
const block: BlockCouponsDto = { ...range, reason: 'Bundle lost' };

type Method =
  | 'save'
  | 'get'
  | 'seasons'
  | 'remove'
  | 'makeNumbers'
  | 'giveNumbers'
  | 'blockNumbers';
interface Route {
  name: string;
  right: MenuRight;
  call: (c: CouponController) => Promise<unknown>;
  method: Method;
  args: unknown[];
  message: string;
}
const ROUTES: Route[] = [
  {
    name: 'create a coupon',
    right: 'create',
    call: (c) => c.save(newCoupon),
    method: 'save',
    args: [newCoupon],
    message: 'Coupon saved',
  },
  {
    name: 'update a coupon',
    right: 'edit',
    call: (c) => c.save(oldCoupon),
    method: 'save',
    args: [oldCoupon],
    message: 'Coupon saved',
  },
  {
    name: 'open a coupon',
    right: 'view',
    call: (c) => c.get(LCB_ID),
    method: 'get',
    args: [LCB_ID],
    message: 'Coupon fetched',
  },
  {
    name: 'read the seasons',
    right: 'view',
    call: (c) => c.seasons(),
    method: 'seasons',
    args: [],
    message: 'Seasons fetched',
  },
  {
    name: 'delete a coupon',
    right: 'delete',
    call: (c) => c.remove(LCB_ID),
    method: 'remove',
    args: [LCB_ID],
    message: 'Coupon deleted',
  },
  {
    name: 'make numbers',
    right: 'edit',
    call: (c) => c.make(range),
    method: 'makeNumbers',
    args: [range],
    message: 'Numbers made',
  },
  {
    name: 'give numbers',
    right: 'edit',
    call: (c) => c.give(give),
    method: 'giveNumbers',
    args: [give],
    message: 'Coupons given',
  },
  {
    name: 'block numbers',
    right: 'edit',
    call: (c) => c.block(block),
    method: 'blockNumbers',
    args: [block],
    message: 'Coupons blocked',
  },
];

describe('CouponController', () => {
  let service: Record<Method, jest.Mock>;
  let queryRaw: jest.Mock;
  let userId: string | null;
  let controller: CouponController;

  /** The user_menus row: the named rights ticked, the rest not. */
  const grant = (...rights: MenuRight[]) =>
    queryRaw.mockResolvedValue([
      Object.fromEntries(
        (Object.keys(NO_RIGHTS) as MenuRight[]).map((r) => [RIGHT_COLUMN[r], rights.includes(r)]),
      ),
    ]);

  beforeEach(() => {
    const answer = () => jest.fn().mockResolvedValue(RESULT);
    service = {
      save: answer(),
      get: answer(),
      seasons: answer(),
      remove: answer(),
      makeNumbers: answer(),
      giveNumbers: answer(),
      blockNumbers: answer(),
    };
    queryRaw = jest.fn();
    userId = USER_ID;
    controller = new CouponController(
      service as unknown as CouponService,
      { $queryRaw: queryRaw } as unknown as PrismaService,
      { getUserId: () => userId } as unknown as RequestContextService,
    );
  });

  it('is menu 326', () => {
    expect(COUPON_MENU_ID).toBe(326);
  });

  describe.each(ROUTES)('$name', ({ right, call, method, args, message }) => {
    const code = `COUPON_RIGHT_${right.toUpperCase()}`;
    const expectRefused = async () => {
      const error = await call(controller).then(
        () => undefined,
        (caught: unknown) => caught,
      );
      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toMatchObject({
        success: false,
        errors: [{ code }],
      });
      expect(service[method]).not.toHaveBeenCalled();
    };

    it(`needs only the ${right} right of the logged-in user on menu 326`, async () => {
      grant(right);

      await expect(call(controller)).resolves.toEqual({ success: true, message, data: RESULT });
      expect(service[method]).toHaveBeenCalledTimes(1);
      expect(service[method]).toHaveBeenCalledWith(...args);
      expect(queryRaw).toHaveBeenCalledTimes(1);
      expect(queryRaw.mock.calls[0].slice(1)).toEqual([USER_ID, 326]);
    });

    it(`is refused with ${code} when every other right is ticked`, async () => {
      grant(...(Object.keys(NO_RIGHTS) as MenuRight[]).filter((r) => r !== right));
      await expectRefused();
    });

    it('is refused without a user_menus row', async () => {
      queryRaw.mockResolvedValue([]);
      await expectRefused();
    });

    it('is refused without a logged-in user', async () => {
      userId = null;
      await expectRefused();
    });
  });

  it('lets a service refusal reach the filter unchanged', async () => {
    const refusal = new NotFoundException({ success: false, message: 'Coupon not found' });
    grant('view');
    service.get.mockRejectedValue(refusal);

    await expect(controller.get(LCB_ID)).rejects.toBe(refusal);
  });
});
