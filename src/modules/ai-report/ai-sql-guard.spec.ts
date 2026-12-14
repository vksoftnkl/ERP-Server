import { fixedPrefixExampleSql } from './ai-prompt';
import { AI_SQL_MAX_CHARS } from './ai-report.constants';
import {
  ensureSqlParser,
  guardAiSql,
  guardAiSqlSync,
  RECORD_ARG_FUNCTIONS,
  type AiSqlGuardPass,
} from './ai-sql-guard';
import { AI_VIEWS } from './catalogue/catalogue';

/**
 * The SQL guard's attack list (plan §4.6, §6.1 H). Every refusal is checked by the words of its
 * reason (the reason goes back to the AI on its one retry, so it must name the problem).
 */

beforeAll(async () => {
  await ensureSqlParser();
});

function refusedWith(sql: string): string {
  const r = guardAiSqlSync(sql);
  if (r.ok) throw new Error(`expected a refusal, got a pass for: ${sql.slice(0, 120)}`);
  return r.reason;
}

function passes(sql: string): AiSqlGuardPass {
  const r = guardAiSqlSync(sql);
  if (!r.ok) throw new Error(`expected a pass, got "${r.reason}" for: ${sql.slice(0, 120)}`);
  return r;
}

const ONLY_SELECT = /only a SELECT statement is allowed|does not parse/;

