-- Bring back print_template_dataset.ptd_requires_company as a STORED FLAG ONLY.
--
-- 20260915100000 dropped the column together with ck_ptd_sql_company_scoped.
-- The NexERP Print Designer was never changed: its Data tab still has the
-- "Company-scoped" box and every save sends ptdRequiresCompany, so the server
-- refused every designer save of a template with a dataset
-- (400 VALIDATION_WHITELIST versions.N.datasets.N.ptdRequiresCompany).
--
-- The column comes back; the guard does NOT. Nothing refuses a query that does
-- not use :company_id. The flag only tells the designer whether to warn when a
-- query is not company-scoped. The security boundary is unchanged: bound
-- parameters, a READ ONLY transaction and a role with no write privilege.

ALTER TABLE public.print_template_dataset
  ADD COLUMN IF NOT EXISTS ptd_requires_company boolean NOT NULL DEFAULT true;

-- Existing SQL datasets that never bind :company_id are global data (sticker
-- labels, state codes ...). Mark them false so the designer does not show a
-- company-scope warning on each one. ptd_sql_norm is what the guards read
-- (comments stripped), so a :company_id inside a comment does not count.
UPDATE public.print_template_dataset
   SET ptd_requires_company = false
 WHERE ptd_source_kind = 'SQL'
   AND coalesce(ptd_sql_norm, '') !~ ':company_id\y';
