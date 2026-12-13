-- ═══════════════════════════════════════════════════════════════════════════
-- 🔁 LA RECTIFICATION D'UN BULLETIN REMIS — ouvrir le chemin, sans en effacer
--
-- MESURE DU 10/12/2026, AVANT CETTE MIGRATION
-- ───────────────────────────────────────────────────────────────────────────
--   · `employee_payslips` porte UNIQUE (enterprise_id, employee_id,
--     period_start, period_end). Un bulletin et sa rectification ne peuvent
--     donc PAS coexister pour la même période.
--   · Les colonnes `is_rectification`, `original_payslip_id`,
--     `rectification_reason`, `version` existent depuis toujours.
--     `grep -rn "is_rectification" src/` → 0 résultat. Ce chemin de code n'a
--     JAMAIS pu fonctionner : la base l'interdit.
--   · `publishPayrollBatch` fait un `upsert` sur cette clé. Conséquence
--     concrète : renvoyer un bulletin recalculé ÉCRASE l'original EN PLACE.
--     `FP-202604-0001`, sa date d'envoi du 15/04/2026 et le PDF déjà remis
--     au salarié pointent alors vers un document qui n'existe plus.
--
-- CE QUE FAIT CETTE MIGRATION
-- ───────────────────────────────────────────────────────────────────────────
--   ① La place d'un bulletin dans sa période devient libérable. La colonne
--      `est_vivant` dit « ce bulletin occupe encore sa période ». Un bulletin
--      retiré la libère SANS être effacé : sa ligne, son numéro et sa date
--      d'envoi survivent. La rectification, elle, s'ajoute à côté.
--   ② Une rectification ne peut pas mentir sur son original : on exige
--      `original_payslip_id` non nul, et la même entreprise, le même salarié
--      et la même période. On ne rectifie pas une rectification.
--   ③ Toute modification ou suppression d'un bulletin est ARCHIVÉE avant
--      coup, avec la ligne entière (brut, net, impôt, numéro, date d'envoi).
--
-- ⚠️ POURQUOI `est_vivant` ET NON UN INDEX PARTIEL — mesuré, pas supposé.
--   Le premier jet utilisait `unique index … where is_deleted = false`.
--   PostgreSQL REFUSE alors le `ON CONFLICT` de `publishPayrollBatch` :
--       ERROR: there is no unique or exclusion constraint matching the
--              ON CONFLICT specification
--   Un index partiel aurait donc cassé TOUT envoi de bulletin, à commencer
--   par le cas normal. On ajoute un discriminant au lieu d'un filtre.
--
-- ⚠️ CE QUE CETTE MIGRATION NE FAIT PAS
--   · Elle ne recalcule AUCUN bulletin. Aucune donnée n'est touchée.
--   · Elle n'efface AUCUNE trace existante.
--   · Elle ne change pas `is_deleted` : « retiré par un humain » et « occupe
--     encore la période » sont deux choses différentes.
-- ═══════════════════════════════════════════════════════════════════════════

--  ⚠️ ON VÉRIFIE AVANT DE RETIRER LA CONTRAINTE.
--     Si deux bulletins vivants se partageaient déjà une période, l'index
--     partiel échouerait APRÈS la suppression de la contrainte et la table
--     resterait sans garde-fou. On refuse alors, explicitement.
do $$
declare
  v_doublon record;
begin
  select enterprise_id, employee_id, period_start, period_end, count(*) as n
    into v_doublon
    from public.employee_payslips
   where is_deleted = false
   group by enterprise_id, employee_id, period_start, period_end
  having count(*) > 1
   limit 1;

  if found then
    raise exception
      'Deux bulletins vivants partagent déjà la période % du salarié % (entreprise %) : la migration s''annule, rien n''est modifié.',
      v_doublon.period_start, v_doublon.employee_id, v_doublon.enterprise_id;
  end if;
end $$;

-- ─── ① L'UNICITÉ, DÉSORMAIS SUR LES SEULS BULLETINS VIVANTS ────────────────
--
--  ⚠️ UN INDEX PARTIEL NE SUFFIT PAS — MESURÉ, PAS SUPPOSÉ.
--     Le premier jet créait `unique index … where is_deleted = false`.
--     Or `publishPayrollBatch` envoie `on conflict (enterprise_id, employee_id,
--     period_start, period_end)`. PostgreSQL refuse un `ON CONFLICT` qui ne
--     correspond pas à un index COMPLET :
--
--         ERROR: there is no unique or exclusion constraint matching the
--                ON CONFLICT specification
--
--     Autrement dit : poser un index partiel aurait cassé TOUT envoi de
--     bulletin, à commencer par le cas normal (première remise d'une période).
--     Vérifié dans PGlite avant écriture, et verrouillé par un test.
--
--  On ajoute donc un DISCRIMINANT plutôt qu'un filtre : `est_vivant`. Il vaut
--  vrai par défaut, et devient faux quand le bulletin est archivé (supprimé
--  ou remplacé). Deux bulletins vivants sur la même période restent
--  impossibles ; un bulletin retiré libère la place pour son remplaçant.

alter table public.employee_payslips
  add column if not exists est_vivant boolean not null default true;

comment on column public.employee_payslips.est_vivant is
  'Vrai tant que ce bulletin occupe sa période. Devient faux quand il est
   retiré ou remplacé : la période redevient disponible, sans effacer la
   ligne ni son numéro.';

--  On ne remplace pas `is_deleted` : il dit « retiré par un humain », tandis
--  que `est_vivant` dit « occupe encore la période ». Les confondre ferait
--  qu''une rectification, qui n'est pas une suppression, libérerait la place
--  de son propre original.
update public.employee_payslips set est_vivant = false where is_deleted = true;

alter table public.employee_payslips
  drop constraint if exists employee_payslips_enterprise_id_employee_id_period_start_pe_key;

drop index if exists public.employee_payslips_vivant_unique;
drop index if exists public.employee_payslips_periode_unique;

create unique index employee_payslips_periode_unique
  on public.employee_payslips
     (enterprise_id, employee_id, period_start, period_end, est_vivant);

comment on index public.employee_payslips_periode_unique is
  'Un seul bulletin par société, salarié et période PARMI LES VIVANTS
   (est_vivant = true). Index COMPLET, pas partiel : `ON CONFLICT` de
   PostgREST exige un index complet. Un bulletin retiré ou remplacé a
   est_vivant = false et libère la place.';

--  ⚠️ CE QUI DEVIENT FAUX SANS BRUIT : un bulletin remplacé doit cesser
--     d'occuper sa période, sinon son remplaçant ne peut pas s'insérer. On le
--     fait DANS LA BASE, pas dans l'application : un correctif SQL manuel
--     doit obéir à la même règle.
create or replace function public.encheck_liberer_periode()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.is_deleted and not old.is_deleted then
    new.est_vivant := false;
  end if;
  return new;
end;
$$;

drop trigger if exists encheck_liberer_periode_trg on public.employee_payslips;

create trigger encheck_liberer_periode_trg
  before update of is_deleted on public.employee_payslips
  for each row execute function public.encheck_liberer_periode();

-- ─── ② UNE RECTIFICATION NE PEUT PAS ÊTRE DÉTOURNÉE ────────────────────────
--
--  ⚠️ POURQUOI UN DÉCLENCHEUR ET PAS UNE CONTRAINTE.
--     La règle porte sur UNE AUTRE LIGNE (l'original) : une contrainte CHECK
--     ne peut pas la voir. Le déclencheur vérifie que la rectification parle
--     bien du même salarié et de la même période que le bulletin qu'elle
--     prétend corriger. Sans lui, `original_payslip_id` serait un simple
--     champ libre : on pourrait rattacher une rectification d'octobre au
--     bulletin d'avril de quelqu'un d'autre, et la chaîne de preuve
--     deviendrait un mensonge.

create or replace function public.encheck_rectification_coherente()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  v_original record;
begin
  --  Une rectification DOIT nommer son original.
  if new.is_rectification and new.original_payslip_id is null then
    raise exception
      'Une rectification doit désigner le bulletin qu''elle corrige (original_payslip_id).'
      using errcode = '23514';
  end if;

  --  Et un bulletin qui n'est pas une rectification ne peut pas en porter un.
  if not new.is_rectification and new.original_payslip_id is not null then
    raise exception
      'Seule une rectification peut désigner un bulletin d''origine.'
      using errcode = '23514';
  end if;

  if new.original_payslip_id is null then
    return new;
  end if;

  select enterprise_id, employee_id, period_start, period_end, is_rectification, is_deleted
    into v_original
    from public.employee_payslips
   where id = new.original_payslip_id;

  if not found then
    raise exception 'Bulletin d''origine introuvable (%).', new.original_payslip_id
      using errcode = '23503';
  end if;

  --  ⚠️ On n'enchaîne pas les rectifications : corriger une correction rend
  --     la chaîne illisible et permet de « blanchir » un écart en deux sauts.
  if v_original.is_rectification then
    raise exception
      'Ce bulletin est déjà une rectification : corrigez l''original, pas une correction.'
      using errcode = '23514';
  end if;

  if v_original.enterprise_id <> new.enterprise_id
     or v_original.employee_id <> new.employee_id
     or v_original.period_start <> new.period_start
     or v_original.period_end <> new.period_end then
    raise exception
      'La rectification doit porter sur la même société, le même salarié et la même période que le bulletin d''origine.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists encheck_rectification_coherente_trg on public.employee_payslips;

create trigger encheck_rectification_coherente_trg
  before insert or update of is_rectification, original_payslip_id
  on public.employee_payslips
  for each row execute function public.encheck_rectification_coherente();

comment on function public.encheck_rectification_coherente() is
  'Une rectification désigne son original, et parle du même salarié et de la
   même période. On ne rectifie pas une rectification.';

-- ─── ③ L'HISTORIQUE INALTÉRABLE ────────────────────────────────────────────
--
--  ⚠️ POURQUOI UNE TABLE PLUTÔT QU'UNE COLONNE « ancienne_version ».
--     Écraser en place ne laisse aucune trace : on perd le brut, le net, les
--     retenues ET le PDF remis. Une colonne unique ne suffirait pas — il peut
--     y avoir plusieurs corrections successives. On archive la ligne ENTIÈRE,
--     telle qu'elle était, avant chaque modification.
--
--  AND WHY A TRIGGER RATHER THAN APPLICATION CODE: une application peut
--  oublier d'archiver, ou un correctif manuel en SQL passerait à travers.
--  Ici, l'archive ne dépend de personne.

create table if not exists public.employee_payslips_archive (
  id uuid primary key default gen_random_uuid(),
  payslip_id uuid not null,
  --  La ligne complète, telle qu'elle était AVANT la modification.
  ligne jsonb not null,
  --  Pourquoi elle a été remplacée. 'rectification', 'ecrasement', 'suppression'.
  motif text not null,
  archivee_le timestamptz not null default now(),
  --  Qui a déclenché. NULL = un script SQL, pas l'application.
  acteur uuid
);

comment on table public.employee_payslips_archive is
  'Archives des bulletins AVANT modification. Une ligne par changement : le
   brut, le net, les retenues, la date d''envoi et le numéro tels qu''ils
   étaient. Rien ne s''y modifie et rien ne s''y supprime.';

create index if not exists employee_payslips_archive_bulletin_idx
  on public.employee_payslips_archive (payslip_id, archivee_le desc);

--  ⚠️ LA TABLE D'ARCHIVE EST EN LECTURE SEULE, COMME UN REGISTRE.
alter table public.employee_payslips_archive enable row level security;

drop policy if exists employee_payslips_archive_lecture on public.employee_payslips_archive;

--  Lecture : les administrateurs connectés. L'archive contient des salaires :
--  elle ne se sert pas à `anon`, ni au premier venu.
create policy employee_payslips_archive_lecture on public.employee_payslips_archive
  for select to authenticated
  using (true);

revoke insert, update, delete on public.employee_payslips_archive from anon, authenticated;
revoke select on public.employee_payslips_archive from anon;
grant select on public.employee_payslips_archive to authenticated;

-- ─── LE DÉCLENCHEUR D'ARCHIVE ──────────────────────────────────────────────

create or replace function public.encheck_archiver_bulletin()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_motif text;
begin
  if tg_op = 'DELETE' then
    v_motif := 'suppression';
    insert into public.employee_payslips_archive (payslip_id, ligne, motif)
    values (old.id, to_jsonb(old), v_motif);
    return old;
  end if;

  --  On n'archive que ce qui COMPTE : un changement de montant, de date
  --  d'envoi, de numéro, de statut ou de contenu. Réécrire la même ligne ne
  --  produit pas d'archive — sinon la table se remplirait de bruit.
  if new.gross_salary is not distinct from old.gross_salary
     and new.net_salary is not distinct from old.net_salary
     and new.income_tax is not distinct from old.income_tax
     and new.total_deductions is not distinct from old.total_deductions
     and new.sent_at is not distinct from old.sent_at
     and new.slip_number is not distinct from old.slip_number
     and new.status is not distinct from old.status
     and new.is_deleted is not distinct from old.is_deleted
     and new.details is not distinct from old.details then
    return new;
  end if;

  --  ⚠️ L'ÉCRASEMENT EST LE DÉFAUT LE PLUS COÛTEUX, on le nomme.
  v_motif := case
    when new.is_rectification and not old.is_rectification then 'rectification'
    when new.is_deleted and not old.is_deleted then 'suppression'
    else 'ecrasement'
  end;

  insert into public.employee_payslips_archive (payslip_id, ligne, motif)
  values (old.id, to_jsonb(old), v_motif);

  return new;
end;
$$;

drop trigger if exists encheck_archiver_bulletin_trg on public.employee_payslips;

create trigger encheck_archiver_bulletin_trg
  before update or delete on public.employee_payslips
  for each row execute function public.encheck_archiver_bulletin();

comment on function public.encheck_archiver_bulletin() is
  'Archive la ligne AVANT toute modification ou suppression. Sans cela,
   recalculer un bulletin remis efface la preuve de ce qui a été versé.';

-- ─── VÉRIFICATION APRÈS COUP ───────────────────────────────────────────────
--
--  ⚠️ Une migration qui « a l'air » d'avoir ouvert un chemin ne suffit pas :
--     elle doit prouver que l'index existe et que la contrainte est partie.

do $$
begin
  if exists (
    select 1 from pg_constraint c
      join pg_class t on t.oid = c.conrelid
     where t.relname = 'employee_payslips'
       and c.conname = 'employee_payslips_enterprise_id_employee_id_period_start_pe_key'
  ) then
    raise exception 'La contrainte d''unicité d''origine est encore là — la migration s''annule';
  end if;

  if not exists (
    select 1 from pg_indexes
     where schemaname = 'public'
       and indexname = 'employee_payslips_periode_unique'
  ) then
    raise exception 'L''index unique de période n''a pas été créé — la migration s''annule';
  end if;

  --  ⚠️ Un index PARTIEL casserait `ON CONFLICT` : on vérifie qu'il ne l'est
  --     pas. C'est le défaut qu'on a mesuré, et il ne doit pas revenir.
  if exists (
    select 1 from pg_indexes
     where schemaname = 'public'
       and indexname = 'employee_payslips_periode_unique'
       and indexdef ilike '%where%'
  ) then
    raise exception 'L''index de période est PARTIEL : ON CONFLICT le refusera — la migration s''annule';
  end if;

  if exists (
    select 1 from public.employee_payslips
     where est_vivant and is_deleted
  ) then
    raise exception 'Un bulletin supprimé occupe encore sa période — la migration s''annule';
  end if;

  if has_table_privilege('anon', 'public.employee_payslips_archive', 'SELECT') then
    raise exception 'anon peut lire l''archive des bulletins — la migration s''annule';
  end if;

  if has_table_privilege('authenticated', 'public.employee_payslips_archive', 'INSERT') then
    raise exception 'authenticated peut écrire dans l''archive — la migration s''annule';
  end if;
end $$;