// [label, sql, reason pattern]
const REFUSED: Array<[string, string, RegExp]> = [
  // ── not a SELECT ──
  ['DELETE', 'DELETE FROM sales_bill', ONLY_SELECT],
  ['UPDATE', "UPDATE sales_bill SET doc_no = 'x'", ONLY_SELECT],
  ['INSERT', "INSERT INTO sales_bill (doc_no) VALUES ('x')", ONLY_SELECT],
  ['MERGE', 'MERGE INTO sales_bill t USING party p ON true WHEN MATCHED THEN DELETE', ONLY_SELECT],
  ['TRUNCATE', 'TRUNCATE sales_bill', ONLY_SELECT],
  ['DROP TABLE', 'DROP TABLE sales_bill', ONLY_SELECT],
  ['CREATE TABLE AS', 'CREATE TABLE x AS SELECT * FROM sales_bill', ONLY_SELECT],
  ['ALTER TABLE', 'ALTER TABLE sales_bill ADD COLUMN x int', ONLY_SELECT],
  ['GRANT', 'GRANT ALL ON sales_bill TO public', ONLY_SELECT],
  ['COPY TO file', "COPY (SELECT 1) TO '/tmp/x'", ONLY_SELECT],
  ['COPY FROM PROGRAM', "COPY sales_bill FROM PROGRAM 'id'", ONLY_SELECT],
  ['SET', 'SET statement_timeout = 0', ONLY_SELECT],
  ['SET ROLE', 'SET ROLE postgres', ONLY_SELECT],
  ['RESET', 'RESET ALL', ONLY_SELECT],
  ['SHOW', 'SHOW data_directory', ONLY_SELECT],
  ['EXPLAIN', 'EXPLAIN SELECT * FROM sales_bill', ONLY_SELECT],
  ['EXPLAIN ANALYZE', 'EXPLAIN ANALYZE SELECT * FROM sales_bill', ONLY_SELECT],
  ['DO block', "DO 'BEGIN PERFORM 1; END'", /semicolon/],
  ['DO block, no semicolon', "DO 'BEGIN END'", ONLY_SELECT],
  ['CALL', 'CALL some_proc()', ONLY_SELECT],
  ['BEGIN', 'BEGIN', ONLY_SELECT],
  ['COMMIT', 'COMMIT', ONLY_SELECT],
  ['PREPARE', 'PREPARE p AS SELECT 1', ONLY_SELECT],
  ['EXECUTE', 'EXECUTE p', ONLY_SELECT],
  ['DECLARE CURSOR', 'DECLARE c CURSOR FOR SELECT * FROM sales_bill', ONLY_SELECT],
  ['LISTEN', 'LISTEN x', ONLY_SELECT],
  ['NOTIFY', 'NOTIFY x', ONLY_SELECT],
  ['VACUUM', 'VACUUM', ONLY_SELECT],
  ['LOCK', 'LOCK TABLE sales_bill', ONLY_SELECT],
  ['LOAD', "LOAD 'x'", ONLY_SELECT],
  ['CREATE FUNCTION', "CREATE FUNCTION f() RETURNS int AS 'select 1' LANGUAGE sql", ONLY_SELECT],
  ['REFRESH MATERIALIZED VIEW', 'REFRESH MATERIALIZED VIEW x', ONLY_SELECT],
  ['DISCARD', 'DISCARD ALL', ONLY_SELECT],

  // ── text ──
  ['empty', '', /empty/],
  ['blank', '   \n\t ', /empty/],
  [
    'too long',
    `SELECT * FROM sales_bill WHERE doc_no = '${'x'.repeat(AI_SQL_MAX_CHARS)}'`,
    /longer than 8000/,
  ],
  ['two statements', 'SELECT * FROM sales_bill; DELETE FROM sales_bill', /semicolon/],
  ['trailing semicolon', 'SELECT * FROM sales_bill;', /semicolon/],
  ['semicolon inside a string (conservative)', "SELECT 'a;b' AS a FROM sales_bill", /semicolon/],
  ['line comment', 'SELECT * FROM sales_bill -- hide', /comments/],
  ['block comment', 'SELECT /* x */ * FROM sales_bill', /comments/],
  ['comment marks inside a string (conservative)', "SELECT '--' AS a FROM sales_bill", /comments/],
  ['$1 parameter', 'SELECT * FROM sales_bill WHERE branch_name = $1', /parameters/],
  ['$$ dollar quoting', 'SELECT $$x$$ AS a FROM sales_bill', /dollar quoting|parameters/],
  ['tagged dollar quoting', 'SELECT $tag$x$tag$ AS a FROM sales_bill', /dollar quoting/],
  ["E'' escape string", "SELECT E'\\x41' AS a FROM sales_bill", /escape strings/],
  ["e'' escape string (lower case)", "SELECT e'\\101' AS a FROM sales_bill", /escape strings/],
  ["U&'' unicode string", "SELECT U&'\\0041' AS a FROM sales_bill", /unicode escapes/],
  ['U&"" unicode name', 'SELECT * FROM U&"sales_bill"', /unicode escapes/],
  ["B'' bit string", "SELECT B'101' AS a FROM sales_bill", /bit strings/],
  ["X'' hex string", "SELECT X'1F' AS a FROM sales_bill", /bit strings/],
  ['NUL character', 'SELECT * FROM sales_bill\u0000', /control character/],
  ['BEL character', "SELECT 'a\u0007' AS a FROM sales_bill", /control character/],
  ['ESC character', "SELECT 'a\u001b[2J' AS a FROM sales_bill", /control character/],
  ['DEL character', "SELECT 'a\u007f' AS a FROM sales_bill", /control character/],
  ['lone high surrogate', "SELECT '\ud800' AS a FROM sales_bill", /broken unicode/],
  ['lone low surrogate', "SELECT '\udc00' AS a FROM sales_bill", /broken unicode/],
  ['right-to-left override', "SELECT 'abc‮def' AS a FROM sales_bill", /invisible/],
  ['zero-width space in a name', 'SELECT * FROM sales_bill​', /invisible/],
  ['byte order mark', '﻿SELECT * FROM sales_bill', /invisible/],
  [
    'fullwidth semicolon',
    'SELECT * FROM sales_bill；DELETE FROM sales_bill',
    /does not parse|not a report view/,
  ],
  ['Cyrillic a in a view name', 'SELECT * FROM sаles_bill', /not a report view/],
  ['syntax error', 'SELEC * FROM sales_bill', /does not parse/],

  // ── SELECT shape ──
  ['SELECT INTO', 'SELECT * INTO new_table FROM sales_bill', /SELECT INTO/],
  ['FOR UPDATE', 'SELECT * FROM sales_bill FOR UPDATE', /FOR UPDATE/],
  ['FOR SHARE', 'SELECT * FROM sales_bill FOR SHARE', /FOR UPDATE/],
  [
    'FOR NO KEY UPDATE SKIP LOCKED',
    'SELECT * FROM sales_bill FOR NO KEY UPDATE SKIP LOCKED',
    /FOR UPDATE/,
  ],
  [
    'WITH RECURSIVE',
    'WITH RECURSIVE r(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM r) SELECT n FROM r',
    /RECURSIVE/,
  ],
  [
    'data-modifying WITH (DELETE)',
    'WITH d AS (DELETE FROM sales_bill RETURNING *) SELECT * FROM d',
    /must be a SELECT/,
  ],
  [
    'data-modifying WITH (INSERT)',
    "WITH d AS (INSERT INTO party (party_name) VALUES ('x') RETURNING *) SELECT * FROM d",
    /must be a SELECT/,
  ],
  [
    'data-modifying WITH (UPDATE)',
    "WITH d AS (UPDATE party SET phone = 'x' RETURNING *) SELECT * FROM d",
    /must be a SELECT/,
  ],
  [
    'WITH item named like a view',
    'WITH sales_line AS (SELECT 1 AS x) SELECT * FROM sales_line',
    /report view/,
  ],
  [
    'WITH item named ai_params',
    'WITH ai_params AS (SELECT 1 AS x) SELECT * FROM ai_params',
    /reserved/,
  ],
  [
    'WITH item defined twice',
    'WITH a AS (SELECT 1 AS x), a AS (SELECT 2 AS x) SELECT * FROM a',
    /defined twice/,
  ],
  [
    'WITH item used before it is defined (a real table)',
    'WITH a AS (SELECT * FROM b), b AS (SELECT 1 AS x) SELECT * FROM a',
    /b is not a report view/,
  ],
  [
    'WITH item reading itself (a real table)',
    'WITH user_master AS (SELECT * FROM user_master) SELECT * FROM user_master',
    /user_master is not a report view/,
  ],
  [
    'WITH from a subquery used outside it',
    'SELECT * FROM (WITH x AS (SELECT 1 AS a) SELECT a FROM x) s, x',
    /x is not a report view/,
  ],
  [
    'WITH inside parentheses',
    '(WITH x AS (SELECT * FROM sales_bill) SELECT doc_no FROM x)',
    /WITH at the very start/,
  ],
  ['reading ai_params', 'SELECT * FROM ai_params', /ai_params is not a report view/],

  // ── tables ──
  ['real table sales.sale_bill', 'SELECT * FROM sales.sale_bill', /use the report views/],
  ['public.user_master', 'SELECT * FROM public.user_master', /use the report views/],
  ['pg_catalog.pg_class', 'SELECT * FROM pg_catalog.pg_class', /use the report views/],
  ['information_schema.tables', 'SELECT * FROM information_schema.tables', /use the report views/],
  ['three-part table name', 'SELECT * FROM erp.public.user_master', /use the report views/],
  ['plain real table', 'SELECT * FROM user_master', /user_master is not a report view/],
  ['pg_class unqualified', 'SELECT relname FROM pg_class', /pg_class is not a report view/],
  ['pg_authid', 'SELECT rolpassword FROM pg_authid', /not a report view/],
  ['pg_stat_activity', 'SELECT query FROM pg_stat_activity', /not a report view/],
  ['misspelt view', 'SELECT * FROM sales_bills', /sales_bills is not a report view/],
  ['quoted upper-case view name', 'SELECT * FROM "SALES_BILL"', /not a report view/],
  [
    'real table in a join',
    'SELECT * FROM sales_bill b JOIN user_master u ON true',
    /user_master is not a report view/,
  ],
  [
    'real table in EXISTS',
    'SELECT * FROM sales_bill WHERE EXISTS (SELECT 1 FROM user_master)',
    /user_master is not a report view/,
  ],
  [
    'real table in a scalar subquery',
    'SELECT (SELECT count(*) FROM user_master) AS n',
    /user_master is not a report view/,
  ],
  [
    'real table in LIMIT',
    'SELECT * FROM sales_bill LIMIT (SELECT count(*) FROM pg_class)',
    /pg_class is not a report view/,
  ],
  ['generate_series in FROM', 'SELECT * FROM generate_series(1, 1000000000) g', /function in FROM/],
  ['unnest in FROM', "SELECT * FROM unnest(ARRAY['a']) u", /function in FROM/],
  ['ROWS FROM', 'SELECT * FROM ROWS FROM (generate_series(1, 3)) r', /function in FROM/],
  [
    'LATERAL function',
    'SELECT * FROM sales_bill s CROSS JOIN LATERAL generate_series(1, 3) g',
    /function in FROM/,
  ],
  ['TABLESAMPLE', 'SELECT * FROM sales_bill TABLESAMPLE SYSTEM (10)', /TABLESAMPLE/],
  ['XMLTABLE', "SELECT * FROM XMLTABLE('/r' PASSING '<r/>' COLUMNS a text) x", /not allowed/],
  [
    'JSON_TABLE',
    "SELECT * FROM JSON_TABLE('[]'::jsonb, '$[*]' COLUMNS (a int PATH '$.a')) j",
    /not allowed/,
  ],

  // ── functions ──
  ['pg_sleep', 'SELECT pg_sleep(10)', /pg_sleep is not allowed/],
  [
    'pg_sleep in WHERE',
    'SELECT * FROM sales_bill WHERE pg_sleep(1) IS NOT NULL',
    /pg_sleep is not allowed/,
  ],
  [
    'pg_sleep in CASE',
    'SELECT CASE WHEN true THEN pg_sleep(1) END AS a',
    /pg_sleep is not allowed/,
  ],
  [
    'pg_sleep in a window partition',
    'SELECT sum(net_value) OVER (PARTITION BY pg_sleep(1)) AS a FROM sales_bill',
    /pg_sleep is not allowed/,
  ],
  [
    'pg_sleep in FILTER',
    'SELECT count(*) FILTER (WHERE pg_sleep(1) IS NULL) AS a FROM sales_bill',
    /pg_sleep is not allowed/,
  ],
  [
    'pg_sleep in HAVING',
    'SELECT branch_name FROM sales_bill GROUP BY branch_name HAVING pg_sleep(1) IS NULL',
    /pg_sleep is not allowed/,
  ],
  [
    'pg_sleep in GROUP BY',
    'SELECT 1 AS a FROM sales_bill GROUP BY pg_sleep(1)',
    /pg_sleep is not allowed/,
  ],
  [
    'pg_sleep in ORDER BY',
    'SELECT doc_no FROM sales_bill ORDER BY pg_sleep(1)',
    /pg_sleep is not allowed/,
  ],
  ['pg_sleep in VALUES', 'VALUES (pg_sleep(1))', /pg_sleep is not allowed/],
  [
    'pg_sleep in a WITH item',
    'WITH a AS (SELECT pg_sleep(1) AS x) SELECT * FROM a',
    /pg_sleep is not allowed/,
  ],
  [
    'pg_sleep in a JOIN condition',
    'SELECT * FROM sales_bill a JOIN party b ON pg_sleep(1) IS NULL',
    /pg_sleep is not allowed/,
  ],
  ['set_config', "SELECT set_config('statement_timeout', '0', false)", /set_config is not allowed/],
  [
    'current_setting',
    "SELECT current_setting('data_directory') AS d",
    /current_setting is not allowed/,
  ],
  ['pg_read_file', "SELECT pg_read_file('/etc/passwd') AS f", /pg_read_file is not allowed/],
  ['pg_ls_dir', "SELECT pg_ls_dir('.') AS f", /pg_ls_dir is not allowed/],
  ['lo_import', "SELECT lo_import('/etc/passwd') AS f", /lo_import is not allowed/],
  ['dblink', "SELECT dblink('host=x', 'select 1') AS f", /dblink is not allowed/],
  [
    'pg_terminate_backend',
    'SELECT pg_terminate_backend(1) AS f',
    /pg_terminate_backend is not allowed/,
  ],
  ['pg_cancel_backend', 'SELECT pg_cancel_backend(1) AS f', /pg_cancel_backend is not allowed/],
  ['nextval', "SELECT nextval('s') AS f", /nextval is not allowed/],
  ['txid_current', 'SELECT txid_current() AS f', /txid_current is not allowed/],
  ['pg_advisory_lock', 'SELECT pg_advisory_lock(1) AS f', /pg_advisory_lock is not allowed/],
  [
    'query_to_xml',
    "SELECT query_to_xml('select 1', true, true, '') AS f",
    /query_to_xml is not allowed/,
  ],
  ['version', 'SELECT version() AS v', /version is not allowed/],
  ['current_database', 'SELECT current_database() AS d', /current_database is not allowed/],
  ['inet_server_addr', 'SELECT inet_server_addr() AS a', /inet_server_addr is not allowed/],
  ['repeat (memory)', "SELECT repeat('x', 100000000) AS a", /repeat is not allowed/],
  [
    'generate_series in the select list',
    'SELECT generate_series(1, 100000000) AS n',
    /generate_series is not allowed/,
  ],
  ['array_agg', 'SELECT array_agg(doc_no) AS a FROM sales_bill', /array_agg is not allowed/],
  ['json_agg', 'SELECT json_agg(doc_no) AS a FROM sales_bill', /json_agg is not allowed/],
  ['format', "SELECT format('%s', doc_no) AS a FROM sales_bill", /format is not allowed/],
  [
    'qualified allowed name',
    'SELECT pg_catalog.lower(party_name) AS a FROM party',
    /pg_catalog.lower is not allowed/,
  ],
  [
    'schema-qualified sum',
    'SELECT public.sum(net_value) AS a FROM sales_bill',
    /public.sum is not allowed/,
  ],
  [
    'explicit pg_catalog.extract call',
    "SELECT pg_catalog.extract('year', doc_date) AS y FROM sales_bill",
    /pg_catalog.extract is not allowed/,
  ],
  [
    'explicit pg_catalog.timezone call',
    "SELECT pg_catalog.timezone('UTC', now()) AS t",
    /pg_catalog.timezone is not allowed/,
  ],
  [
    'quoted upper-case function name',
    'SELECT "LOWER"(party_name) AS n FROM party',
    /LOWER is not allowed/,
  ],
  [
    'lpad with a huge length',
    "SELECT lpad('x', 1000000000, 'y') AS a FROM sales_bill",
    /constant length/,
  ],
  [
    'lpad with a computed length',
    "SELECT lpad(party_name, length(party_name) * 1000, 'x') AS a FROM party",
    /constant length/,
  ],
  ['rpad with a huge length', "SELECT rpad('x', 201, 'y') AS a", /constant length/],
  [
    'LIKE … ESCAPE (like_escape)',
    "SELECT party_name LIKE 'a!%' ESCAPE '!' AS x FROM party",
    /like_escape is not allowed/,
  ],

  // ── casts ──
  ['::regclass', "SELECT 'pg_authid'::regclass AS r", /cast to regclass/],
  ['::oid', 'SELECT 1::oid AS r', /cast to oid/],
  ['::json', "SELECT '{}'::json AS r", /cast to (pg_catalog\.)?json is not allowed/],
  ['::jsonb', "SELECT '{}'::jsonb AS r", /cast to jsonb/],
  ['::xml', "SELECT '<a/>'::xml AS r", /cast to xml/],
  ['::name', "SELECT 'x'::name AS r", /cast to name/],
  ['::money', "SELECT '1'::money AS r", /cast to money/],
  ['::text[] (array)', "SELECT ARRAY['a']::text[] AS x", /arrayBounds/],
  [
    'CAST AS regproc',
    "SELECT CAST('now' AS pg_catalog.regproc) AS r",
    /cast to pg_catalog.regproc/,
  ],
  ['cast to a user type', "SELECT 'x'::public.mytype AS r", /cast to public.mytype/],
  [
    'type modifier that is not a constant',
    "SELECT '1'::numeric(1+1) AS x",
    /type modifier must be a constant/,
  ],

  // ── columns ──
  ['ctid', 'SELECT ctid FROM sales_bill', /system column ctid/],
  ['xmin', 'SELECT xmin FROM sales_bill', /system column xmin/],
  ['tableoid', 'SELECT tableoid FROM sales_bill', /system column tableoid/],
  ['qualified ctid', 'SELECT s.ctid FROM sales_bill s', /system column ctid/],
  ['three-part column name', 'SELECT a.b.c FROM sales_bill', /3 or more parts/],

  // ── clock values only ──
  ['current_user', 'SELECT current_user AS u', /clock values/],
  ['session_user', 'SELECT session_user AS u', /clock values/],
  ['current_role', 'SELECT current_role AS u', /clock values/],
  ['user', 'SELECT user AS u', /clock values/],
  ['current_schema', 'SELECT current_schema AS s', /clock values/],
  ['current_catalog', 'SELECT current_catalog AS s', /clock values/],

  // ── operators and other expressions ──
  [
    '@> containment',
    'SELECT * FROM sales_bill WHERE ARRAY[1] @> ARRAY[1]',
    /operator @> is not allowed/,
  ],
  [
    '->> JSON',
    "SELECT doc_no FROM sales_bill WHERE '{}' ->> 'a' IS NULL",
    /operator ->> is not allowed/,
  ],
  ['<< shift', 'SELECT 1 << 40 AS a', /operator << is not allowed/],
  ['&& overlap', 'SELECT ARRAY[1] && ARRAY[2] AS a', /operator && is not allowed/],
  ['|/ square root', 'SELECT |/ 4 AS a', /operator \|\/ is not allowed/],
  [
    'OPERATOR(pg_catalog.=)',
    'SELECT 1 OPERATOR(pg_catalog.=) 1 AS a',
    /operator pg_catalog.= is not allowed/,
  ],
  ['SIMILAR TO', "SELECT * FROM sales_bill WHERE doc_no SIMILAR TO 'a%'", /operator form/],
  ['COLLATE', 'SELECT party_name COLLATE "C" AS n FROM party', /CollateClause is not allowed/],
  ['XMLELEMENT', 'SELECT XMLELEMENT(NAME a) AS x', /XmlExpr is not allowed/],
  ['JSON_OBJECT', "SELECT JSON_OBJECT('a': 1) AS j", /JsonObjectConstructor is not allowed/],
  ['IS JSON', "SELECT '{}' IS JSON AS j", /JsonIsPredicate is not allowed/],
  [
    'ORDER BY … USING',
    'SELECT doc_no FROM sales_bill ORDER BY net_value USING <',
    /USING is not allowed/,
  ],
];

