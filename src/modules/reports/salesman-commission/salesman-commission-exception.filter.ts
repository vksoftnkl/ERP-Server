import { Catch } from '@nestjs/common';
import type { SalesErrorResponse } from 'src/common/types/module-api.types';
import { SalesExceptionFilter } from 'src/common/utils/module-exception-filter.utils';
import type { SalesmanCommissionErrorDetail } from './types/salesman-commission.types';

@Catch()
export class SalesmanCommissionExceptionFilter extends SalesExceptionFilter<
  SalesmanCommissionErrorDetail,
  SalesErrorResponse<SalesmanCommissionErrorDetail>
> {
  constructor() {
    super(/\b([a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)*)\b/);
  }
}
