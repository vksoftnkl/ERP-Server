-- Print purpose ITEM_STICKER (2026-12-18): an item sticker designed as a plain
-- page — its data from a stored SQL dataset, not the stickers.label provider.
--
-- The three LABEL purposes (ITEM_LABEL / PACK_LABEL / SHELF_LABEL) publish only
-- a design whose MASTER dataset reads stickers.label (collectLabelBodyErrors)
-- and carry a label sheet. ITEM_STICKER is not one of LABEL_PURPOSE_CODES, so
-- its designs carry no label sheet, may read any dataset, and are printed from
-- the designer / /print-render (one sticker per page, the page = the sticker),
-- never from Sticker Printing (menu 32). Its doc type is its own, so no sticker
-- job screen (LABEL_JOB) lists it.
--
-- Data only, idempotent: a row with this id, or a shared live row with this
-- code (any case), leaves the table as it is.

INSERT INTO public.print_purpose
       (ppo_id, ppo_company_id, ppo_code, ppo_name, ppo_src_module, ppo_doc_type, ppo_copy_count,
        ppo_copy_labels, ppo_allow_reprint, ppo_sort_order, ppo_notes, ppo_is_active, ppo_is_deleted)
SELECT v.id, NULL, v.code, v.name, 'INVENTORY', v.code, 1, 'NA', true, v.sort, v.notes, true, false
  FROM (VALUES
        ('01a28975-be8e-7b47-a257-97eb32fda4c5'::uuid, 'ITEM_STICKER'::text, 'Item sticker (SQL)'::text, 151::smallint,
         'Item sticker designed as a plain page: the page is one sticker (e.g. 35 x 22 mm, design ITEM_STICKER_35X22), its fields from a stored SQL dataset with prompts (code = item code / barcode / batch no, copies). Not a label purpose: no label sheet, not printed from Sticker Printing (menu 32).'::text)
       ) v(id, code, name, sort, notes)
 WHERE NOT EXISTS (SELECT 1 FROM public.print_purpose p
                    WHERE p.ppo_id = v.id
                       OR (p.ppo_company_id IS NULL AND lower(p.ppo_code::text) = lower(v.code) AND p.ppo_is_deleted = false));
