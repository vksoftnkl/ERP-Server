-- Ledger Statement redesign (plan-ledger-statement-2026-12-15, LS-01, P0), 2026-12-15.
-- The new /reports/ledger-statement/voucher-legs reads a sale bill's live lines by bill id,
-- ordered by line no. sales.sale_bill_item had no index starting with sbi_bill_id, so each
-- read was a Seq Scan of the year partition. Every other item table it reads already has its
-- doc index (ix_sri_return, ix_sdi_dc, ix_sdri_return, ix_pii_pi, ix_pri_pr); this is the
-- same shape as those.
-- DB-only partial index: Prisma cannot express the predicate, so there is no @@index in
-- prisma/sales/saleBillItem.prisma (plan decision N1: no sales fragment edit).
-- Built on the partitioned parent: Postgres builds it on every year partition now, and
-- public.ensure_acc_year_partitions makes new years with CREATE TABLE ... PARTITION OF, which
-- copies the parent's indexes, so later years get it too (no helper change needed).
-- No data change. Re-runnable (IF NOT EXISTS).
CREATE INDEX IF NOT EXISTS ix_sbi_bill
    ON sales.sale_bill_item USING btree (sbi_bill_id, sbi_acc_year, sbi_line_no)
    WITH (fillfactor=100, deduplicate_items=True) WHERE sbi_is_deleted = false;
