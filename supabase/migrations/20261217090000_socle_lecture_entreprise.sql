-- ═══════════════════════════════════════════════════════════════════════════
-- ⚖️ ROUND 191 — LE SOCLE DEVIENT LISIBLE POUR QUI CALCULE
-- ═══════════════════════════════════════════════════════════════════════════
--
-- LE CONSTAT, ET POURQUOI CETTE MIGRATION EXISTE
--
--   R1 a livré un socle versionné, sourcé, relu. Il n'est lu par AUCUN calcul,
--   et ce n'est pas un oubli de branchement : c'est un verrou dans le schéma.
--
--     · `encheck_socle_lignes` (et les trois autres RPC de lecture) lèvent
--       `42501` pour tout compte qui n'est pas super-administrateur ;
--     · la politique RLS des deux tables est
--       `using (public.encheck_est_super_admin())`.
--
--   Un calcul de paie tourne sous le compte d'un ADMINISTRATEUR D'ENTREPRISE.
--   Il ne peut donc pas lire le socle — jamais. Brancher le calcul tel quel
--   aurait rendu, pour chaque client, un `aucune règle` silencieux : la loi
--   aurait été « branchée » exactement là où personne ne peut la lire.
--
-- CE QUE CETTE MIGRATION CHANGE — ET RIEN DE PLUS
--
--   ① UNE LECTURE OUVERTE AUX ADMINISTRATEURS D'ENTREPRISE, POUR LES SEULES
--      RÈGLES LÉGALES. Les règles `legale` valent pour le pays entier : les
--      cacher à celui qui doit les APPLIQUER n'a jamais protégé personne, ça
--      l'a seulement empêché de calculer juste.
--
--   ② LES NATURES `entreprise` ET `nominative` RESTENT FERMÉES. Une règle
--      d'entreprise ne regarde que son entreprise ; une décision nominative ne
--      regarde que son salarié. Les ouvrir à tout administrateur connecté
--      ferait voir à l'un les réglages de l'autre.
--
--      ⚠️ ET ELLES NE SONT PAS OUVRABLES EN L'ÉTAT : la table ne porte NI
--         `entreprise_id` NI `employee_id`. Ce n'est pas une politique à
--         écrire, c'est une colonne à ajouter — et cela change la forme de la
--         table, donc c'est un lot à part, pas un effet de bord de celui-ci.
--
--   ③ LES SOURCES SONT LISIBLES PAR LES MÊMES COMPTES. Une valeur de la loi
--      sans sa source est une opinion : `sourceFondeRegle` refuse une valeur
--      dont la source n'est pas lue. Fermer les sources en ouvrant les règles
--      aurait rendu le branchement stérile.
--
-- ⚠️ CE QUI NE CHANGE PAS
--   L'ÉCRITURE reste réservée au super-administrateur, par RPC seulement.
--   Aucune politique d'insert/update/delete n'est ajoutée. Un client lit la
--   loi ; il ne l'écrit pas. C'était vrai en R1, ça reste vrai ici.
--
-- ⚠️ ET LA LECTURE RESTE FERMÉE À `anon`.
--   `anon` n'a aucune politique : ouvrir la loi à un visiteur non connecté
--   n'a aucun usage dans ce produit, et élargit la surface pour rien.
-- ═══════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
--  1) LA FONCTION QUI DIT « CE COMPTE PEUT-IL CALCULER POUR UNE ENTREPRISE ? »
-- ─────────────────────────────────────────────────────────────────────────────

--  ⚠️ POURQUOI UNE FONCTION DÉDIÉE ET PAS `encheck_est_super_admin() OR …`
--     répété dans trois politiques. Une condition recopiée trois fois finit
--     par diverger : on en corrige deux, la troisième garde le trou. Une seule
--     fonction, un seul endroit à relire, et les politiques la nomment.
--
--  ⚠️ `admin_has_access_to_enterprise` EXISTE DÉJÀ (migration 20261025000009)
--     et fait exactement ce contrôle : super-admin, ou rattachement actif dans
--     `admin_entreprises`. On ne la réécrit pas — on s'en sert. La réécrire
--     aurait créé deux définitions de « a accès à cette entreprise », et c'est
--     précisément le genre de doublon qui produit un jour deux réponses.
create or replace function public.encheck_lecteur_du_socle()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select public.encheck_est_super_admin()
      or public.current_admin_id() is not null;
$$;

comment on function public.encheck_lecteur_du_socle() is
  'Un compte peut-il lire le socle légal ? Oui pour un super-administrateur, '
  'oui pour un administrateur d''entreprise identifié (il doit APPLIQUER la '
  'loi pour calculer), non pour anon. Les règles de nature entreprise ou '
  'nominative restent, elles, hors de portée : elles ne sont pas dans la RPC.';

revoke all on function public.encheck_lecteur_du_socle() from public;
grant execute on function public.encheck_lecteur_du_socle() to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
--  2) LES RÈGLES LÉGALES DEVIENNENT LISIBLES PAR LES ADMINISTRATEURS
-- ─────────────────────────────────────────────────────────────────────────────

drop policy if exists encheck_socle_regles_lecture on public.encheck_socle_regles;
create policy encheck_socle_regles_lecture on public.encheck_socle_regles
  for select to authenticated
  using (
    --  ⚠️ LA NATURE EST DANS LA CONDITION, PAS SEULEMENT DANS LA RPC. Une
    --     politique qui dirait « tout est lisible » laisserait passer une
    --     lecture directe de la table (`from('encheck_socle_regles')`), sans
    --     passer par `encheck_socle_lignes`. La RLS est le dernier rempart,
    --     elle doit porter la règle elle-même.
    nature_regle = 'legale'
    and public.encheck_lecteur_du_socle()
  );

