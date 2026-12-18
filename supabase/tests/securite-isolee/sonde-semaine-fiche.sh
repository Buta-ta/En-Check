#!/bin/bash
# Sonde D6 reproductible : objets des migrations semaine_* et fiche_horaire_lecture.
# Aucune donnée réelle : UUID et e-mails fictifs. Base PostgreSQL jetable (cluster neuf).
#
# Prérequis : PostgreSQL avec initdb/pg_ctl/psql (ex. paquet pgserver : son dossier pginstall/bin).
# Variables (toutes facultatives) :
#   D6_REF      racine d'un export figé : mkdir /tmp/ref && git archive <sha> | tar -x -C /tmp/ref
#               (défaut : dépôt courant ; doit contenir supabase/migrations/)
#   D6_PGBIN    dossier bin de PostgreSQL (défaut : $(pg_config --bindir) ou PATH)
#   D6_PORT     port TCP unix-socket (défaut 55440)
#   D6_DATA     dossier de données jetable (défaut : mktemp)
#   D6_BASE     "none" (boot.sql seul, défaut) ou "squelette" (+ outils-sql/squelette-supabase-local.sql)
#   D6_OUT      dossier de sortie (défaut : ./resultats/sonde-<base>/)
# NE PROUVE PAS Supabase Auth/RLS réelles : auth.jwt()/auth.uid() sont simulés.
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../../.." && pwd)"
REF="${D6_REF:-$REPO}"
BASE="${D6_BASE:-none}"
PORT="${D6_PORT:-55440}"
PGBIN="${D6_PGBIN:-$(pg_config --bindir 2>/dev/null || dirname "$(command -v initdb)")}"
OUT="${D6_OUT:-$HERE/resultats/sonde-$BASE}"
mkdir -p "$OUT"
DATA_CREE=""
if [ -z "${D6_DATA:-}" ]; then DATA="$(mktemp -d /tmp/d6-pg-XXXX)"; DATA_CREE=1; else DATA="$D6_DATA"; fi
if (exec 3<>/dev/tcp/127.0.0.1/"$PORT") 2>/dev/null; then echo "port $PORT déjà occupé : D6_PORT=<autre>"; exit 1; fi
P() { "$PGBIN/psql" -X -q -h /tmp -p "$PORT" -U postgres -d postgres "$@"; }

"$PGBIN/initdb" -D "$DATA" -U postgres -A trust >/dev/null 2>&1 || { echo "initdb KO (D6_PGBIN=$PGBIN)"; exit 1; }
"$PGBIN/pg_ctl" -D "$DATA" -o "-k /tmp -p $PORT -c listen_addresses=''" -l "$DATA/pg.log" -w start >/dev/null || exit 1
nettoyage() { "$PGBIN/pg_ctl" -D "$DATA" -m fast stop >/dev/null 2>&1; [ -n "$DATA_CREE" ] && rm -rf "$DATA"; }
trap nettoyage EXIT

P -v ON_ERROR_STOP=1 -f "$HERE/boot.sql" >/dev/null || { echo "boot KO"; exit 1; }
if [ "$BASE" = "squelette" ]; then
  P -v ON_ERROR_STOP=1 -f "$REPO/supabase/outils-sql/squelette-supabase-local.sql" >/dev/null || { echo "squelette KO"; exit 1; }
fi

# 1. Rejeu migration par migration (même règle que rejeu_propre.sh)
: > "$OUT/rejeu.txt"
for f in $(ls "$REF"/supabase/migrations/*.sql | sort); do
  if P -v ON_ERROR_STOP=1 -f "$f" >/dev/null 2>"$DATA/err.txt"; then echo "OK $(basename "$f")" >> "$OUT/rejeu.txt"
  else echo "KO $(basename "$f") :: $(grep -m1 ERROR "$DATA/err.txt" | sed 's/^psql:[^ ]* //' | cut -c1-200)" >> "$OUT/rejeu.txt"; fi
done
echo "migrations OK: $(grep -c ^OK "$OUT/rejeu.txt") / KO: $(grep -c ^KO "$OUT/rejeu.txt")" | tee "$OUT/resume.txt"

# 2. Définitions et prérequis (référence qualifiée public.X contrôlée dans le catalogue)
P -A -t -F ' | ' -c "
select p.proname, pg_get_functiondef(p.oid)
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and (p.proname like 'encheck\\_semaine\\_%' or p.proname like 'encheck\\_fiche\\_horaire%')
 order by 1" > "$OUT/definitions-brutes.txt"
P -A -t -F ' | ' -c "
with f as (select p.proname, pg_get_functiondef(p.oid) d from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and (p.proname like 'encheck\\_semaine\\_%' or p.proname like 'encheck\\_fiche\\_horaire%')),
r as (select f.proname fn, m[1] ref from f, regexp_matches(f.d, 'public\\.([a-z_][a-z0-9_]*)', 'g') m where m[1] <> f.proname)
select distinct fn, ref, case
  when exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=ref) then 'fonction présente'
  when exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=ref) then 'relation présente'
  else 'ABSENT' end
from r order by 1,2" > "$OUT/prerequis.txt"

# 3. Scénarios d'appel en rôle authenticated (données fictives), une instruction par transaction
cat > "$DATA/scenarios.sql" <<'SQL'
set role authenticated;
set app.jwt_email = 'admin.fictif@test.local';
set request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated","email":"admin.fictif@test.local"}';
\echo S1 encheck_fiche_horaire_lire
select public.encheck_fiche_horaire_lire('aaaaaaaa-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000002');
\echo S2 encheck_semaine_prototype_ecrire
select public.encheck_semaine_prototype_ecrire('aaaaaaaa-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000002','2027-01-04','semaine','herite',null,1,null);
\echo S3 encheck_semaine_reprendre_general
select public.encheck_semaine_reprendre_general('aaaaaaaa-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000002','2027-01-04',1);
\echo S4 encheck_semaine_pause_session_salarie
select public.encheck_semaine_pause_session_salarie('jeton-fictif');
\echo S5 encheck_semaine_pause_session_borne
select public.encheck_semaine_pause_session_borne('jeton-fictif','bbbbbbbb-0000-0000-0000-000000000002');
SQL
# S2b/S3b : même appel par le rôle propriétaire (postgres) pour atteindre le corps (privilège EXECUTE retiré à authenticated)
cat >> "$DATA/scenarios.sql" <<'SQL'
reset role;
\echo S2b encheck_semaine_prototype_ecrire comme propriétaire
select public.encheck_semaine_prototype_ecrire('aaaaaaaa-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000002','2027-01-04','semaine','herite',null,1,null);
\echo S3b encheck_semaine_reprendre_general comme propriétaire
select public.encheck_semaine_reprendre_general('aaaaaaaa-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000002','2027-01-04',1);
SQL
P -v ON_ERROR_STOP=0 -f "$DATA/scenarios.sql" > "$OUT/scenarios.txt" 2>&1
grep -E "^S[0-9]|ERROR" "$OUT/scenarios.txt" | sed 's/^psql:[^ ]* //' > "$OUT/scenarios-erreurs.txt"
echo "sortie : $OUT"
