-- One line per object: kind, name, SHA-256. Never a value, so the output can be kept as evidence.
-- Two databases with the same lines hold the same rows, the same exact amounts and the same structure.
-- Run it through fingerprint() in scripts/resilience-lib.sh, which gives it one consistent snapshot.
SET TimeZone = 'UTC';
SET DateStyle = 'ISO, YMD';
SET IntervalStyle = 'iso_8601';
SET extra_float_digits = 1;
SET bytea_output = 'hex';
SET search_path = '';

CREATE TEMP VIEW scope AS
SELECT c.oid, c.relname, c.relkind, n.nspname, format('%I.%I', n.nspname, c.relname) AS name
FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname !~ '^pg_(toast|temp)';

-- The text of a whole row keeps the scale of NUMERIC, the microseconds of timestamps, and NULL apart from ''.
SELECT format(
  $q$SELECT 'table', %L, count(*), encode(sha256(convert_to(coalesce(string_agg(h, '' ORDER BY h COLLATE "C"), ''), 'UTF8')), 'hex')
     FROM (SELECT encode(sha256(convert_to(t::text, 'UTF8')), 'hex') AS h FROM ONLY %s t) rows$q$, name, name)
FROM pg_temp.scope WHERE relkind = 'r' ORDER BY name COLLATE "C" \gexec

SELECT format(
  $q$SELECT 'sum', %L, encode(sha256(convert_to(coalesce(sum(%I)::text, 'NULL'), 'UTF8')), 'hex') FROM ONLY %s$q$,
  s.name || '.' || a.attname, a.attname, s.name)
FROM pg_temp.scope s JOIN pg_catalog.pg_attribute a ON a.attrelid = s.oid AND a.attnum > 0 AND NOT a.attisdropped
WHERE s.relkind = 'r' AND a.atttypid = 'numeric'::regtype ORDER BY s.name COLLATE "C", a.attnum \gexec

SELECT format($q$SELECT 'sequence', %L, encode(sha256(convert_to(s::text || %L, 'UTF8')), 'hex') FROM (SELECT last_value, is_called FROM %s) s$q$,
  c.name, concat_ws('|', format_type(q.seqtypid, NULL), q.seqstart, q.seqincrement, q.seqmin, q.seqmax, q.seqcache, q.seqcycle), c.name)
FROM pg_temp.scope c JOIN pg_catalog.pg_sequence q ON q.seqrelid = c.oid ORDER BY c.name COLLATE "C" \gexec

-- PostgreSQL does not print a rule, an index or a view the same way after one dump and restore: brackets, text
-- casts and automatic aliases move, e.g. (ARRAY['A'::varchar])::text[] becomes ARRAY[('A'::varchar)::text].
-- Those are left out for these three kinds only: a change limited to brackets there would not be seen.
SELECT kind, name, encode(sha256(convert_to(CASE WHEN kind IN ('constraint', 'index', 'view')
  THEN regexp_replace(regexp_replace(definition, '::([a-z]+) AS \1\M', '::\1', 'g'), '::(text(\[\])?|character varying)|[()]', '', 'g')
  ELSE definition END, 'UTF8')), 'hex') FROM (
  SELECT 'columns' AS kind, s.name, string_agg(concat_ws('|', a.attname, format_type(a.atttypid, a.atttypmod), a.attnotnull,
      a.attidentity, a.attgenerated, pg_get_expr(d.adbin, d.adrelid)), E'\n' ORDER BY a.attnum) AS definition
  FROM pg_temp.scope s JOIN pg_catalog.pg_attribute a ON a.attrelid = s.oid AND a.attnum > 0 AND NOT a.attisdropped
  LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
  WHERE s.relkind IN ('r', 'v', 'm') GROUP BY s.name
  UNION ALL
  SELECT 'constraint', s.name || '.' || c.conname, concat_ws('|', pg_get_constraintdef(c.oid), c.convalidated)
  FROM pg_temp.scope s JOIN pg_catalog.pg_constraint c ON c.conrelid = s.oid
  UNION ALL
  SELECT 'index', s.name, concat_ws('|', pg_get_indexdef(s.oid), i.indisvalid)
  FROM pg_temp.scope s JOIN pg_catalog.pg_index i ON i.indexrelid = s.oid
  UNION ALL
  SELECT 'view', s.name, pg_get_viewdef(s.oid) FROM pg_temp.scope s WHERE s.relkind IN ('v', 'm')
  UNION ALL
  SELECT 'trigger', s.name || '.' || t.tgname, concat_ws('|', pg_get_triggerdef(t.oid), t.tgenabled)
  FROM pg_temp.scope s JOIN pg_catalog.pg_trigger t ON t.tgrelid = s.oid WHERE NOT t.tgisinternal
  UNION ALL
  SELECT 'function', p.oid::regprocedure::text, pg_get_functiondef(p.oid)
  FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND p.prokind IN ('f', 'p')
    AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
  UNION ALL
  SELECT 'extension', extname, extversion FROM pg_catalog.pg_extension
) objects ORDER BY kind, name COLLATE "C";
