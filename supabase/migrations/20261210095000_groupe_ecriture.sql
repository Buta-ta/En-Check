-- ═══════════════════════════════════════════════════════════════════════════
-- 🏢 ÉCRIRE UN GROUPE — les deux seules portes, et ce qu'elles refusent
--
-- POURQUOI DES FONCTIONS ET PAS DES ÉCRITURES DIRECTES
-- ─────────────────────────────────────────────────────────────────────────
-- La migration du 10/12/2026 a fermé `encheck_groupes` en écriture : aucune
-- politique RLS d'INSERT, privilège retiré à `anon` et à `authenticated`.
-- C'était volontaire — une table de structure qu'un client peut modifier est
-- une table qu'on ne peut pas citer.
--
-- Mais il faut bien créer un groupe. On ouvre donc DEUX fonctions, pas un
-- formulaire libre :
--
--   ① `encheck_groupe_creer(nom, devise, pays)` — crée un groupe VIDE.
--      Une société ne se rattache pas à la création : il faut un second
--      geste explicite, parce que rattacher une société à un groupe change
--      qui peut lire ses salaires (voir la synthèse).
--
--   ② `encheck_groupe_rattacher(groupe, entreprise, oui/non)` — rattache ou
--      détache UNE société.
--
-- ⚠️ CE QUE CES FONCTIONS REFUSENT, ET POURQUOI
--
--   · Refus si l'appelant n'administre pas la société concernée. Rattacher
--     une société qu'on n'administre pas, c'est s'ouvrir la lecture des
--     salaires d'autrui par la bande : la synthèse exige l'accès à TOUTES
--     les sociétés, donc ajouter une société à un groupe dont on est membre
--     revient à s'y donner accès. Ce serait une escalade de privilège.
--
--   · Refus si la société est déjà dans un AUTRE groupe : l'écraser en
--     silence déplacerait ses bulletins de reporting sans que personne ne
--     l'ait décidé. On exige un détachement d'abord, qui est un acte nommé.
--
--   · Refus d'un nom vide, ou d'une devise qui n'est pas un code à 3 lettres.
--
--   · Refus de rattacher une société dont la devise est inconnue si le
--     groupe a une devise de consolidation : la synthèse ne saurait pas
--     convertir, et elle le dirait — autant le dire au moment du geste.
--
-- ⚠️ CE QUE CES FONCTIONS NE FONT PAS
--   · Elles ne touchent à AUCUNE règle de paie. Un groupe consolide des
--     chiffres ; il ne change pas un taux.
--   · Elles ne modifient pas le pays de la société. Décision du 9/12/2026 :
--     une société garde UN pays ; le groupe n'en impose aucun.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. CRÉER UN GROUPE ───────────────────────────────────────────────────

