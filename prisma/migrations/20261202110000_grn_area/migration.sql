-- ═══════════════════════════════════════════════════════════════════════════
--  GRN Area field (Purchase Note, menu 196). Plan
--  Shared/Prathap/purchase/plan-po-grn-batch-2026-12-02.md, item GRN-12; the
--  user 2026-12-02: "just add area field in GRN other than nothing it needs".
--  ONLY the column: no freight, no charge, no print, no list grid (191), no
--  ui_table, no dropdown change (the screen picks with dropdown 13 AREA LIST).
--
--  1. purchase.pur_grn.grn_area_id uuid NULL -> sales.area_master (arm_id).
--     A real FK, as the header's other master references (fk_grn_godown,
--     fk_grn_supplier, fk_grn_supervisor) and sale_quotation's area
--     (fk_sq_cust_area): ON UPDATE CASCADE ON DELETE RESTRICT. The area master
--     only soft-deletes (arm_is_deleted), so RESTRICT never fires in normal use.
--  2. ix_grn_area: a partial index covering the FK (most GRNs carry no area),
--     as ix_po_terms / ix_psr_supervisor. Partial, so not declared in the
--     Prisma model (prisma/purchase/purchase.prisma says so).
--
--  pur_grn is LIST-partitioned by grn_acc_year: ADD COLUMN, the FK and the
--  index on the parent reach every partition, and fn_create_year_partitions
--  makes a new year's partition with PARTITION OF, so it inherits all three.
--  ensure_acc_year_partitions does not list pur_grn: nothing to change there.
--  Nullable with no default: the existing rows stay NULL, no table rewrite.
--  No new table (db_table_master unchanged), no seed row, no function, no
--  trigger (the table's sync triggers mark updated rows as before).
--  Re-runnable: every step is guarded.
--
--  LOCKING: ADD COLUMN needs an ACCESS EXCLUSIVE lock on pur_grn and its
--  partitions (held for milliseconds: no rewrite, an 842-row index). The
--  vknex-dbsync service on .106 reads every synced table in ONE transaction
--  per pass (about 2.5 min, every 5 min), so during a pass the lock waits and
--  every GRN read would queue behind it. lock_timeout 10s, as
--  20261111130000_item_ledger_report (the user's choice, 2026-11-11): the
--  migration gives up and rolls back instead. On a failed apply, DELETE the
--  failed _prisma_migrations row for 20261202110000_grn_area and deploy again
--  between passes (Shared/Prathap/admin/sql/run-grn-area-apply.sh waits for a
--  quiet moment and does that cleanup itself). SET LOCAL ends with the
--  migration's transaction.
-- ═══════════════════════════════════════════════════════════════════════════

SET LOCAL lock_timeout = '10s';

-- ── 1 · the column and its FK ──────────────────────────────────────────────
ALTER TABLE purchase.pur_grn ADD COLUMN IF NOT EXISTS grn_area_id uuid;
COMMENT ON COLUMN purchase.pur_grn.grn_area_id IS
    'Area picked on the GRN header (sales.area_master). NULL = not picked. Stored only: no freight, charge or print reads it yet.';

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                    WHERE conrelid = 'purchase.pur_grn'::regclass
                      AND conname = 'fk_grn_area') THEN
        ALTER TABLE purchase.pur_grn
            ADD CONSTRAINT fk_grn_area FOREIGN KEY (grn_area_id)
            REFERENCES sales.area_master (arm_id) ON UPDATE CASCADE ON DELETE RESTRICT;
    END IF;
END $$;


-- ── 2 · the index covering the FK ──────────────────────────────────────────
CREATE INDEX IF NOT EXISTS ix_grn_area ON purchase.pur_grn (grn_area_id)
 WHERE grn_area_id IS NOT NULL;
