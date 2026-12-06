-- ═══════════════════════════════════════════════════════════════════════════
-- 🌍 LES 22 PAYS PASSENT EN DEUX LETTRES — migration complète, dans le bon ordre
--
-- DÉCISION DU FONDATEUR (24/10/2026) : « le Bénin doit être en BJ et pas en
-- BEN », puis « vas y » pour terminer l'alignement des 22 pays.
--
-- CE QUI ÉTAIT CASSÉ, MESURÉ EN BASE
-- ────────────────────────────────────────────────────────────────────────────
-- La base parlait deux langues :
--
--   public_holidays ............... BJ, SN, CM, CI, FR, MA, BE, CH  (2 lettres)
--   connection_logs ............... BJ  (161 lignes, 2 lettres)
--   landing_page_visits ........... BJ  (210 lignes, 2 lettres)
--   enterprises ................... BEN, SEN, CMR, COG  (3 lettres)
--   countries_payroll_config ...... BEN, SEN, CMR, COG… (3 lettres)
--   country_currency_reference .... BEN, SEN, CMR…      (3 lettres)
--
-- Conséquence mesurée : Épicerie du Port et Tech Senegal (pays `SEN`) avaient
-- 13 jours fériés rangés sous `SN` et n'en voyaient AUCUN. Idem Cameroun.
--
-- L'ORDRE EST LE CŒUR DE CETTE MIGRATION
-- ────────────────────────────────────────────────────────────────────────────
--   1. countries_payroll_config  (la liste de la page paie)
--   2. country_currency_reference (la table que lit le trigger de cohérence)
--   3. enterprises                (le pays de chaque entreprise)
--
-- ⚠️ L'INVERSE CASSE TOUT. Tentative faite le 24/10/2026 en migrant les
--    entreprises AVANT la liste paie : les 4 entreprises concernées ont
--    perdu leur configuration fiscale (`join` sur un code absent).
--    Réparé, puis refait dans le bon ordre. Ne pas recommencer.
--
-- POURQUOI `country_currency_reference` AVANT `enterprises`
-- ────────────────────────────────────────────────────────────────────────────
--    Le trigger `enforce_enterprise_currency` lit `country_currency_reference`
--    pour vérifier que la devise correspond au pays. Si la table de référence
--    est encore en 3 lettres quand `enterprises` passe en 2, le trigger ne
--    trouve plus la devise attendue, laisse passer, et `check_currency_coherence()`
--    affiche « ⚠️ pays inconnu de la table de référence » sur toutes les lignes.
--
-- ⚠️ CE QUE CETTE MIGRATION NE CHANGE PAS
--    · aucun type de colonne : `varchar(3)` et `varchar(5)` acceptent 2 lettres
--    · aucun barème, aucune cotisation, aucun taux, aucun bulletin
--    · aucune fonction SQL : les 7 qui citent `country_code` n'ont AUCUN code
--      pays en dur (vérifié par expression régulière sur leur définition)
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. La liste des pays de la page paie ───────────────────────────────────
update public.countries_payroll_config
   set country_code = case country_code
         when 'BEN' then 'BJ' when 'BFA' then 'BF' when 'CMR' then 'CM'
         when 'CPV' then 'CV' when 'CAF' then 'CF' when 'COG' then 'CG'
         when 'CIV' then 'CI' when 'FRA' then 'FR' when 'GAB' then 'GA'
         when 'GMB' then 'GM' when 'GHA' then 'GH' when 'GIN' then 'GN'
         when 'GNQ' then 'GQ' when 'GNB' then 'GW' when 'MLI' then 'ML'
         when 'NER' then 'NE' when 'NGA' then 'NG' when 'COD' then 'CD'
         when 'SEN' then 'SN' when 'SLE' then 'SL' when 'TCD' then 'TD'
         when 'TGO' then 'TG'
         else country_code end,
       updated_at = now()
 where length(country_code) = 3;

-- ── 2. La table de référence des devises (lue par le trigger) ──────────────
update public.country_currency_reference
   set country_code = case country_code
         when 'BEN' then 'BJ' when 'BFA' then 'BF' when 'CMR' then 'CM'
         when 'CPV' then 'CV' when 'CAF' then 'CF' when 'COG' then 'CG'
         when 'CIV' then 'CI' when 'FRA' then 'FR' when 'GAB' then 'GA'
         when 'GMB' then 'GM' when 'GHA' then 'GH' when 'GIN' then 'GN'
         when 'GNQ' then 'GQ' when 'GNB' then 'GW' when 'MLI' then 'ML'
         when 'NER' then 'NE' when 'NGA' then 'NG' when 'COD' then 'CD'
         when 'SEN' then 'SN' when 'SLE' then 'SL' when 'TCD' then 'TD'
         when 'TGO' then 'TG' when 'BEL' then 'BE' when 'CHE' then 'CH'
         when 'MAR' then 'MA' when 'DZA' then 'DZ' when 'TUN' then 'TN'
         when 'MDG' then 'MG' when 'RWA' then 'RW' when 'BDI' then 'BI'
         when 'COM' then 'KM' when 'DJI' then 'DJ' when 'MRT' then 'MR'
         when 'USA' then 'US' when 'CAN' then 'CA'
         else country_code end
 where length(country_code) = 3;

-- ── 3. Le pays déclaré par chaque entreprise ──────────────────────────────
-- Le trigger de cohérence valide la devise à l'écriture : si une entreprise
-- avait une devise incompatible avec son nouveau code, cette requête ÉCHOUERA
-- au lieu de produire une donnée fausse. C'est le comportement voulu.
update public.enterprises
   set country_code = case country_code
         when 'BEN' then 'BJ' when 'BFA' then 'BF' when 'CMR' then 'CM'
         when 'CPV' then 'CV' when 'CAF' then 'CF' when 'COG' then 'CG'
         when 'CIV' then 'CI' when 'FRA' then 'FR' when 'GAB' then 'GA'
         when 'GMB' then 'GM' when 'GHA' then 'GH' when 'GIN' then 'GN'
         when 'GNQ' then 'GQ' when 'GNB' then 'GW' when 'MLI' then 'ML'
         when 'NER' then 'NE' when 'NGA' then 'NG' when 'COD' then 'CD'
         when 'SEN' then 'SN' when 'SLE' then 'SL' when 'TCD' then 'TD'
         when 'TGO' then 'TG'
         else country_code end
 where length(country_code) = 3;

-- ── 4. Contrôle : plus AUCUN code à trois lettres, et rien d'orphelin ──────
do $$
declare
  restant int;
  sans_config int;
  sans_devise int;
  pays_actifs int;
begin
  select count(*) into restant from public.countries_payroll_config
   where length(country_code) <> 2;
  select count(*) into pays_actifs from public.countries_payroll_config
   where is_active;

  select count(*) into sans_config
    from public.enterprises e
   where not exists (select 1 from public.countries_payroll_config c
                      where c.country_code = e.country_code);

  select count(*) into sans_devise
    from public.enterprises e
   where not exists (select 1 from public.country_currency_reference r
                      where r.country_code = e.country_code);

  if restant > 0 then
    raise exception 'Migration incomplète : % pays encore en 3 lettres', restant;
  end if;
  if sans_config > 0 then
    raise exception '% entreprise(s) sans configuration fiscale après migration', sans_config;
  end if;
  if sans_devise > 0 then
    raise exception '% entreprise(s) sans devise de référence après migration', sans_devise;
  end if;

  raise notice 'OK — % pays actifs en 2 lettres, 0 orphelin.', pays_actifs;
end $$;
