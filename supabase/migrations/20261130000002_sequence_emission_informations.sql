-- 🔢 UN ORDRE D'ÉMISSION RÉEL POUR LES INFORMATIONS (faille n°8)
--
-- LE DÉFAUT MESURÉ
--   `encheck_informations_regle` triait par `emis_le desc, i.id desc`.
--   Or `emis_le` vaut `now()`, qui est CONSTANT à l'intérieur d'une
--   transaction et n'a qu'une résolution de l'ordre de la milliseconde.
--   Deux écritures rapprochées partagent donc le MÊME `emis_le`, et le
--   départage tombe sur `id` — un UUID tiré au hasard, sans aucun rapport
--   avec l'ordre des faits.
--
--   Mesures faites avant ce fichier, sans aucune de mes migrations :
--     300 séquences d'écritures réelles ......... ordre faux  8,0 %
--     400 paires, tri exact de la fonction ....... dernière ligne fausse 31,0 %
--     après remplacement par `clock_timestamp()` . encore faux 44 %
--
--   Ce n'est pas un défaut de test : `informations()` expose cet ordre et
--   l'écran affiche `infos[0]` comme « la dernière information ». Sur deux
--   écritures rapprochées, il peut montrer « valeur posée » là où la valeur
--   vient d'être RETIRÉE — le contraire de ce que la trace doit dire.
--
-- CE QUE CE FICHIER FAIT
--   Il ajoute `seq_emission`, une suite MONOTONE, et trie dessus. La suite
--   suit l'ordre réel des insertions, indépendamment de l'horloge et des UUID.
--
-- ⚠️ L'ORDRE DU PASSÉ N'EST PAS RECONSTITUÉ, ET NE PEUT PAS L'ÊTRE.
--   Les lignes déjà en base n'ont laissé aucune trace de leur ordre relatif
--   quand elles partageaient un `emis_le` : l'information est perdue. Le
--   `default nextval(...)` leur attribue donc l'ordre de l'ajout de la
--   colonne, pas celui des faits. On corrige le futur, pas le passé, et on
--   le dit ici plutôt que de laisser croire à une réparation rétroactive.
--
-- ⚠️ POURQUOI `nextval` ET NON `clock_timestamp()`.
--   `clock_timestamp()` a été mesuré : l'horloge du moteur testé avance par
--   pas de 1 ms, deux insertions consécutives retombent donc souvent sur la
--   même valeur (311 fois sur 400 dans ma mesure). Une horloge n'est pas une
--   séquence. `bigserial` en est une.

--  La suite. `bigserial` crée la séquence et le défaut d'un coup.
alter table public.encheck_informations_regle
  add column if not exists seq_emission bigserial;

--  L'index qui sert le tri réel : destinataire, puis ordre d'émission.
--  L'ancien index (`…_destinataire_idx`) reste : il sert la policy et les
--  lectures par entreprise. On n'en supprime aucun sans mesure.
create index if not exists encheck_informations_regle_seq_idx
  on public.encheck_informations_regle (entreprise_id, employe_id, seq_emission desc);

--  ═════════════════════════════════════════════════════════════════════════
--  Les deux fonctions de lecture, réécrites sur `seq_emission`.
--  Le reste de leur corps est repris À L'IDENTIQUE : on ne change QUE la clé
--  de tri, pour que la contre-épreuve porte sur une seule variable.
--  ═════════════════════════════════════════════════════════════════════════

--  1) `encheck_informations_regle` — la vue administrateur (une personne,
--     pour une entreprise donnée).
create or replace function public.encheck_informations_regle(
  p_entreprise uuid,
  p_employe uuid
)
returns table (
  id uuid,
  cle text,
  evenement text,
  contenu text,
  valeur_avant numeric,
  valeur_apres numeric,
  valeur_entreprise numeric,
  date_effet date,
  emis_le timestamptz,
  emis_par uuid,
  consulte_le timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.admin_has_access_to_enterprise(p_entreprise) then
    raise exception 'acces refuse a cette entreprise' using errcode = '42501';
  end if;

  return query
    select i.id, i.cle, i.evenement, i.contenu,
           i.valeur_avant, i.valeur_apres, i.valeur_entreprise,
           i.date_effet, i.emis_le, i.emis_par, i.consulte_le
    from public.encheck_informations_regle i
    where i.entreprise_id = p_entreprise
      and i.employe_id = p_employe
    --  L'ORDRE DES FAITS, pas celui du hasard.
    order by i.seq_emission desc;
end;
$$;

--  2) `encheck_informations_employe` — la vue du salarié lui-même, qui garde
--     sa priorité « non consultées d'abord ».
create or replace function public.encheck_informations_employe()
returns table (
  id uuid,
  cle text,
  evenement text,
  contenu text,
  valeur_avant numeric,
  valeur_apres numeric,
  valeur_entreprise numeric,
  date_effet date,
  emis_le timestamptz,
  consulte_le timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  --  ⚠️ `encheck_employe_courant()` et NON `auth.uid()` : c'est la fonction
  --  que la version d'origine (`20261124000003`) appelle. La première
  --  rédaction de ce fichier l'avait remplacée par une sous-requête — une
  --  réécriture silencieuse qui n'avait rien à faire dans une migration
  --  censée ne changer QUE la clé de tri.
  v_employe uuid := public.encheck_employe_courant();
begin
  if v_employe is null then
    raise exception 'aucune fiche employe pour ce compte' using errcode = '42501';
  end if;

  return query
    select i.id, i.cle, i.evenement, i.contenu,
           i.valeur_avant, i.valeur_apres, i.valeur_entreprise,
           i.date_effet, i.emis_le, i.consulte_le
    from public.encheck_informations_regle i
    where i.employe_id = v_employe
    --  Les non-consultées d'abord : on lit ce qu'on n'a pas lu. Puis l'ordre
    --  réel des faits.
    order by i.consulte_le nulls first, i.seq_emission desc;
end;
$$;

comment on column public.encheck_informations_regle.seq_emission is
  'Ordre d''émission monotone (faille n°8). `emis_le` seul ne trie pas : il est constant dans une transaction et le départage par UUID est aléatoire. Les lignes antérieures à cette colonne portent l''ordre de leur migration, pas celui des faits — non reconstituable.';
