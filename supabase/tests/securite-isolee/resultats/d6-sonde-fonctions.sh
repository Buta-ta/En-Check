#!/bin/bash
# Preuve d'exécution : chaque fonction créée est appelée (args NULL) ; on relève l'erreur réelle.
# Configuration (facultative) : D6_REF (export git archive figé, défaut /tmp/ref),
# D6_PGBIN (dossier bin PostgreSQL), D6_PORT (défaut 55437). Dépôt : détecté depuis ce fichier.
set -u
HERE="$(cd "$(dirname "$0")/.." && pwd)"
REF="${D6_REF:-/tmp/ref}"
PGBIN="${D6_PGBIN:-$(pg_config --bindir 2>/dev/null || dirname "$(command -v initdb)")}"
DATA=$(mktemp -d /tmp/pgd6d-XXXX); PORT="${D6_PORT:-55437}"
$PGBIN/initdb -D $DATA -U postgres -A trust >/dev/null 2>&1
$PGBIN/pg_ctl -D $DATA -o "-k /tmp -p $PORT -c listen_addresses=''" -l $DATA/pg.log -w start >/dev/null
P="$PGBIN/psql -X -q -h /tmp -p $PORT -U postgres -d postgres"
$P -v ON_ERROR_STOP=1 -f "$HERE/boot.sql" >/dev/null 2>&1
for f in $(ls $REF/supabase/migrations/*.sql | sort); do $P -v ON_ERROR_STOP=1 -f $f >/dev/null 2>&1 || true; done
$P -v ON_ERROR_STOP=0 <<'SQL' 2>&1 | grep -E "^NOTICE:  (APPEL|ERR|TOTAL) " | sed 's/^NOTICE:  //'
do $$
declare r record; v_sql text; v_msg text; v_n int := 0; v_ok int := 0; v_err int := 0;
begin
  for r in
    select p.proname, p.pronargs
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.prolang=(select oid from pg_language where lanname='plpgsql')
     order by p.proname
  loop
    v_n := v_n + 1;
    v_sql := format('select public.%I(%s)', r.proname,
      nullif(array_to_string(array_fill('NULL'::text, array[r.pronargs]), ','), ''));
    begin
      execute v_sql;
      v_ok := v_ok + 1;
      raise notice 'APPEL OK % (%)', r.proname, r.pronargs;
    exception when others then
      v_err := v_err + 1;
      v_msg := sqlerrm;
      raise notice 'ERR % :: %', r.proname, v_msg;
    end;
  end loop;
  raise notice 'TOTAL % fonctions : % sans erreur, % avec erreur', v_n, v_ok, v_err;
end $$;
SQL
$PGBIN/pg_ctl -D $DATA -m fast stop >/dev/null; rm -rf $DATA
