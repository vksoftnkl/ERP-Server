-- E-invoice and e-way bill, phase 1, part A (plan-einvoice-ewaybill-2026-12-31.md, C1): two more statuses for both papers.
-- IN_FILE = the bill is in a JSON file, the number is not back. LEFT_OUT = taken off the list by a user, with a reason.
-- Alone in its own migration: Postgres does not let a new value be used in the transaction that adds it. A value cannot be taken out again.
ALTER TYPE accounts."GdeStatus" ADD VALUE IF NOT EXISTS 'IN_FILE';
ALTER TYPE accounts."GdeStatus" ADD VALUE IF NOT EXISTS 'LEFT_OUT';
ALTER TYPE accounts."GdwStatus" ADD VALUE IF NOT EXISTS 'IN_FILE';
ALTER TYPE accounts."GdwStatus" ADD VALUE IF NOT EXISTS 'LEFT_OUT';