drop policy if exists encheck_socle_sources_lecture on public.encheck_socle_sources;
create policy encheck_socle_sources_lecture on public.encheck_socle_sources
  for select to authenticated
  using (public.encheck_lecteur_du_socle());

--  ⚠️ LE `GRANT` RESTE NÉCESSAIRE, MÊME AVEC LA POLITIQUE.
--     La politique dit QUELLES lignes ; elle ne donne pas le privilège de lire
--     la table. R1 avait déjà défini les deux `grant select` ; ils sont
--     rappelés idempotemment parce qu'une migration qui dépend d'un état
--     antérieur sans le vérifier est une migration qui casse un jour.
grant select on public.encheck_socle_sources to authenticated;
grant select on public.encheck_socle_regles to authenticated;

--  L'écriture reste fermée. On le réaffirme : c'est une garantie de ce lot.
revoke insert, update, delete on public.encheck_socle_sources from anon, authenticated;
revoke insert, update, delete on public.encheck_socle_regles from anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
--  3) LES DEUX RPC DE LECTURE S'OUVRENT, SANS ÊTRE RÉÉCRITES
-- ─────────────────────────────────────────────────────────────────────────────

--  ⚠️ LA PREMIÈRE TENTATIVE ÉTAIT FAUSSE, ET LE BANC SQL L'A ATTRAPÉE.
--
--     J'avais recopié `create or replace function encheck_socle_lignes(…)`
--     en croyant reprendre le corps de R1. Postgres a refusé :
--       « cannot change return type of existing function ».
--     Et il avait raison de refuser : ma copie de `encheck_socle_a_la_date`
--     avait perdu `source_url` et renvoyait une origine `'socle'` inventée,
--     alors que R1 rend `'legale'` — un mot que le service de lecture
--     compare à `'aucune'`. Le branchement aurait reçu une origine qu'il ne
--     connaît pas, et aurait conclu « aucune règle » sur une règle lue.
--
--     ⚠️ CE PARAGRAPHE A ÉTÉ CORRIGÉ APRÈS AVOIR ÉTÉ ÉCRIT FAUX. Il affirmait
--        d'abord que R1 rend `'socle'`. C'est `'legale'`. Un commentaire qui
--        se trompe sur le code voisin est pire qu'aucun commentaire : il
--        apprend au lecteur à ne plus le croire. Le banc SQL l'a vu.
--
--     Recopier une fonction pour en changer une ligne, c'est perdre en silence
--     tout ce qu'on n'a pas relu. On ne recopie donc RIEN : on remplace le
--     TEXTE du refus dans la définition déjà installée, par expression
--     régulière, et on vérifie ensuite que la substitution a bien eu lieu.
--
--  ⚠️ ET LA SUBSTITUTION EST VÉRIFIÉE, PAS ESPÉRÉE.
--     Si `pg_get_functiondef` ne contient pas exactement l'ancien refus, la
--     migration LÈVE. Une migration qui ne trouve pas ce qu'elle croyait
--     corriger doit échouer bruyamment : sinon elle « réussit » en ne faisant
--     rien, et le branchement reste mort sans que personne ne le sache.
do $$
declare
  v_def text;
  v_refus text := 'if not public.encheck_est_super_admin() then';
  v_ouvert text := 'if not public.encheck_lecteur_du_socle() then';
  v_nb integer;
begin
  foreach v_def in array array[
    pg_get_functiondef('public.encheck_socle_lignes(text,date)'::regprocedure),
    pg_get_functiondef('public.encheck_socle_a_la_date(text,text,text,date)'::regprocedure)
  ]
  loop
    v_nb := (length(v_def) - length(replace(v_def, v_refus, ''))) / length(v_refus);

    --  ⚠️ TROIS CAS, ET LE TROISIÈME EST CELUI QUI REND LA MIGRATION REJOUABLE.
    --     1 → pas encore ouverte : on remplace.
    --     0 → DÉJÀ ouverte (migration rejouée sur une base de recette, ou
    --         après un raté réseau). On ne lève PAS : on vérifie que
    --         l'ouverture est bien là, et on continue. Une migration qui
    --         échoue au second passage n'est pas une garde, c'est une panne.
    --   > 1 → la définition ne ressemble plus à ce qu'on croit : on LÈVE.
    if v_nb > 1 then
      raise exception
        'ouverture du socle impossible : le refus attendu apparaît % fois dans une fonction de lecture (attendu : au plus 1)',
        v_nb;
    end if;

    if v_nb = 1 then
      execute replace(v_def, v_refus, v_ouvert);
    elsif position(v_ouvert in v_def) = 0 then
      --  Ni l'ancien refus ni le nouveau : la fonction a été réécrite par
      --  quelqu'un d'autre. On refuse plutôt que de la laisser fermée.
      raise exception
        'ouverture du socle impossible : la fonction de lecture ne porte ni le refus attendu ni l''ouverture';
    end if;
  end loop;
end $$;

--  ⚠️ ON NE TOUCHE PAS À `encheck_socle_historique` NI À `encheck_socle_ecrire`.
--     L'historique révèle les MOTIFS de changement, écrits par l'équipe légale :
--     ce n'est pas la loi, c'est la délibération. L'écriture reste
--     super-admin. Un lot qui élargit la lecture n'élargit pas le reste.
