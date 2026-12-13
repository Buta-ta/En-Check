-- ═══════════════════════════════════════════════════════════════════════════
-- 🏷️ UNE RÈGLE DE PAIE DOIT SAVOIR D'OÙ ELLE VIENT
--
-- Le défaut, mesuré le 9 décembre 2026 en interrogeant la base :
--
--   enterprise_payroll_contributions.origine   varchar DEFAULT 'pays'
--   enterprise_tax_brackets.origine            varchar DEFAULT 'pays'
--   CHECK (origine IN ('pays', 'personnalisee'))
--
--   et ConfigurationFiscale.jsx (l. 548-566) n'écrit JAMAIS `origine`.
--
-- Conséquence, pour une entreprise qui ajoute SA cotisation :
--
--   1. elle saisit « Mutuelle maison, 1 % »             → origine = 'pays'
--      (parce qu'on n'a rien écrit : c'est le défaut de la colonne)
--   2. l'entreprise déménage ou applique un nouveau modèle
--   3. encheck_remplacer_par_modele_pays() fait :
--        delete from enterprise_payroll_contributions where origine = 'pays'
--   4. la cotisation MAISON disparaît, sans un mot.
--
--   Le seul moyen de la sauver était d'aller écrire `personnalisee` à la
--   main en SQL. Autrement dit : l'entreprise ne pouvait pas exercer le
--   droit que la base lui donnait. C'est le défaut inverse de celui qu'on
--   veut : on voulait « remplacer le pays, garder le mien », et on avait
--   « tout est pays, donc tout est remplaçable ».
--
-- ─── CE QUE CETTE MIGRATION AJOUTE ────────────────────────────────────────
--
--   ① `surcharge` devient une origine légitime : une ligne du pays dont
--      l'entreprise a changé une valeur. Elle survit au changement de pays,
--      sans se confondre avec une création pure.
--
--   ② `valeur_pays` garde la valeur d'origine, pour pouvoir afficher
--      « vous appliquez 5 % là où la loi dit 3,6 % ». Sans elle, une
--      surcharge est indiscernable d'une création : on saurait qu'on a
--      décidé, pas de quoi on s'est écarté.
--
--   ③ Un déclencheur refuse désormais qu'on écrive `origine = 'pays'` sur
--      une ligne qui vient d'être créée par l'entreprise. La valeur ne se
--      DÉCLARE pas, elle se DÉDUIT.
--
-- ⚠️ CE QUE CETTE MIGRATION NE FAIT PAS
--
--   · Elle ne touche AUCUNE ligne existante : les 20 cotisations et les
--     26 tranches actuelles sont toutes des copies du pays, ce qui est
--     exact. Aucune n'est une création de l'entreprise.
--   · Elle ne modifie PAS encheck_remplacer_par_modele_pays : la fonction
--     supprime `origine = 'pays'` et conserve le reste, ce qui est déjà le
--     comportement voulu. Elle ne pouvait simplement pas être utilisée.
--   · Elle ne décide rien du droit : le verrou (« cette règle ne se modifie
--     pas ») vit dans la configuration du pays, pas ici.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. LES ORIGINES LÉGITIMES ────────────────────────────────────────────

alter table public.enterprise_payroll_contributions
  drop constraint if exists enterprise_payroll_contributions_origine_chk;

alter table public.enterprise_payroll_contributions
  add constraint enterprise_payroll_contributions_origine_chk
  check (origine in ('pays', 'surcharge', 'personnalisee'));

alter table public.enterprise_tax_brackets
  drop constraint if exists enterprise_tax_brackets_origine_chk;

alter table public.enterprise_tax_brackets
  add constraint enterprise_tax_brackets_origine_chk
  check (origine in ('pays', 'surcharge', 'personnalisee'));

-- ─── 2. LA MÉMOIRE DE CE QUE LA SURCHARGE REMPLACE ────────────────────────
--
--  ⚠️ `jsonb` et pas une colonne par champ : une cotisation et une tranche
--     n'ont pas les mêmes champs, et la liste bougera encore. Un sac
--     documenté vaut mieux que vingt colonnes à moitié nulles.
--  ⚠️ NULL est la valeur normale d'une ligne du pays ou d'une création :
--     « je ne remplace rien ».

alter table public.enterprise_payroll_contributions
  add column if not exists valeur_pays jsonb;

alter table public.enterprise_tax_brackets
  add column if not exists valeur_pays jsonb;

comment on column public.enterprise_payroll_contributions.valeur_pays is
  'Valeur du pays remplacée par cette ligne (origine = surcharge). NULL sinon.';
comment on column public.enterprise_tax_brackets.valeur_pays is
  'Valeur du pays remplacée par cette ligne (origine = surcharge). NULL sinon.';

-- ─── 3. L'ORIGINE NE SE DÉCLARE PAS ───────────────────────────────────────
--
--  ⚠️ CE DÉCLENCHEUR EMPÊCHE UNE ERREUR, IL NE DEVINE PAS UNE INTENTION.
--
--     Le cas qu'il attrape : un client qui enverrait `origine = 'pays'` sur
--     une ligne qu'il vient de créer. Cette ligne serait supprimée au
--     prochain changement de pays — exactement le défaut qu'on répare.
--
--     Ce qu'il ne fait PAS : il ne force pas `personnalisee` sur tout ce qui
--     arrive. Une ligne du pays réenregistrée à l'identique DOIT rester
--     'pays', sinon au bout de trois enregistrements plus rien n'est
--     remplaçable et le défaut revient par l'autre bout.
--
--     La règle appliquée est donc la plus étroite possible : si l'on
--     prétend qu'une ligne vient du pays, il faut qu'elle existe VRAIMENT
--     dans le modèle du pays. Sinon, c'est une création déguisée.

create or replace function public.encheck_origine_verifiee()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_pays text;
  v_code text;
begin
  --  Une ligne modifiée qu'on ne modifie pas sur `origine` nous est égale.
  if tg_op = 'UPDATE' and new.origine is not distinct from old.origine then
    return new;
  end if;

  --  Ce n'est pas une prétention de pays : rien à vérifier.
  if coalesce(new.origine, 'personnalisee') <> 'pays' then
    return new;
  end if;

  select e.country_code into v_pays
    from public.enterprises e where e.id = new.enterprise_id;

  if v_pays is null then
    raise exception 'Entreprise inconnue : une règle ne peut pas venir d''un pays'
      using errcode = '23514';
  end if;

  if tg_table_name = 'enterprise_payroll_contributions' then
    v_code := new.contribution_code;
    if not exists (
      select 1 from public.countries_payroll_config c,
                    jsonb_array_elements(coalesce(c.default_contributions, '[]'::jsonb)) x
       where c.country_code = v_pays
         and coalesce(x->>'contribution_code', x->>'code') = v_code
    ) then
      raise exception
        'La cotisation « % » n''existe pas dans le modèle du pays % : elle ne peut pas être marquée « pays ». Utilisez « personnalisee ».',
        v_code, v_pays
        using errcode = '23514';
    end if;
  else
    --  Tranche : on vérifie l'existence d'au moins un barème pour ce pays.
    --  ⚠️ On ne compare pas les bornes : un pays peut avoir plusieurs barèmes
    --     (IRPP, autres), et refuser une tranche légèrement ajustée casserait
    --     l'édition normale. Le contrôle porte sur la PRÉTENTION d'origine.
    if not exists (
      select 1 from public.countries_payroll_config c
       where c.country_code = v_pays
         and jsonb_array_length(coalesce(c.default_tax_brackets, '[]'::jsonb)) > 0
    ) then
      raise exception
        'Le pays % n''a aucun barème : une tranche ne peut pas être marquée « pays ».',
        v_pays
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_origine_contributions on public.enterprise_payroll_contributions;
create trigger trg_origine_contributions
  before insert or update of origine on public.enterprise_payroll_contributions
  for each row execute function public.encheck_origine_verifiee();

drop trigger if exists trg_origine_tranches on public.enterprise_tax_brackets;
create trigger trg_origine_tranches
  before insert or update of origine on public.enterprise_tax_brackets
  for each row execute function public.encheck_origine_verifiee();

-- ─── 4. LE DÉFAUT DE LA COLONNE N'EST PLUS « PAYS » ───────────────────────
--
--  ⚠️ C'EST LA CORRECTION LA PLUS IMPORTANTE, ET LA PLUS DISCRÈTE.
--     Un défaut à 'pays' signifie : « si l'on ne dit rien, c'est le pays ».
--     Or l'écran ne dit rien. Le défaut doit donc être le choix SÛR : ce qui
--     survit. Une ligne qu'on ne sait pas d'où elle vient ne doit pas être
--     effaçable par un mécanisme de remplacement.
--
--     Les lignes réellement issues du pays sont écrites explicitement par
--     encheck_remplacer_par_modele_pays ('pays'), donc rien ne change pour
--     elles.

alter table public.enterprise_payroll_contributions
  alter column origine set default 'personnalisee';

alter table public.enterprise_tax_brackets
  alter column origine set default 'personnalisee';
