-- supabase/migrations/20261128000001_garde_date_effet_et_valeur.sql
-- ═══════════════════════════════════════════════════════════════════════════
--  GARDE SERVEUR SUR LA DATE D'EFFET (D1) ET SUR LA VALEUR BASSE (V2)
--
--  Décisions du fondateur :
--    · D1 — refuser une date d'effet ANTÉRIEURE À AUJOURD'HUI, dans le fuseau
--      de l'entreprise ; refuser si ce fuseau est absent ou vide.
--    · V2  — refuser une valeur strictement inférieure à 1 h (les seuils
--      d'heures seulement ; l'activation 0/1 garde sa règle propre).
--
--  POURQUOI CES GARDES, MESURÉES SUR PGLITE AVANT ÉCRITURE :
--    · `date_effet = '2020-01-01'` … ACCEPTÉE. Une règle pouvait être
--      antidatée de six ans en silence.
--    · `valeur = 1` … ACCEPTÉE. Un « 4 » tapé au lieu de « 40 » passait, et
--      mettait quarante semaines en dépassement d'un coup.
--
--  ⚠️ CE QUE CETTE GARDE NE FAIT PAS — et qu'il ne faut pas lui prêter :
--  elle ne garantit PAS la convention des 04:00. La RPC ne calcule pas de
--  date d'effet ; elle reçoit celle qu'on lui donne. Un appelant qui envoie
--  LE LUNDI COURANT un lundi à 09:00 est ACCEPTÉ, alors que la règle B0-a
--  (côté écran) donnerait le lundi SUIVANT. Cette garde refuse le passé,
--  pas le passé proche. La justesse de la date reste la responsabilité de
--  `dateEffetAuLundi`, côté client.
--
--  ⚠️ AUCUN REPLI SILENCIEUX SUR LE FUSEAU : une entreprise sans fuseau voit
--  ses écritures REFUSÉES. C'est voulu. Avant de déployer, vérifier qu'aucune
--  entreprise active n'a `timezone` NULL ou vide — sinon elle perd la
--  possibilité de régler un seuil tant que ce champ n'est pas renseigné.
--
--  ⚠️ UNE SEULE FONCTION ÉCRIT : `encheck_regle_ecrire`. Les deux migrations
--  antérieures (20261123000002 L352, 20261124000001 L286) portent la MÊME
--  fonction, remplacée par `create or replace` ; elles ne créent pas de
--  second chemin d'écriture. Rien d'autre à garder.
--
--  Aucune valeur enregistrée, aucune donnée déplacée, aucun montant touché.
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function public.encheck_regle_ecrire(
  p_entreprise uuid,
  p_employe uuid,
  p_cle text,
  p_valeur numeric,
  p_date_effet date default current_date,
  p_verrouille boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_admin uuid := public.current_admin_id();
  v_precedent uuid;
  v_plafond numeric;
  v_nouvel_id uuid;
  v_avant numeric;
  v_entreprise numeric;
  v_evenement text;
  v_contenu text;
  v_emp record;
  v_fuseau text;
  v_aujourdhui date;
begin
  if not public.admin_has_access_to_enterprise(p_entreprise) then
    raise exception 'acces refuse a cette entreprise' using errcode = '42501';
  end if;

  -- ═════════════════════════════════════════════════════════════════════════
  --  D1 — LA DATE D'EFFET NE PEUT PAS ÊTRE ANTÉRIEURE À AUJOURD'HUI
  --
  --  « Aujourd'hui » se lit DANS LE FUSEAU DE L'ENTREPRISE : à 23:30 UTC, il
  --  est déjà demain à Porto-Novo. Comparer à `current_date` (UTC) refuserait
  --  une date que l'entreprise considère comme aujourd'hui.
  --
  --  Le fuseau est lu par `EXECUTE` avec `to_jsonb`, comme le fait déjà
  --  `encheck_grille_au_jour` (20261016000001) : si la colonne n'existe pas
  --  dans cet environnement, on ne casse pas — on refuse, faute de pouvoir
  --  dater.
  -- ═════════════════════════════════════════════════════════════════════════
  begin
    execute 'select to_jsonb(e.timezone) #>> ''{}'' from public.enterprises e where e.id = $1'
      into v_fuseau using p_entreprise;
  exception when others then
    v_fuseau := null;
  end;

  if v_fuseau is null or btrim(v_fuseau) = '' then
    raise exception 'date d''effet : le fuseau de l''entreprise est absent — ecriture refusee'
      using errcode = '22023';
  end if;

  --  Fuseau inconnu : `AT TIME ZONE` lèverait une erreur cryptique. On refuse
  --  explicitement, avec le nom fautif.
  begin
    v_aujourdhui := (now() at time zone v_fuseau)::date;
  exception when others then
    raise exception 'date d''effet : fuseau inconnu « % » — ecriture refusee', v_fuseau
      using errcode = '22023';
  end;

  if p_date_effet is null then
    raise exception 'date d''effet absente — ecriture refusee' using errcode = '22023';
  end if;

  if p_date_effet < v_aujourdhui then
    raise exception
      'date d''effet % anterieure a aujourd''hui (%) dans le fuseau % : une regle ne s''applique pas au passe',
      p_date_effet, v_aujourdhui, v_fuseau
      using errcode = '22023';
  end if;

  -- ═════════════════════════════════════════════════════════════════════════
  --  V2 — LES SEUILS D'HEURES ONT UN PLANCHER DE 1 H
  --
  --  ⚠️ L'ACTIVATION N'EST PAS UN NOMBRE D'HEURES : 0 y est légitime
  --  (« désactivée »), et sa règle est contrôlée séparément, comme avant.
  -- ═════════════════════════════════════════════════════════════════════════
  if p_cle = 'alerte_hebdo_activee' then
    if coalesce(p_valeur, -1) not in (0, 1) then
      raise exception 'l''activation de l''alerte vaut 0 ou 1, pas %', p_valeur using errcode = '22023';
    end if;
    if p_employe is not null then
      raise exception 'l''activation de l''alerte est une decision d''entreprise : elle ne se personnalise pas'
        using errcode = '22023';
    end if;
    if coalesce(p_verrouille, false) then
      raise exception 'le verrou ne s''applique qu''a une valeur personnelle' using errcode = '22023';
    end if;
  elsif p_valeur is not null and p_valeur <= 0 then
    raise exception 'valeur invalide : une valeur nulle ou negative ne regle rien' using errcode = '22023';
  elsif p_valeur is not null and p_valeur < 1 then
    --  V2 : sous 1 h, c'est une erreur de saisie, pas un seuil. Le message
    --  nomme la valeur reçue pour que l'écran puisse la montrer.
    raise exception 'seuil trop bas : % h — le minimum est 1 h', p_valeur using errcode = '22023';
  end if;

  if p_employe is not null then
    if p_cle not in ('repos_minimum_heures', 'alerte_hebdo_heures', 'alerte_hebdo_niveau2_heures') then
      raise exception 'la cle % ne se personnalise pas par employe', p_cle using errcode = '22023';
    end if;
    select * into v_emp from public.employees e where e.id = p_employe and e.enterprise_id = p_entreprise;
    if v_emp.id is null then
      raise exception 'employe hors de cette entreprise' using errcode = '22023';
    end if;
  end if;

  if p_cle = 'repos_minimum_heures' and p_valeur is not null and p_valeur > 24 then
    raise exception 'repos minimum : 24 h au plus' using errcode = '22023';
  end if;

  if p_cle in ('alerte_hebdo_heures', 'alerte_hebdo_niveau2_heures') and p_valeur is not null and p_valeur > 168 then
    raise exception 'seuil hebdomadaire : 168 h au plus (une semaine)' using errcode = '22023';
  end if;

  --  ── Ce qui s'appliquait AVANT l'écriture ────────────────────────────────
  v_entreprise := public.encheck_regles_tt_valeur(p_entreprise, null, p_cle, p_date_effet);
  v_avant := case
    when p_employe is null then v_entreprise
    else public.encheck_regles_tt_valeur(p_entreprise, p_employe, p_cle, p_date_effet)
  end;

  select r.id into v_precedent
  from public.encheck_regles_temps_travail r
  where r.entreprise_id = p_entreprise
    and r.cle = p_cle
    and r.employe_id is not distinct from p_employe
  order by r.date_effet desc, r.maj_le desc, r.id desc
  limit 1;

  insert into public.encheck_regles_temps_travail
    (cle, entreprise_id, employe_id, valeur, date_effet, verrouille, maj_par, remplace_id)
  values
    (p_cle, p_entreprise, p_employe, p_valeur, p_date_effet, coalesce(p_verrouille, false), v_admin, v_precedent)
  returning id into v_nouvel_id;

  --  ── Le devoir d'informer ────────────────────────────────────────────────
  if p_employe is not null then
    v_evenement := case
      when p_valeur is null then 'valeur_personnelle_retiree'
      when coalesce(p_verrouille, false) then 'valeur_personnelle_verrouillee'
      else 'valeur_personnelle_posee'
    end;

    v_contenu := public.encheck_informations_phrase(
      p_cle, v_evenement, v_avant, p_valeur, p_entreprise, p_date_effet
    );

    insert into public.encheck_informations_regle
      (entreprise_id, employe_id, cle, evenement, avant_valeur, apres_valeur, date_effet, contenu, regle_id, cree_par)
    values
      (p_entreprise, p_employe, p_cle, v_evenement, v_avant, p_valeur, p_date_effet, v_contenu, v_nouvel_id, v_admin);
  else
    select e.id into v_emp
    from public.employees e
    where e.enterprise_id = p_entreprise
      and e.is_active is not false
      and public.encheck_regles_tt_personnelle_verrouillee(p_entreprise, e.id, p_cle, p_date_effet);

    if v_emp.id is not null then
      for v_emp in
        select e.id from public.employees e
        where e.enterprise_id = p_entreprise
          and e.is_active is not false
          and public.encheck_regles_tt_personnelle_verrouillee(p_entreprise, e.id, p_cle, p_date_effet)
      loop
        v_contenu := public.encheck_informations_phrase(
          p_cle, 'entreprise_change_sous_verrou',
          public.encheck_regles_tt_valeur(p_entreprise, v_emp.id, p_cle, p_date_effet),
          null, p_valeur, p_date_effet
        );
        insert into public.encheck_informations_regle
          (entreprise_id, employe_id, cle, evenement, avant_valeur, apres_valeur, date_effet, contenu, regle_id, cree_par)
        values
          (p_entreprise, v_emp.id, p_cle, 'entreprise_change_sous_verrou',
           public.encheck_regles_tt_valeur(p_entreprise, v_emp.id, p_cle, p_date_effet),
           null, p_valeur, p_date_effet, v_contenu, v_nouvel_id, v_admin);
      end loop;
    end if;
  end if;

  return v_nouvel_id;
end;
$$;

--  La RPC reste appelable par le même rôle qu'avant : `create or replace`
--  conserve les droits, mais on les réaffirme pour que la migration soit
--  lisible seule.
grant execute on function public.encheck_regle_ecrire(uuid, uuid, text, numeric, date, boolean)
  to authenticated;

comment on function public.encheck_regle_ecrire(uuid, uuid, text, numeric, date, boolean) is
  'Ecrit une regle versionnee. Garde D1 : date_effet >= aujourd''hui dans le fuseau de l''entreprise, refus si le fuseau est absent ou inconnu. Garde V2 : valeur d''heures >= 1. NE GARANTIT PAS la convention des 04:00 : un appelant envoyant le lundi courant a 09:00 est accepte.';
