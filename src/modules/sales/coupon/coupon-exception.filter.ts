import { Catch } from '@nestjs/common';
import { SalesExceptionFilter } from 'src/common/utils/module-exception-filter.utils';
import { CouponErrorDetail, CouponErrorResponse } from './types/coupon-api.types';

@Catch()
export class CouponExceptionFilter extends SalesExceptionFilter<
  CouponErrorDetail,
  CouponErrorResponse
> {
  constructor() {
    super(/\b([a-z][a-z0-9]*(?:_[a-z0-9]+)+)\b/i);
  }
}
