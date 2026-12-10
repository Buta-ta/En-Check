# Préparer la structure réelle de l’organigramme

Ces fichiers sont des **gabarits vides**, pas des données de l’entreprise. Remplissez-les uniquement à partir de votre organigramme validé, puis transmettez-les pour préparer la saisie/import.

## Fichiers

- `hierarchie_principale.csv` : un rattachement hiérarchique principal par salarié (laisser `manager_ref` vide lorsqu’il n’y en a pas).
- `responsabilites_secondaires.csv` : une ligne par relation secondaire. `relationship_type` doit être `functional`, `project`, `temporary` ou `other`. `label` est facultatif et peut contenir un intitulé libre.
- `niveaux.csv` : niveaux propres à l’entreprise. `level_order` indique l’ordre (du plus large au plus précis).
- `unites.csv` : unités associées à un niveau. `unit_path` identifie l’unité ; `parent_unit_path` reste vide pour une unité racine.
- `affectations_unites.csv` : une ligne par salarié et unité. `assignment_role` vaut `member` ou `lead` ; `is_primary` vaut `true` ou `false`.

## Références

Utilisez un identifiant de salarié stable et unique (par exemple le matricule) dans `employee_ref` et `manager_ref`. Les références doivent correspondre exactement entre fichiers. Pour les unités, utilisez un chemin stable et unique dans `unit_path`, par exemple selon les noms réellement validés par l’entreprise ; le séparateur ` > ` peut représenter les unités parentes.

N’inférez pas un responsable à partir du poste, du département ou de l’appartenance à une unité : le rattachement principal et les unités sont des informations distinctes. En cas d’information inconnue, laissez le champ vide ou faites valider la valeur par l’entreprise.

Les fichiers ne contiennent aucun nom ni lien prérempli. Retirez les colonnes sans usage avant de transmettre les fichiers et ne joignez pas de mots de passe ni d’identifiants de connexion.