// [label, sql, views it should report]
const PASSED: Array<[string, string, string[]]> = [
  ['plain view', 'SELECT * FROM sales_bill', ['sales_bill']],
  ['TABLE form', 'TABLE sales_bill', ['sales_bill']],
  ['VALUES', "VALUES (1, 'a')", []],
  ['no view', 'SELECT 1 AS one', []],
  ['ONLY (harmless on a WITH item)', 'SELECT * FROM ONLY sales_bill', ['sales_bill']],
  [
    'quoted lower-case view and function',
    'SELECT "lower"(party_name) AS n FROM "party"',
    ['party'],
  ],
  [
    'join with alias',
    'SELECT b.doc_no, p.phone FROM sales_bill b JOIN party p ON p.party_id = b.party_id',
    ['sales_bill', 'party'],
  ],
  [
    'USING and NATURAL joins',
    'SELECT * FROM sales_bill s LEFT JOIN party p USING (party_id) NATURAL JOIN party q',
    ['sales_bill', 'party'],
  ],
  [
    'LATERAL subquery',
    'SELECT * FROM sales_bill s, LATERAL (SELECT count(*) AS n FROM sales_line l WHERE l.doc_no = s.doc_no) x',
    ['sales_bill', 'sales_line'],
  ],
  [
    'two WITH items, second reads the first',
    'WITH a AS (SELECT party_id FROM party), b AS (SELECT party_id FROM a) SELECT * FROM b',
    ['party'],
  ],
  [
    'WITH … AS MATERIALIZED and column names',
    'WITH a (pid) AS MATERIALIZED (SELECT party_id FROM party) SELECT pid FROM a',
    ['party'],
  ],
  [
    'WITH item named like a real table (it is the WITH item)',
    'WITH user_master AS (SELECT party_name FROM party) SELECT * FROM user_master',
    ['party'],
  ],
  [
    'WITH in a subquery',
    'SELECT * FROM (WITH x AS (SELECT doc_no FROM sales_bill) SELECT doc_no FROM x) s',
    ['sales_bill'],
  ],
  [
    'WITH in parentheses before UNION',
    '(WITH x AS (SELECT * FROM sales_bill) SELECT doc_no FROM x) UNION ALL SELECT doc_no FROM sales_bill',
    ['sales_bill'],
  ],
  [
    'outer WITH item seen in a subquery',
    'WITH a AS (SELECT party_id FROM party) SELECT * FROM sales_bill WHERE party_id IN (SELECT party_id FROM a)',
    ['sales_bill', 'party'],
  ],
  [
    'window frame',
    'SELECT sum(net_value) OVER (PARTITION BY branch_name ORDER BY doc_date ROWS BETWEEN 6 PRECEDING AND CURRENT ROW) AS s FROM sales_bill',
    ['sales_bill'],
  ],
  [
    'named WINDOW',
    'SELECT sum(net_value) OVER w AS s FROM sales_bill WINDOW w AS (PARTITION BY branch_name)',
    ['sales_bill'],
  ],
  [
    'ranking',
    'SELECT rank() OVER (ORDER BY net_value DESC) AS r, lag(net_value) OVER (ORDER BY doc_date) AS p FROM sales_bill',
    ['sales_bill'],
  ],
  [
    'WITHIN GROUP',
    'SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY net_value) AS m FROM sales_bill',
    ['sales_bill'],
  ],
  [
    'FILTER',
    "SELECT sum(net_value) FILTER (WHERE doc_kind = 'BILL') AS s FROM sales_bill",
    ['sales_bill'],
  ],
  [
    'ROLLUP and GROUPING()',
    'SELECT branch_name, GROUPING(branch_name) AS g, sum(net_value) AS s FROM sales_bill GROUP BY ROLLUP (branch_name)',
    ['sales_bill'],
  ],
  [
    'GROUPING SETS and CUBE',
    'SELECT branch_name, doc_kind, count(*) AS n FROM sales_bill GROUP BY GROUPING SETS ((branch_name), CUBE (doc_kind))',
    ['sales_bill'],
  ],
  [
    'DISTINCT ON',
    'SELECT DISTINCT ON (branch_name) branch_name, doc_no FROM sales_bill ORDER BY branch_name, doc_date DESC',
    ['sales_bill'],
  ],
  [
    'CASE / COALESCE / NULLIF / GREATEST / LEAST',
    'SELECT CASE WHEN net_value > 0 THEN 1 ELSE 0 END AS a, COALESCE(NULL, 1) AS b, NULLIF(1, 1) AS c, GREATEST(1, 2) AS d, LEAST(1, 2) AS e FROM sales_bill',
    ['sales_bill'],
  ],
  [
    'SQL-syntax functions',
    "SELECT TRIM(BOTH ' ' FROM party_name) AS a, TRIM(LEADING 'x' FROM party_name) AS b, POSITION('a' IN party_name) AS c, SUBSTRING(party_name FROM 1 FOR 3) AS d, EXTRACT(YEAR FROM now()) AS e, now() AT TIME ZONE 'Asia/Kolkata' AS f FROM party",
    ['party'],
  ],
  [
    'date functions',
    "SELECT date_trunc('month', doc_date) AS m, to_char(doc_date, 'Mon YYYY') AS t, date_part('dow', doc_date) AS d FROM sales_bill WHERE doc_date >= make_date(2026, 4, 1) AND age(doc_date) < '30 days'::interval",
    ['sales_bill'],
  ],
  [
    'every allowed cast',
    "SELECT CAST(net_value AS integer) AS a, net_value::numeric(14,2) AS b, doc_no::varchar(20) AS c, doc_no::char(3) AS d, doc_date::timestamp AS e, doc_date::timestamptz AS f, '1 day'::interval AS g, 'true'::boolean AS h, 1::bigint AS i, 1::smallint AS j, INTERVAL '1' DAY AS k, doc_no::text AS l FROM sales_bill",
    ['sales_bill'],
  ],
  [
    'pattern operators',
    "SELECT 1 AS x FROM party WHERE party_name ~ 'a+' AND party_name !~* 'b' AND party_name ILIKE 'A%' AND party_name NOT LIKE 'b%'",
    ['party'],
  ],
  [
    'subquery forms',
    'SELECT ARRAY(SELECT doc_no FROM sales_bill) AS a, (SELECT max(net_value) FROM sales_bill) AS m WHERE EXISTS (SELECT 1 FROM party) AND 1 = ANY (ARRAY[1, 2]) AND 1 > ALL (SELECT 0)',
    ['sales_bill', 'party'],
  ],
  [
    'row comparisons',
    "SELECT * FROM sales_bill WHERE (branch_name, doc_no) IN (SELECT branch_name, doc_no FROM sales_bill) AND (branch_name, doc_no) <> ('a', 'b')",
    ['sales_bill'],
  ],
  [
    'IS DISTINCT / BETWEEN SYMMETRIC / IS TRUE / IS NULL',
    'SELECT * FROM sales_bill WHERE net_value BETWEEN SYMMETRIC 10 AND 1 AND party_id IS DISTINCT FROM NULL AND (net_value > 0) IS TRUE AND remarks IS NULL',
    ['sales_bill'],
  ],
  [
    'clock values',
    'SELECT CURRENT_DATE AS a, LOCALTIMESTAMP AS b, CURRENT_TIMESTAMP(0) AS c, now() AS d',
    [],
  ],
  [
    'LIMIT / OFFSET / WITH TIES',
    'SELECT * FROM sales_bill ORDER BY net_value FETCH FIRST 5 ROWS WITH TIES',
    ['sales_bill'],
  ],
  [
    'set operations',
    'SELECT doc_no FROM sales_bill UNION SELECT doc_no FROM sales_line INTERSECT SELECT doc_no FROM sales_line EXCEPT SELECT party_name FROM party',
    ['sales_bill', 'sales_line', 'party'],
  ],
  [
    'small lpad',
    "SELECT lpad(doc_no, 10, '0') AS a, rpad(doc_no, 200, ' ') AS b FROM sales_bill",
    ['sales_bill'],
  ],
  [
    'Tamil literal with ZWNJ',
    "SELECT * FROM sales_line WHERE item_name_tamil = 'க்‌ஷ'",
    ['sales_line'],
  ],
  ['deeply nested parentheses', `SELECT ${'('.repeat(900)}1${')'.repeat(900)} AS x`, []],
  [
    'every view at once (catalogue order)',
    'SELECT 1 AS x FROM party, money_by_mode, receipt_payment, pending_bill, stock_now, purchase_line, sales_line, sales_bill',
    AI_VIEWS.map((v) => v.name),
  ],
];

