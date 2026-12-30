# Choix d'une convention et profil personnalisé — conception

## Intention validée

Depuis **Mon entreprise → Mes informations**, proposer un choix de convention lié au pays de l'entreprise et, à terme, appliquer explicitement les règles vérifiées dans les contextes concernés. Si la convention recherchée manque, permettre un profil personnalisé : l'entreprise peut proposer ses propres dispositions ou s'inspirer de clauses identifiées, sans prétendre qu'une convention tierce s'applique du seul fait de l'emprunt. Loi, conventions obligatoires et choix volontaires restent distingués. La validation de cette direction ne valide ni les maquettes ci-dessous ni une activation immédiate de paie.

## Maquettes à confirmer

- [Choix dans Mes informations](maquettes/maquette-entreprise-choix-convention.png) : liste liée au pays, source, statut et activation distincte. L'image est indicative : l'étiquette « SIRET » et le numéro affiché ne conviennent pas comme identifiant béninois ; utiliser les libellés et valeurs réels de la fiche pays, sans inventer de numéro.
- [Composition d'un profil](maquettes/maquette-composer-profil-conventionnel.png) : distinction loi, convention et choix, brouillon et simulation. L'affirmation de l'image selon laquelle toutes les données proviennent de textes officiels est trop générale : afficher pour chaque élément sa source et son niveau de preuve, y compris transcription ou déclaration entreprise. La date et la mention « brouillon enregistré » sont fictives et ne prouvent aucun enregistrement.

Sélection d'une image parmi des variantes ne vaut pas validation du parcours ; attendre l'accord explicite avant développement de ces écrans.

## Raccord avec l'existant constaté

`MonEntreprise.jsx` ouvre `FicheEmployeurModal`. Celle-ci initialise `pays` depuis `entreprise.country_code` et `convention_collective` depuis le texte libre de l'entreprise, puis enregistre ces champs. Le pays sélectionné commande déjà des sections de la modale. Le nom de convention libre ne constitue pas un identifiant versionné ni une validation d'applicabilité ; ne pas l'écraser ou le convertir silencieusement. Les autres champs conventionnels et usages de paie restent à rapprocher avant intégration.

## Contrat cible à concevoir et tester

1. Liste filtrée par pays et version, avec champ, preuves et clauses couvertes. Pays absent, liste vide ou statut inconnu restent explicites ; aucune présélection d'une convention comme applicable.
2. Choix déclaré séparé de la décision d'applicabilité et du profil actif. Afficher les règles légales et les autres textes potentiellement obligatoires selon leur champ ; une convention externe peut être un modèle mais ne devient pas applicable par simple sélection d'une clause.
3. Composition par matière et période : lien vers clause d'origine, valeur choisie, motif, approbateur, conflits et données manquantes. Aucune règle globale « toujours le plus élevé » ; hiérarchie, dérogations et non-cumul nécessitent une analyse par matière et juridiction. Contrôles incomplets ou incertains = pas de garantie de conformité.
4. Brouillon privé, versionnement et simulation isolée, avec explication des sources, des hypothèses et de la couverture des clauses. Accès multi-entreprises, MFA, RLS, fichiers privés et conservation à définir et tester avant tout stockage.
5. Une activation future est une opération distincte, autorisée et tracée, par périmètre et date, après validation juridique, simulation et comparaison de paies. Proposer l'impact et préserver les bulletins historiques ; définir migration, recalculs, concurrence et retour arrière. Aucun changement automatique de paie dans le présent lot.

## Reste

Faire valider les deux maquettes, ainsi que le parcours d'ajout de document ; construire progressivement les contrôles et le stockage isolé ; vérifier sources et avenants, y compris la date de publication au JO AMO encore non confirmée. Ne pas présenter un catalogue incomplet comme exhaustif.