create or replace function public.encheck_groupe_creer(
  p_nom text,
  p_devise varchar default null,
  p_pays varchar default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_admin uuid;
  v_id uuid;
begin
  v_admin := public.current_admin_id();

  --  ⚠️ Un groupe sans administrateur identifié n'aurait aucun propriétaire :
  --     personne ne pourrait le relire, et il resterait orphelin en base.
  if v_admin is null then
    raise exception 'Seul un administrateur connecté peut créer un groupe'
      using errcode = '42501';
  end if;

  if p_nom is null or length(trim(p_nom)) = 0 then
    raise exception 'Le nom du groupe ne peut pas être vide' using errcode = '23514';
  end if;

  if p_devise is not null and p_devise !~ '^[A-Z]{3}$' then
    raise exception 'Devise « % » invalide : trois lettres majuscules attendues (XOF, XAF, EUR…)', p_devise
      using errcode = '23514';
  end if;

  if p_pays is not null and p_pays !~ '^[A-Z]{2,3}$' then
    raise exception 'Pays « % » invalide : deux ou trois lettres majuscules attendues', p_pays
      using errcode = '23514';
  end if;

  insert into public.encheck_groupes (nom, devise_consolidation, pays_rattachement, cree_par)
  values (trim(p_nom), p_devise, p_pays, v_admin)
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.encheck_groupe_creer(text, varchar, varchar) is
  'Crée un groupe VIDE. Le rattachement est un second geste explicite
   (encheck_groupe_rattacher), parce qu''il change qui peut lire les salaires.';

revoke all on function public.encheck_groupe_creer(text, varchar, varchar) from public, anon;
grant execute on function public.encheck_groupe_creer(text, varchar, varchar) to authenticated;

-- ─── 2. RATTACHER / DÉTACHER UNE SOCIÉTÉ ──────────────────────────────────

create or replace function public.encheck_groupe_rattacher(
  p_groupe uuid,
  p_entreprise uuid,
  p_rattacher boolean default true
)
returns text
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_admin uuid;
  v_groupe record;
  v_entreprise record;
begin
  v_admin := public.current_admin_id();
  if v_admin is null then
    raise exception 'Seul un administrateur connecté peut rattacher une société'
      using errcode = '42501';
  end if;

  select * into v_groupe from public.encheck_groupes g where g.id = p_groupe and g.is_active;
  if not found then
    raise exception 'Groupe inconnu ou désactivé' using errcode = '42501';
  end if;

  select * into v_entreprise from public.enterprises e where e.id = p_entreprise;
  if not found then
    raise exception 'Société inconnue' using errcode = '42501';
  end if;

  --  ⚠️ L'ESCALADE DE PRIVILÈGE, DITE EXPLICITEMENT.
  --     La synthèse de groupe exige l'accès à TOUTES les sociétés. Rattacher
  --     une société qu'on n'administre pas reviendrait donc à se donner le
  --     droit de lire ses salaires. On refuse.
  if not coalesce(public.admin_has_access_to_enterprise(p_entreprise), false) then
    raise exception 'Vous n''administrez pas la société « % » : la rattacher vous donnerait accès à ses salaires',
      v_entreprise.name
      using errcode = '42501';
  end if;

  --  Détachement : simple, et toujours permis à qui administre la société.
  if not p_rattacher then
    update public.enterprises
       set groupe_id = null
     where id = p_entreprise and groupe_id = p_groupe;
    if not found then
      return format('« %s » n''était pas rattachée à ce groupe', v_entreprise.name);
    end if;
    return format('« %s » détachée du groupe', v_entreprise.name);
  end if;

  --  Rattachement : on refuse d'écraser un lien existant vers un AUTRE groupe.
  if v_entreprise.groupe_id is not null and v_entreprise.groupe_id <> p_groupe then
    raise exception 'La société « % » appartient déjà à un autre groupe : détachez-la d''abord',
      v_entreprise.name
      using errcode = '23514';
  end if;

  --  ⚠️ LA DEVISE : on prévient au geste, pas à la lecture.
  --     Si le groupe consolide en XOF et que la société est en EUR, la
  --     synthèse rendra deux totaux sans les additionner (règle du 9/12 :
  --     on n'invente pas de taux de change). Autant le dire maintenant.
  if v_groupe.devise_consolidation is not null
     and coalesce(v_entreprise.currency, 'XOF') <> v_groupe.devise_consolidation then
    raise exception
      'La société « % » tient sa paie en % alors que le groupe consolide en % : la synthèse ne les additionnera pas. Changez la devise du groupe ou acceptez des totaux séparés.',
      v_entreprise.name, coalesce(v_entreprise.currency, 'XOF'), v_groupe.devise_consolidation
      using errcode = '23514';
  end if;

  update public.enterprises set groupe_id = p_groupe where id = p_entreprise;
  if not found then
    raise exception 'Rattachement refusé' using errcode = '42501';
  end if;

  return format('« %s » rattachée au groupe', v_entreprise.name);
end;
$$;

comment on function public.encheck_groupe_rattacher(uuid, uuid, boolean) is
  'Rattache ou détache UNE société. Refuse si l''appelant n''administre pas la
   société (escalade de privilège via la synthèse), ou si elle appartient déjà
   à un autre groupe.';

revoke all on function public.encheck_groupe_rattacher(uuid, uuid, boolean) from public, anon;
grant execute on function public.encheck_groupe_rattacher(uuid, uuid, boolean) to authenticated;

-- ─── 3. LIRE LES GROUPES ACCESSIBLES ──────────────────────────────────────
--
--  ⚠️ Une fonction plutôt qu'un SELECT direct : la politique RLS de lecture
--     ne rend qu'un groupe sur lequel on a une société. Pour l'écran, il
--     faut AUSSI les sociétés et leurs chiffres en un appel — sinon l'écran
--     ferait N requêtes et pourrait afficher un total partiel entre deux
--     réponses.

create or replace function public.encheck_groupes_accessibles()
returns table (
  groupe_id uuid,
  nom text,
  devise_consolidation varchar,
  pays_rattachement varchar,
  societes bigint,
  administre_tout boolean,
  devise_unique varchar
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select g.id,
         g.nom,
         g.devise_consolidation,
         g.pays_rattachement,
         count(e.id)::bigint,
         --  ⚠️ `administre_tout` est calculé ICI pour que l'écran n'ait pas à
         --     le deviner : s'il vaut false, la synthèse REFUSERA, et l'écran
         --     doit le dire AVANT le clic.
         coalesce(bool_and(coalesce(public.admin_has_access_to_enterprise(e.id), false)), false),
         public.encheck_groupe_devise_unique(g.id)
    from public.encheck_groupes g
    left join public.enterprises e on e.groupe_id = g.id
   where g.is_active
     and (
       exists (
         select 1 from public.enterprises x
          where x.groupe_id = g.id
            and coalesce(public.admin_has_access_to_enterprise(x.id), false)
       )
       or g.cree_par = public.current_admin_id()
     )
   group by g.id, g.nom, g.devise_consolidation, g.pays_rattachement
   order by g.nom;
$$;

comment on function public.encheck_groupes_accessibles() is
  'Les groupes que l''appelant peut voir, avec le nombre de sociétés, le droit
   de synthèse (administre_tout) et la devise commune (NULL si plusieurs).';

revoke all on function public.encheck_groupes_accessibles() from public, anon;
grant execute on function public.encheck_groupes_accessibles() to authenticated;

-- ─── 4. VÉRIFICATION ──────────────────────────────────────────────────────
do $$
begin
  if has_function_privilege('anon', 'public.encheck_groupe_creer(text, varchar, varchar)', 'EXECUTE') then
    raise exception 'anon peut encore créer un groupe — la migration s''annule';
  end if;
  if has_function_privilege('anon', 'public.encheck_groupe_rattacher(uuid, uuid, boolean)', 'EXECUTE') then
    raise exception 'anon peut encore rattacher une société — la migration s''annule';
  end if;
end $$;