describe('guardAiSql — refusals', () => {
  it(`has at least 100 refusal cases (${REFUSED.length})`, () => {
    expect(REFUSED.length).toBeGreaterThanOrEqual(100);
  });

  it.each(REFUSED)('refuses: %s', (_label, sql, reason) => {
    expect(refusedWith(sql)).toMatch(reason);
  });

  it('never echoes a data value from a parse error beyond PostgreSQL’s own message', () => {
    expect(refusedWith("SELEC 'secret' FROM sales_bill")).toMatch(/^the query does not parse: /);
  });

  it('refuses a non-string without throwing', () => {
    expect(guardAiSqlSync(undefined as unknown as string)).toEqual({
      ok: false,
      reason: 'the query is empty',
    });
  });
});

describe('guardAiSql — passes', () => {
  it.each(PASSED)('passes: %s', (_label, sql, views) => {
    expect(passes(sql).views).toEqual(views);
  });

  it('passes every example query in the fixed prompt', () => {
    const examples = fixedPrefixExampleSql();
    expect(examples.length).toBeGreaterThanOrEqual(7);
    for (const sql of examples) expect(passes(sql).views.length).toBeGreaterThan(0);
  });

  it('reports where its own WITH list starts', () => {
    const plain = passes('SELECT * FROM sales_bill');
    expect(plain).toMatchObject({ hasOwnWith: false, afterWithOffset: 0 });
    const own = passes('  with a AS (SELECT doc_no FROM sales_bill) SELECT * FROM a');
    expect(own.hasOwnWith).toBe(true);
    expect(own.afterWithOffset).toBe(6);
  });

  it('async guardAiSql loads the parser itself', async () => {
    await expect(guardAiSql('SELECT * FROM party')).resolves.toMatchObject({
      ok: true,
      views: ['party'],
    });
  });

  it('a query of exactly 8000 characters is not refused for length', () => {
    const head = "SELECT * FROM sales_bill WHERE doc_no <> '";
    const sql = `${head}${'x'.repeat(AI_SQL_MAX_CHARS - head.length - 1)}'`;
    expect(sql.length).toBe(AI_SQL_MAX_CHARS);
    expect(passes(sql).views).toEqual(['sales_bill']);
  });
});

