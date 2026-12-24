import type { AccYearPartitionsService } from '../../src/common/acc-year-partitions/acc-year-partitions.service';
import type { TxnDateService } from '../../src/modules/txn-date/txn-date.service';

/**
 * StockVoucherService's txn date guard, for suites whose voucher rules name no
 * `txnDateKind`: the service never asks it then. It throws if it ever is asked,
 * so a suite whose rules gain a txnDateKind fails loudly instead of silently
 * skipping the date rule — give that suite a real TxnDateService.
 */
export function txnDateNotAsked(): TxnDateService {
  const asked = (method: string) => () => {
    throw new Error(
      `TxnDateService.${method} was called, but this suite stubs it: its rules name a txnDateKind now — build a real TxnDateService`,
    );
  };
  return {
    checkDocDate: asked('checkDocDate'),
    checkPartyDate: asked('checkPartyDate'),
  } as unknown as TxnDateService;
}

/**
 * CompanyMasterService's partition maker, as a no-op. A company create calls
 * `ensure()` after its commit; the real one runs ensure_acc_year_partitions —
 * DDL that, inside a suite's held transaction, would lock the bill tables'
 * parents until the suite ends. The dev database already has the partitions.
 */
export function accYearPartitionsNoop(): AccYearPartitionsService {
  return {
    ensure: async () => true,
    ensureMissingYears: async () => [],
  } as unknown as AccYearPartitionsService;
}
