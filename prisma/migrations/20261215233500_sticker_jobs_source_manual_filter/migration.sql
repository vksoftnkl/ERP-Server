-- ═══════════════════════════════════════════════════════════════════════════
--  Grid 223 MAIN LIST - STICKER JOBS: "Manual" in the Source box   2026-12-16
--  Folder: prisma/migrations/20261215233500_sticker_jobs_source_manual_filter/
--  (share copy: Shared/Prathap/inventory/sql/ under the same name).
--  Sorts after 20261215233000_show_ledger_statement_menus (applied on dev, not
--  edited) and before the staged theme migrations 20261215234000_v75 ...
--  20261215235800_v78, which stay outside the repo until they are published.
--
--  Sticker Printing (menu 32), Printed jobs tab, test cases STK-C19 / STK-A27
--  (owner 16-12: "do recommended"). The Source column shows
--  COALESCE(lbj_src_refno, 'Manual'), but the Source box (token isrc_text)
--  matched only COALESCE(lbj_src_refno, ''), so typing Manual listed no job.
--  The filter now matches the same expression the column shows:
--      COALESCE(j.lbj_src_refno, 'Manual') ILIKE '%' || 'isrc_text' || '%'
--  so Manual (or any part of it: "man") finds the jobs printed by hand, and a
--  document number (or part of it) filters exactly as before. Blank / unsent
--  isrc_text still lists every job. The token is still compared as text;
--  output columns, sort, other tokens and the other filters are unchanged.
--  Speed: same plan as before (the list runs on ix_lbj_list, company +
--  branch + printed_on; the Source test is a row filter either way).
--  The grid's description sentence on isrc_text is brought in line (only
--  where the SQL is the new text).
--
--  The SQL text is the one in prisma/seed/Grid_Details.sql (its grid 223
--  block), copied exactly. The SQL moves only while it holds the text shipped
--  before (as 20261127100000_sticker_printing_sp2 left it), white space
--  folded; already the new text = nothing to do; any other text (edited on a
--  site) = left as is, with a NOTICE. The description moves only while it
--  holds the old sentence. Grid absent (a fresh database: the seeds run after
--  the migrations) = skipped, and Grid_Details.sql carries the new row.
--  Grid SQL holds no comment marker, no ';', no write word. No table, column,
--  constraint, index, function, trigger or partition: no db_table_master row,
--  no Prisma change. Offline: one seed row (its grid_sync_on is marked by the
--  sync trigger, as any grid edit). Re-runnable: a second run changes nothing.
-- ═══════════════════════════════════════════════════════════════════════════

