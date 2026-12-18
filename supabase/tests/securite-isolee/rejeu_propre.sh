#!/bin/bash
# Rejeu reproductible des migrations d'un commit sur un PostgreSQL NEUF.
# Usage : rejeu_propre.sh <racine_du_depot_figé> <PGBIN>
#   Snapshot : git archive <sha> | tar -x -C /tmp/ref
# NE PROUVE PAS Supabase Auth ni RLS réelles : auth.uid() est simulé par boot.sql.
set -u
REF="$1"; PGBIN="$2"
DATA=$(mktemp -d /tmp/pgdata-XXXX); PORT=55432
"$PGBIN/initdb" -D "$DATA" -U postgres -A trust >/dev/null 2>&1
"$PGBIN/pg_ctl" -D "$DATA" -o "-k /tmp -p $PORT -c listen_addresses=''" -l "$DATA/pg.log" -w start >/dev/null
P="$PGBIN/psql -X -q -h /tmp -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1"
inventaire() {
  echo "  tables public      : $($P -tA -c "select count(*) from pg_tables where schemaname='public'")"
  echo "  fonctions public   : $($P -tA -c "select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'")"
  echo "  schémas utilisateur: $($P -tA -c "select string_agg(nspname, ', ' order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname <> 'information_schema'")"
  echo "  extensions         : $($P -tA -c "select string_agg(extname, ', ') from pg_extension")"
}
echo "== État AVANT bootstrap (cluster neuf) =="; inventaire
$P -f "$(dirname "$0")/boot.sql" >/dev/null 2>&1 && echo "bootstrap: ok"
echo "== État APRÈS bootstrap =="; inventaire
ok=0; ko=0
for f in $(ls "$REF"/supabase/migrations/*.sql | sort); do
  if $P -f "$f" >/dev/null 2>"$DATA/err.txt"; then ok=$((ok+1));
  else ko=$((ko+1)); echo "KO $(basename "$f") :: $(grep -m1 ERROR "$DATA/err.txt" | cut -c1-200)"; fi
done
echo "== État APRÈS migrations =="; inventaire
echo "migrations: $((ok+ko)) | réussies: $ok | en échec: $ko"
"$PGBIN/pg_ctl" -D "$DATA" -m fast stop >/dev/null
rm -rf "$DATA"
