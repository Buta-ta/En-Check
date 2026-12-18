# D6 — objets des migrations `semaine_*` et `fiche_horaire_lecture`

Référence : `3a6fc8d` (export `git archive` dans `/tmp/ref`). Base : PostgreSQL 16 jetable, données fictives,
`auth.jwt()` / `auth.uid()` simulés (boot.sql). Ce rapport ne prouve pas Supabase Auth ni RLS réelles.
Reproduction : `sonde-semaine-fiche.sh` (voir README, prérequis). Sorties : `sonde-none/` et `sonde-squelette/`.

## 1. Migrations d'origine et état au rejeu

| Migration | Fonctions créées | Rejeu (base sans squelette) | Rejeu (avec squelette) |
|---|---|---|---|
| `20261215212551_fiche_horaire_lecture` | `encheck_fiche_horaire_lire(uuid,uuid)` | OK | OK |
| `20261217183544_pause_session_enveloppes_verrouillees` | `encheck_semaine_pause_session_salarie(text)`, `encheck_semaine_pause_session_borne(text,uuid)` | OK | OK |
| `20261217212049_installation_moteur_session_verrouille` | crée les tables `encheck_semaine_prototype`, `encheck_modele_semaine_prototype`, `encheck_exception_prototype`, `encheck_semaine_transition_prototype`, et `encheck_semaine_valide`, `encheck_semaine_prototype_parametres`, `encheck_semaine_pause_session_identifiee` | **KO** l.483 : `employee_schedules` absente (transaction annulée, rien créé) | OK |
| `20261217220000_semaine_conserver_parametres` | `encheck_semaine_prototype_ecrire(...)` | OK (fonction créée, tables absentes) | OK |
| `20261217230000_semaine_retour_general` | `encheck_semaine_reprendre_general(uuid,uuid,date,bigint)` | OK (fonction créée, tables absentes) | OK |

Cause du « OK » : PL/pgSQL ne valide pas les références de corps à la création. Une migration peut donc être
« réussie » alors que ses fonctions référencent des objets absents. Les migrations `semaine_*` et
`fiche_horaire_lecture` ne créent aucune table ; elles supposent `current_admin_id()` et
`admin_has_access_to_enterprise()`, créées par `20261025000009_admin_identity_channels` (KO sans base admin).

## 2. Fonctions, définitions et prérequis

Définitions complètes (`pg_get_functiondef`) : `sonde-*/definitions-brutes.txt`.
Prérequis (référence `public.X` contrôlée dans le catalogue) : `sonde-*/prerequis.txt`.

| Fonction | Migration | Prérequis absents (base sans squelette) | Prérequis absents (avec squelette) |
|---|---|---|---|
| `encheck_fiche_horaire_lire` | fiche_horaire_lecture | `current_admin_id`, `admin_has_access_to_enterprise`, `encheck_admin_channel_allowed`, `encheck_mfa_access_allowed`, `encheck_custom_role_id`, `encheck_custom_has_permission`, `enterprises`, `employees`, `employee_schedules`, `work_schedules` | `current_admin_id`, `admin_has_access_to_enterprise`, `encheck_admin_channel_allowed`, `encheck_mfa_access_allowed`, `encheck_custom_*` |
| `encheck_semaine_prototype_ecrire` | semaine_conserver_parametres | `current_admin_id`, `encheck_fiche_planning_autorise`, `encheck_semaine_valide`, `encheck_semaine_prototype_parametres`, `encheck_semaine_prototype`, `encheck_modele_semaine_prototype`, `encheck_exception_prototype`, `enterprises`, `employees`, `work_schedules` | `current_admin_id`, `encheck_fiche_planning_autorise` (tables présentes) |
| `encheck_semaine_reprendre_general` | semaine_retour_general | `current_admin_id`, `encheck_fiche_planning_autorise`, `encheck_semaine_prototype`, `encheck_modele_semaine_prototype`, `employees` (+ `encheck_semaine_prototype_ecrire`, présente) | `current_admin_id`, `encheck_fiche_planning_autorise` |
| `encheck_semaine_pause_session_salarie` | pause_session_enveloppes_verrouillees | `encheck_employe_profil`, `employees`, `encheck_mode_pause_interne` (présente), `encheck_semaine_pause_session_identifiee` | `encheck_employe_profil` |
| `encheck_semaine_pause_session_borne` | pause_session_enveloppes_verrouillees | `encheck_borne_scope` (présente en squelette), `employees`, `encheck_semaine_pause_session_identifiee` | aucune absente hormis les voisines |

## 3. Scénarios d'appel (données fictives, rôle `authenticated`, puis propriétaire)

| Scénario | Base sans squelette | Avec squelette |
|---|---|---|
| S1 `encheck_fiche_horaire_lire` (authenticated) | `function public.current_admin_id() does not exist` | idem |
| S2 `encheck_semaine_prototype_ecrire` (authenticated) | `permission denied` : EXECUTE retiré à `authenticated` (voulu) | idem |
| S2b même appel comme propriétaire | `function public.current_admin_id() does not exist` | idem |
| S3 `encheck_semaine_reprendre_general` (authenticated) | `permission denied` (voulu) | idem |
| S3b même appel comme propriétaire | `function public.current_admin_id() does not exist` | idem |
| S4 `encheck_semaine_pause_session_salarie` | `function public.encheck_employe_profil(text) does not exist` | idem |
| S5 `encheck_semaine_pause_session_borne` | `function public.encheck_borne_scope(text) does not exist` | renvoie `{"ok": false}` (pas d'erreur) |

Lecture : aucun scénario n'atteint le corps d'une fonction « semaine » ou « fiche » sur ces bases. Les appels
échouent sur le premier prérequis (identité admin) ou sur les privilèges. Le squelette fait passer 65 migrations
(contre 33) et crée les tables semaine, mais le squelette déclare `admins` sans `user_id` ; la migration
`20261025000009` échoue alors sur `column "user_id" does not exist`. Le squelette n'est donc pas un substrat
suffisant pour l'identité admin. Ce n'est pas un défaut produit prouvé : c'est une limite du substrat de test.

## 4. Ce qui reste ouvert

- Atteindre le corps des fonctions exige un substrat `admins` avec `user_id` (et `auth.uid()` cohérent). Ce schéma
  doit venir de l'équipe propriétaire ou d'un export de structure autorisé ; il n'a pas été inventé ici.
- Le constat « 3 migrations réussies, fonctions inutilisables sur base jetable » est établi. Le verdict sur le
  comportement métier reste non prouvé.
- Non fait : Supabase Auth/RLS réelles ; production ; application SQL réelle.
