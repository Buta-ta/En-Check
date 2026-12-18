#!/bin/bash
# Rejeu reproductible des migrations d'un commit sur un PostgreSQL NEUF.
# Usage : rejeu_propre.sh <racine_du_depot_figé> <PGBIN>
#   <PGBIN> : dossier bin de PostgreSQL (initdb, pg_ctl, psql).
#   Obtenir le snapshot : git archive <sha> | tar -x -C /tmp/ref
# Ce test NE prouve PAS Supabase Auth ni RLS réelles : auth.uid() est simulé (boot.sql).
set -u
REF="$1"; PGBIN="$2"
DATA=$(mktemp -d /tmp/pgdata-XXXX); PORT=55432
"$PGBIN/initdb" -D "$DATA" -U postgres -A trust >/dev/null 2>&1
"$PGBIN/pg_ctl" -D "$DATA" -o "-k /tmp -p $PORT -c listen_addresses=''" -l "$DATA/pg.log" -w start >/dev/null
P="$PGBIN/psql -X -q -h /tmp -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1"
$P -f "$(dirname "$0")/boot.sql" >/dev/null 2>&1 && echo "bootstrap: ok"
ok=0; ko=0
for f in $(ls "$REF"/supabase/migrations/*.sql | sort); do
  if $P -f "$f" >/dev/null 2>"$DATA/err.txt"; then ok=$((ok+1));
  else ko=$((ko+1)); echo "KO $(basename "$f") :: $(grep -m1 ERROR "$DATA/err.txt" | cut -c1-200)"; fi
done
echo "migrations: $((ok+ko)) | réussies: $ok | en échec: $ko"
"$PGBIN/pg_ctl" -D "$DATA" -m fast stop >/dev/null
rm -rf "$DATA"