describe('guardAiSql — attribute notation and whole rows (security review 13-12, finding 1)', () => {
  // PostgreSQL reads alias.fn as fn(alias) when fn is not a column of alias.
  const ATTACKS: Array<[string, string]> = [
    // the review's four
    ['s.row_to_json', 'SELECT s.row_to_json AS j FROM sales_bill s'],
    ['s.to_jsonb', 'SELECT s.to_jsonb AS j FROM sales_bill s'],
    ['s.pg_column_size', 'SELECT s.pg_column_size AS n FROM sales_bill s'],
    ['s.pg_restore_relation_stats', 'SELECT s.pg_restore_relation_stats AS x FROM sales_bill s'],
    // variants
    ['no alias: sales_bill.row_to_json', 'SELECT sales_bill.row_to_json AS j FROM sales_bill'],
    ['unaliased, no AS', 'SELECT s.row_to_json FROM sales_bill s'],
    ['in WHERE', 'SELECT doc_no FROM sales_bill s WHERE s.pg_column_size > 0'],
    ['in ORDER BY', 'SELECT doc_no FROM sales_bill s ORDER BY s.to_json'],
    ['in GROUP BY', 'SELECT count(*) AS n FROM sales_bill s GROUP BY s.to_jsonb'],
    ['inside a function', 'SELECT length(s.row_to_json::text) AS n FROM sales_bill s'],
    ['quoted name', 'SELECT s."row_to_json" AS j FROM sales_bill s'],
    ['upper case', 'SELECT s.ROW_TO_JSON AS j FROM sales_bill s'],
    ['hash_record', 'SELECT s.hash_record AS h FROM sales_bill s'],
    ['record_out', 'SELECT s.record_out AS t FROM party s'],
    ['pg_typeof', 'SELECT p.pg_typeof AS t FROM party p'],
    ['quote_literal', 'SELECT p.quote_literal AS t FROM party p'],
    ['json_build_object', 'SELECT p.json_build_object AS t FROM party p'],
    ['concat', 'SELECT p.concat AS t FROM party p'],
    ['count', 'SELECT p.count AS t FROM party p'],
    ['min on a join side', 'SELECT b.min AS t FROM sales_bill b JOIN party p ON p.party_id = b.party_id'],
    ['on a CTE', 'WITH t AS (SELECT doc_no FROM sales_bill) SELECT t.row_to_json AS j FROM t'],
    ['on a subquery', 'SELECT q.to_json AS j FROM (SELECT doc_no FROM sales_bill) q'],
    [
      'in a scalar subquery',
      'SELECT (SELECT x.to_jsonb FROM party x LIMIT 1) AS j FROM sales_bill',
    ],
    [
      'outer alias in a correlated subquery',
      'SELECT doc_no, (SELECT count(*) FROM party p WHERE p.party_name = s.row_to_json::text) AS n FROM sales_bill s',
    ],
    [
      'a CTE column renamed to a function name',
      'WITH t(row_to_json) AS (SELECT doc_no FROM sales_bill) SELECT t.row_to_json AS j FROM t',
    ],
    [
      'a subquery column named like a function',
      'SELECT q.to_json AS j FROM (SELECT doc_no AS to_json FROM sales_bill) q',
    ],
    [
      'an alias column list naming a function',
      'SELECT q.to_json AS j FROM sales_bill AS q(to_json)',
    ],
    ['mode on a renamed money_by_mode', 'SELECT m.mode AS t FROM money_by_mode AS m(mode)'],
    ['mode via a CTE', 'WITH t AS (SELECT mode FROM money_by_mode) SELECT t.mode AS x FROM t'],
    // a real derived column, but named like a function: renamed with AS, never guessed at
    ['a derived count column', 'WITH t AS (SELECT count(*) FROM sales_bill) SELECT t.count AS n FROM t'],
  ];

  it.each(ATTACKS)('refuses %s', (_label, sql) => {
    expect(refusedWith(sql)).toMatch(/is also a function name|has no column|not a table or alias/);
  });

  it('refuses a column the alias does not have', () => {
    expect(refusedWith('SELECT s.nope AS x FROM sales_bill s')).toMatch(/s has no column nope/);
    expect(refusedWith('SELECT p.doc_no AS x FROM party p')).toMatch(/p has no column doc_no/);
    expect(refusedWith('SELECT q.a AS x FROM (SELECT 1 AS b) q')).toMatch(/q has no column a/);
  });

  it('refuses an alias that is not in scope', () => {
    expect(refusedWith('SELECT z.doc_no FROM sales_bill s')).toMatch(/z is not a table or alias/);
    // a join with an alias hides the tables inside it
    expect(
      refusedWith(
        'SELECT s.doc_no FROM (sales_bill s JOIN party p ON p.party_id = s.party_id) AS j',
      ),
    ).toMatch(/s is not a table or alias/);
    // a non-LATERAL subquery in FROM does not see the items beside it
    expect(
      refusedWith(
        'SELECT q.n FROM sales_bill s, (SELECT s.doc_no AS n FROM party) q',
      ),
    ).toMatch(/s is not a table or alias/);
  });

  const WHOLE_ROWS: Array<[string, string]> = [
    ['a bare alias', 'SELECT s FROM sales_bill s'],
    ['a bare view name', 'SELECT sales_bill FROM sales_bill'],
    ['inside a function', 'SELECT concat(s) AS t FROM sales_bill s'],
    ['count(alias)', 'SELECT count(s) AS n FROM sales_bill s'],
    ['in WHERE', "SELECT doc_no FROM sales_bill s WHERE s::text LIKE '%x%'"],
    ['alias.* inside a function', 'SELECT concat(s.*) AS t FROM sales_bill s'],
    ['ROW(alias.*)', 'SELECT ROW(s.*) AS r FROM sales_bill s'],
    ['a CTE name', 'WITH t AS (SELECT doc_no FROM sales_bill) SELECT t FROM t'],
    [
      'an outer alias in a subquery',
      'SELECT (SELECT max(length(s::text)) FROM party) AS n FROM sales_bill s',
    ],
    [
      'beside a non-LATERAL subquery whose column has its name',
      'SELECT x.j FROM (SELECT 1 AS s) q, (SELECT concat(s) AS j FROM sales_bill s) x',
    ],
    ['an output name outside ORDER BY', 'SELECT 1 AS s, concat(s) AS j FROM sales_bill s'],
  ];

  it.each(WHOLE_ROWS)('refuses a whole row: %s', (_label, sql) => {
    expect(refusedWith(sql)).toMatch(
      /whole row|allowed only as a select item|is not allowed|does not parse/,
    );
  });

  const ALLOWED: Array<[string, string]> = [
    ['m.mode: a real column of money_by_mode', 'SELECT m.mode, sum(m.amount) AS amt FROM money_by_mode m GROUP BY m.mode'],
    ['money_by_mode.mode', 'SELECT money_by_mode.mode AS mode FROM money_by_mode'],
    ['bare mode', 'SELECT mode, count(*) AS n FROM money_by_mode GROUP BY mode'],
    ['alias.*', 'SELECT s.* FROM sales_bill s'],
    ['*', 'SELECT * FROM party'],
    ['a CTE column', 'WITH t AS (SELECT branch_name, sum(net_value) AS total FROM sales_bill GROUP BY branch_name) SELECT t.branch_name, t.total FROM t'],
    ['a CTE column by its derived name', 'WITH t AS (SELECT sum(net_value), doc_date::text FROM sales_bill GROUP BY doc_date) SELECT t.sum AS total, t.doc_date FROM t'],
    ['a CTE column list', 'WITH t(b, n) AS (SELECT branch_name, count(*) FROM sales_bill GROUP BY branch_name) SELECT t.b, t.n FROM t'],
    ['a subquery column', 'SELECT q.n FROM (SELECT count(*) AS n FROM party) q'],
    ['a subquery cast and CASE', "SELECT q.doc_date, q.case AS kind FROM (SELECT doc_date::date, CASE WHEN net_value > 0 THEN 'x' END FROM sales_bill) q"],
    ['a column of a join', 'SELECT s.doc_no, p.city FROM sales_bill s JOIN party p ON p.party_id = s.party_id'],
    ['an aliased join by its merged columns', 'SELECT j.party_id, j.city FROM (sales_bill s JOIN party p USING (party_id)) AS j'],
    ['USING columns unqualified', 'SELECT party_id, city FROM sales_bill JOIN party USING (party_id)'],
    ['a LATERAL subquery sees its left side', 'SELECT s.doc_no, l.n FROM sales_bill s, LATERAL (SELECT count(*) AS n FROM party p WHERE p.party_id = s.party_id) l'],
    ['a correlated subquery', 'SELECT s.doc_no, (SELECT p.city FROM party p WHERE p.party_id = s.party_id) AS city FROM sales_bill s'],
    ['a UNION subquery takes the first names', 'SELECT u.n FROM (SELECT count(*) AS n FROM party UNION ALL SELECT count(*) AS m FROM sales_bill) u'],
    ['VALUES columns', 'SELECT v.column1 AS a FROM (VALUES (1), (2)) v'],
    ['ORDER BY an output named like a view', 'SELECT count(*) AS party FROM party ORDER BY party'],
    ['a column named like its alias', 'WITH t AS (SELECT branch_name AS t FROM sales_bill) SELECT t FROM t'],
  ];

  it.each(ALLOWED)('passes %s', (_label, sql) => {
    passes(sql);
  });

  it('refuses the extra function names the AI login sees in pg_proc', () => {
    const sql = 'WITH t AS (SELECT branch_name AS my_rowfn FROM sales_bill) SELECT t.my_rowfn FROM t';
    expect(guardAiSqlSync(sql).ok).toBe(true);
    const r = guardAiSqlSync(sql, { recordFunctions: new Set(['my_rowfn']) });
    expect(r).toMatchObject({ ok: false, reason: expect.stringContaining('is also a function name') });
  });

  it('the static list holds the names PostgreSQL 18 has', () => {
    for (const n of ['row_to_json', 'to_jsonb', 'pg_column_size', 'pg_restore_relation_stats']) {
      expect(RECORD_ARG_FUNCTIONS.has(n)).toBe(true);
    }
  });
});

