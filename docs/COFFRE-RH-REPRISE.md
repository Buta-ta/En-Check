# Reprise du modal Documents RH

## Correction du périmètre demandée

Le responsable rejette les deux parcours « Documents RH » / « Gestion documentaire ».
La demande porte sur **le modal existant et ses trois onglets**, pas sur la création
d'un second modal ou la seule zone d'envoi. La refonte doit rester au stade image
jusqu'au nouveau choix : deux propositions par onglet.

Consignes explicites :
- même cadre cohérent pour Coffre de l'entreprise, Documents RH et Demandes de correction ;
- fidélité à la maquette retenue, avec le double feutre ;
- **toggles, jamais de cases à cocher** pour la future refonte ;
- demandes visibles globalement sans sélectionner d'employé ;
- supprimer l'entrée « Gestion documentaire ».

## Changements de cette branche

Suppression du bouton dupliqué dans l'annuaire et de son import d'icône devenu
inutile. Test de non-régression : absence du bouton et de sa navigation dupliquée.
Pas de nouvelle implémentation des maquettes et pas de suppression précipitée des
fonctions documentaires existantes pendant la phase de choix.

## Erreur des demandes globales : constat et intervention

Contrôle en lecture seule sur le projet en-check : table des demandes présente,
mais fonction `encheck_admin_enterprise_profile_corrections(uuid)` absente et colonne
`employee_hr_documents.folder_name` absente.

La migration déjà versionnée `20261216090000_enterprise_hr_vault.sql` a été
appliquée via le connecteur (nom `enterprise_hr_vault`), avec rechargement du cache
PostgREST. Vérification après application : fonction présente ; appel autorisé au
rôle `authenticated`, interdit à `anon` ; colonne présente. Les contrôles internes
administrateur/entreprise/rôle personnalisé sont conservés.

Aucune ligne de dossier ou demande existante modifiée. Ce contrôle établit que la
dépendance serveur manquante est installée ; il ne remplace pas un essai dans la
session authentifiée du responsable.