DO $mig223$
DECLARE
    v_old_sql   text := $old223$SELECT j.lbj_refno,
       to_char(j.lbj_printed_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM') AS printed_at,
       COALESCE(u.usr_login_name, '') AS by_name,
       COALESCE(NULLIF(d.dev_device_name, ''), d.dev_code, '') AS counter_name,
       COALESCE(t.ptl_name, '') AS design_name,
       j.lbj_printer_name,
       j.lbj_line_count,
       j.lbj_label_count,
       CASE WHEN j.lbj_kind = 'REPRINT' THEN 'Reprint of ' || COALESCE(o.lbj_refno, '')
            ELSE 'Print' END AS kind_text,
       COALESCE(j.lbj_src_refno, 'Manual') AS source_text,
       CASE j.lbj_reason_code WHEN 'JAMMED' THEN 'Labels jammed / spoiled'
                              WHEN 'ROLL_OUT' THEN 'Roll ran out in the middle'
                              WHEN 'TORN' THEN 'Label torn / fell off'
                              WHEN 'OTHER' THEN 'Other'
                              ELSE '' END
       || CASE WHEN j.lbj_reason_code IS NOT NULL AND length(btrim(COALESCE(j.lbj_reason_note, ''))) > 0
               THEN ': ' || btrim(j.lbj_reason_note)
               ELSE '' END AS reason_text,
       CASE j.lbj_status WHEN 'PRINTED' THEN 'Printed'
                         WHEN 'FAILED' THEN 'Failed'
                         WHEN 'SENT' THEN 'Sent'
                         ELSE j.lbj_status END AS status_text,
       j.lbj_id,
       j.lbj_acc_year,
       j.lbj_status AS status_code,
       j.lbj_kind AS kind_code,
       j.lbj_device_id,
       j.lbj_src_doc_type,
       j.lbj_src_doc_id,
       j.lbj_src_acc_year
  FROM inventory.label_job j
  LEFT JOIN public.user_master u ON u.usr_id = j.lbj_printed_by
  LEFT JOIN fixed.device_master d ON d.dev_id = j.lbj_device_id
  LEFT JOIN public.print_template t ON t.ptl_id = j.lbj_template_id
  LEFT JOIN inventory.label_job o ON o.lbj_id = j.lbj_reprint_of_id
                                 AND o.lbj_acc_year = j.lbj_reprint_of_acc_year
 WHERE j.lbj_company_id::text = 'icompany_id'
   AND j.lbj_branch_id::text = 'ibranch_id'
   AND (NULLIF('ifrom_date', '') IS NULL OR to_char(j.lbj_printed_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR to_char(j.lbj_printed_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') <= 'ito_date')
   AND ('idevice_id' = '' OR j.lbj_device_id::text = 'idevice_id')
   AND ('iuser_id' = '' OR j.lbj_printed_by::text = 'iuser_id')
   AND ('iitem_text' = ''
        OR EXISTS (SELECT 1
                     FROM inventory.label_job_line l
                     JOIN inventory.item_master i ON i.item_id = l.lbjl_item_id
                    WHERE l.lbjl_job_id = j.lbj_id
                      AND l.lbjl_acc_year = j.lbj_acc_year
                      AND i.item_name_en ILIKE '%' || 'iitem_text' || '%'))
   AND ('isrc_text' IN ('', 'isrc' || '_text') OR COALESCE(j.lbj_src_refno, '') ILIKE '%' || 'isrc_text' || '%')
 ORDER BY j.lbj_printed_on DESC, j.lbj_id DESC$old223$;
    v_new_sql   text := $new223$SELECT j.lbj_refno,
       to_char(j.lbj_printed_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM') AS printed_at,
       COALESCE(u.usr_login_name, '') AS by_name,
       COALESCE(NULLIF(d.dev_device_name, ''), d.dev_code, '') AS counter_name,
       COALESCE(t.ptl_name, '') AS design_name,
       j.lbj_printer_name,
       j.lbj_line_count,
       j.lbj_label_count,
       CASE WHEN j.lbj_kind = 'REPRINT' THEN 'Reprint of ' || COALESCE(o.lbj_refno, '')
            ELSE 'Print' END AS kind_text,
       COALESCE(j.lbj_src_refno, 'Manual') AS source_text,
       CASE j.lbj_reason_code WHEN 'JAMMED' THEN 'Labels jammed / spoiled'
                              WHEN 'ROLL_OUT' THEN 'Roll ran out in the middle'
                              WHEN 'TORN' THEN 'Label torn / fell off'
                              WHEN 'OTHER' THEN 'Other'
                              ELSE '' END
       || CASE WHEN j.lbj_reason_code IS NOT NULL AND length(btrim(COALESCE(j.lbj_reason_note, ''))) > 0
               THEN ': ' || btrim(j.lbj_reason_note)
               ELSE '' END AS reason_text,
       CASE j.lbj_status WHEN 'PRINTED' THEN 'Printed'
                         WHEN 'FAILED' THEN 'Failed'
                         WHEN 'SENT' THEN 'Sent'
                         ELSE j.lbj_status END AS status_text,
       j.lbj_id,
       j.lbj_acc_year,
       j.lbj_status AS status_code,
       j.lbj_kind AS kind_code,
       j.lbj_device_id,
       j.lbj_src_doc_type,
       j.lbj_src_doc_id,
       j.lbj_src_acc_year
  FROM inventory.label_job j
  LEFT JOIN public.user_master u ON u.usr_id = j.lbj_printed_by
  LEFT JOIN fixed.device_master d ON d.dev_id = j.lbj_device_id
  LEFT JOIN public.print_template t ON t.ptl_id = j.lbj_template_id
  LEFT JOIN inventory.label_job o ON o.lbj_id = j.lbj_reprint_of_id
                                 AND o.lbj_acc_year = j.lbj_reprint_of_acc_year
 WHERE j.lbj_company_id::text = 'icompany_id'
   AND j.lbj_branch_id::text = 'ibranch_id'
   AND (NULLIF('ifrom_date', '') IS NULL OR to_char(j.lbj_printed_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR to_char(j.lbj_printed_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') <= 'ito_date')
   AND ('idevice_id' = '' OR j.lbj_device_id::text = 'idevice_id')
   AND ('iuser_id' = '' OR j.lbj_printed_by::text = 'iuser_id')
   AND ('iitem_text' = ''
        OR EXISTS (SELECT 1
                     FROM inventory.label_job_line l
                     JOIN inventory.item_master i ON i.item_id = l.lbjl_item_id
                    WHERE l.lbjl_job_id = j.lbj_id
                      AND l.lbjl_acc_year = j.lbj_acc_year
                      AND i.item_name_en ILIKE '%' || 'iitem_text' || '%'))
   AND ('isrc_text' IN ('', 'isrc' || '_text') OR COALESCE(j.lbj_src_refno, 'Manual') ILIKE '%' || 'isrc_text' || '%')
 ORDER BY j.lbj_printed_on DESC, j.lbj_id DESC$new223$;
    v_old_desc  text := $od223$isrc_text ('' = all; else jobs whose source document number contains it; an unsent$od223$;
    v_new_desc  text := $nd223$isrc_text ('' = all; else jobs whose Source as shown contains it: the source document number, or Manual for a job with none; an unsent$nd223$;
    v_sql_is_new boolean := false;
    r           fixed.grid_details%ROWTYPE;
BEGIN
    SELECT * INTO r
      FROM fixed.grid_details g
     WHERE g.grid_id = 223
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE NOTICE '20261215233500: grid 223 is not here (Grid_Details.sql carries the new row). Skipped.';
        RETURN;
    END IF;
    IF r.grid_name IS DISTINCT FROM 'MAIN LIST - STICKER JOBS' THEN
        RAISE NOTICE '20261215233500: grid 223 is "%", not MAIN LIST - STICKER JOBS. Left as is.', r.grid_name;
        RETURN;
    END IF;

    IF regexp_replace(coalesce(r.grid_sql, ''), '\s+', ' ', 'g') = regexp_replace(v_new_sql, '\s+', ' ', 'g') THEN
        v_sql_is_new := true;
    ELSIF regexp_replace(coalesce(r.grid_sql, ''), '\s+', ' ', 'g') = regexp_replace(v_old_sql, '\s+', ' ', 'g') THEN
        UPDATE fixed.grid_details
           SET grid_sql         = v_new_sql,
               grid_modified_by = 'system',
               grid_modified_on = now()
         WHERE grid_id = 223;
        v_sql_is_new := true;
    ELSE
        RAISE NOTICE '20261215233500: grid 223 SQL is not the text shipped before (edited on this site?). Left as is: typing Manual in Source still finds no job here.';
    END IF;

    IF v_sql_is_new AND position(v_old_desc IN coalesce(r.grid_description, '')) > 0 THEN
        UPDATE fixed.grid_details
           SET grid_description = replace(grid_description, v_old_desc, v_new_desc),
               grid_modified_by = 'system',
               grid_modified_on = now()
         WHERE grid_id = 223;
    END IF;
END
$mig223$;