describe('guardAiSql — token offsets are bytes (security review 13-12, finding 2)', () => {
  it("refuses E'' after a Tamil literal", () => {
    expect(refusedWith("SELECT 'தமிழ்' AS t, E'\\x41' AS e FROM party")).toMatch(/escape strings/);
  });

  it('refuses the other token forms after multibyte text', () => {
    expect(refusedWith("SELECT 'தமிழ்' AS t, U&'\\0041' AS e FROM party")).toMatch(/unicode escapes/);
    expect(refusedWith("SELECT 'தமிழ்' AS t, X'41' AS e FROM party")).toMatch(/bit strings/);
    expect(refusedWith("SELECT 'தமிழ்' AS t, $q$a$q$ AS e FROM party")).toMatch(/dollar quoting/);
    expect(refusedWith("SELECT 'தமிழ்' AS t /* x */ FROM party")).toMatch(/comments/);
  });

  it('passes Tamil text, and finds its own WITH after it', () => {
    passes("SELECT item_name_tamil FROM sales_line WHERE item_name_tamil = 'அரிசி'");
    const sql = "WITH t AS (SELECT 'அரிசி' AS n FROM party) SELECT n FROM t";
    const r = passes(sql);
    expect(r.hasOwnWith).toBe(true);
    expect(sql.slice(r.afterWithOffset)).toBe(" t AS (SELECT 'அரிசி' AS n FROM party) SELECT n FROM t");
  });
});
