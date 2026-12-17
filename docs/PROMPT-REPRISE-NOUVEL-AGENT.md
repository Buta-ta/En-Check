# Prompt de reprise — pour le nouvel agent développeur

Tu reprends En-Check (RH multi-pays, Afrique de l'Ouest et Centrale). Le travail
précédent a traîné plus de 48 h sur un sujet : la semaine personnalisable. Ton
rôle est de le **terminer**, pas de le recommencer. Lis ce document en entier
avant de toucher au code.

## 1. Règles non négociables

1. **Ne déploie rien en production sans validation explicite de l'utilisateur.**
   La décision actuelle est « pas de bascule » (voir §4).
2. **Ne révoque pas `anon` sur `encheck_pause_prevue`** avant que l'application
   Pointage Flutter n'ait migré vers une fonction liée au jeton (§4, point A).
3. **N'invente aucune valeur légale.** Si la fiche pays ne fixe pas un chiffre,
   le produit doit dire « non fixé par la loi », jamais combler par un chiffre
   français ou une estimation. Exemple : le défaut 1,75 j/mois venait de la
   France ; le Bénin est à 2 j/mois (art. 158).
4. **Ne change pas de branche.** Travaille sur la branche qui t'est assignée
   par la session. Ne crée ni ne pousse vers une autre branche.
5. **Pas de données simulées dans l'interface.** Les nombres viennent de la base.
6. **Charte** : `identite/CHARTE.md`, `tokens.css`, `scripts/charte-check.mjs`.
   Le garde-fou échoue si tu ajoutes un `#hex`, un `rgba(`, un `blur`, un rayon
   hors liste, ou une ombre floue. Les tests `absencesCalendrierPli.test.jsx` et
   `AbsencesAfroTech.css` vérifient cela.

## 2. Où regarder, dans l'ordre

### Architecture (trois étages)
- `src/lib/socleJuridique.js` — socle commun : domaines d'obligation
  (`DOMAINES_OBLIGATION`), niveaux de preuve (`PREUVE` : LU, LU_PARTIELLEMENT,
  RESUME_SEULEMENT, NON_LU). **Aucun pays, aucun chiffre.** Verrou :
  `architecturePays.test.js`.
- `src/data/pays/` — fiches pays : `bj.js` (Bénin, ~2 840 lignes, 37 textes),
  `cg.js` (Congo), `index.js` (accès : `obligationPays`, `reglePays`,
  `sourcesDeLObligation`, `sourcePays`).
- Écrans et services — lisent la fiche, n'écrivent pas de droit en dur.

### Congés et absences (fait, à consolider)
- `src/lib/conformiteTempsTravail.js` — `reglePays`, `confronterCongesAuPlancher`.
- `src/services/leaveBalanceService.js` — calcul du solde ; le plancher de la
  fiche pays remonte le taux appliqué (`plancherLegalConges`, `tauxDefautConges`).
- `src/pages/Absences.jsx` — garde à l'enregistrement, félicitation, modales
  **Calcul** (horloge) et **Conformité** (balance, avec sources et liens).
- `src/pages/AbsencesFelicitation.css` — fichier dédié (le garde-fou charte lit
  `AbsencesAfroTech.css` jusqu'à la fin ; ne pas y ajouter en bas).

### Pauses
- `src/services/pausesService.js`, `src/pages/Pauses.jsx` — logique produit,
  **aucun branchement à une règle légale** : le domaine « pauses » n'existe pas
  dans `bj.js` ni dans `DOMAINES_OBLIGATION`. Une citation « art. 157 » pour une
  pause de 20 min dans `featureService.js` (~l.1204) est **fausse** : l'article 157
  renvoie les jours fériés à une loi spécifique. À corriger.

### Semaine personnalisable (le travail à terminer)
- Branche : `arena/329875d3-en-check`, dernier commit `d117394`, PR **#681**
  (brouillon, CI verte sur ce commit).
- `supabase/preparations/horaires/` — 21 prototypes SQL, **non installés**.
  Ne pas les déplacer dans `supabase/migrations/` sans décision.
- `supabase/preparations/horaires/COORDINATION_PRODUCTION.md` — **lis-le en premier** :
  état, blocages, décisions.
- `docs/rapport-equipe-pointage-semaine-personnalisable.md` — contrat avec Flutter.
- `docs/REPRISE-SEMAINE-PERSONNALISABLE.md` — état vérifié et ordre proposé.
- `src/services/heuresSupJourTransition.js`, `contexteCalculTransition.js`,
  `revisionsTransition.js`, `jourTravailTransition.js` — prototypes de calcul,
  résultat marqué `simulation_hors_paie`.

### Sécurité et production
- `identite/pages/employes.md` — relevés de production (lecture seule), dont
  les appels `anon` à `encheck_pause_prevue` et `encheck_horaire_prevu`.
- `supabase/migrations/20261205000003_lecture_anonyme_trois_tables.sql` — pourquoi
  certaines lectures anonymes existent (app Flutter).
- `supabase/migrations/20261215212551_fiche_horaire_lecture` — seule RPC de la
  semaine installée en production (exécution `anon` refusée).

### Application Pointage (autre dépôt)
- `Buta-ta/En-Check-App-Pointage`, PR **#105** : option versionnée désactivée,
  lecture historique rétablie. Elle appelle encore `encheck_pause_prevue` par
  `lib/services/pause_service.dart` (fonction `pausePrevue`).
  Tu ne peux pas la fusionner toi-même : c'est à son équipe.

## 3. Comment vérifier

- Installer : `npm install` (sinon `npx vitest run` rend une sortie vide).
- Tests : exporte `VITE_APP_ENV=test`, `VITE_SUPABASE_URL=https://x.supabase.co`,
  `VITE_SUPABASE_ANON_KEY=x`, puis `npx vitest run <fichiers>`.
- Build : `npx vite build`.
- Charte : `node scripts/charte-check.mjs` (verdict attendu : sans écart nouveau).
- Base (lecture seule) : l'outil Supabase du projet `cxggndvhwdolbtyezjde`.
  **Vérifie colonnes et tables par `information_schema`, pas par la liste des
  migrations** : des migrations du dépôt sont déjà appliquées sous un autre nom.
  Une requête qui cite une table absente échoue entièrement (42P01).
- Un test PGlite ne prouve ni les vrais droits Supabase ni la concurrence réelle.

## 4. Ce qui reste à terminer (dans l'ordre)

**A. Sécurité, urgent.** `encheck_pause_prevue` est `SECURITY DEFINER`, exécutable
par `anon`, sans contrôle de session dans son corps. Elle est appelée en
production par l'app Pointage. Faire : (1) une fonction liée au jeton du salarié
ou de la borne, (2) migration de l'app Flutter et publication, (3) révocation de
`anon` sur l'ancienne. **Jamais l'inverse.**

**B. Droits réels de la semaine personnalisable.** Revue sécurité des RPC
versionnées, tests avec de vrais comptes et jetons, isolation par entreprise,
concurrence entre appareils.

**C. Anciennes sessions et pauses.** Une réponse `trouvee:false` ne prouve pas
l'absence de pause. Il faut une source fiable et des tests de transition
ancien/versionné, y compris les sessions de nuit.

**D. Décompte des heures sup béninoises.** Non tranché : art. 147 dit « à la
semaine ou le jour » selon les sources. Ne pas choisir seul : c'est une décision
à porter à l'utilisateur, avec le texte officiel à l'appui.

**E. Pilote par entreprise.** L'entreprise choisit d'activer (décision de
l'utilisateur). Prévoir : marqueur d'entreprise, contrôle serveur qui refuse les
heures sup versionnées pour cette entreprise, retour arrière testé, vérification
après déploiement. Pilote possible **sans heures sup**, accepté par l'utilisateur.

**F. Congés — finitions.** Recalculer les soldes existants de l'entreprise
béninoise (les soldes en base gardent l'ancien chiffre). Vérifier à l'écran les
modales Calcul et Conformité, puis une capture pour validation. Défaut de la
colonne `payroll_settings.currency` (XAF) : décision de schéma à prendre.

**G. Pauses — alignement légal.** Ajouter un domaine « pauses » dans la fiche
Bénin **seulement** si le texte le fixe, sinon l'écrire « non fixé par la loi ».
Corriger la citation « art. 157 ».

## 5. Ce qu'il ne faut pas faire

- Relancer une analyse complète de l'historique : elle a déjà été faite.
- Réécrire les prototypes SQL en migrations applicables sans décision.
- Fusionner une PR de l'autre dépôt (Flutter).
- Modifier la sidebar, `CoqueAdmin` ni `sectionsNavAdmin`.
- Ajouter une maquette sans demande : la maquette validée du Contrat est
  `maquettes/contrat-refonte-A.png` ; les maquettes des modales congés ne sont
  pas validées (elles n'ont pas été reprises : l'écran réel a été codé).

## 6. Quand tu rends ton travail

- Dis ce qui est **vérifié** (tests, build, requête en base), ce qui ne l'est
  pas, et ce qui dépend d'une décision ou d'un autre dépôt.
- N'écris jamais « livré » pour un prototype non installé ou non déployé.
- Une date d'échéance doit être relue à la date du jour (ex. AMO Bénin, 29/10/2026,
  déjà dépassée au 14/12/2026).
