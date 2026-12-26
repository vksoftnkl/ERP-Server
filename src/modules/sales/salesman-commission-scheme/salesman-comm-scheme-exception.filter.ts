import { Catch } from '@nestjs/common';
import { SalesExceptionFilter } from 'src/common/utils/module-exception-filter.utils';
import type {
  SalesmanCommSchemeErrorDetail,
  SalesmanCommSchemeErrorResponse,
} from './types/salesman-comm-scheme-api.types';

@Catch()
export class SalesmanCommSchemeExceptionFilter extends SalesExceptionFilter<
  SalesmanCommSchemeErrorDetail,
  SalesmanCommSchemeErrorResponse
> {
  constructor() {
    super(/\b([a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)*)\b/);
  }
}
