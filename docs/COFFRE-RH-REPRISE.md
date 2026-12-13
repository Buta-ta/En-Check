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

## Implémentation autorisée : les trois options 2 retenues

La phase de choix est terminée : les trois maquettes sont maintenant implémentées
ensemble. Le paragraphe « pas de nouvelle implémentation » ci-dessus décrit
uniquement le premier commit de retrait du bouton dupliqué.

`EnterpriseHrVaultModal` est l’unique dialogue documentaire :
- coffre en tableau avec dossiers, filtres, toggles et actions groupées ;
- envoi fichiers/destinataires en deux colonnes avec reprise sans duplication ;
- corrections globales en boîte de réception et détail avant/après.

`EmployeeHrDocumentsHub` n’est plus un second écran : simple adaptateur vers le
même modal pour l’ancienne URL et l’accès individuel. Depuis une fiche, la personne
est présélectionnée pour l’envoi et son coffre est filtré, avec retour à toutes les
personnes. Les corrections restent globales. Le CSS de l’ancien hub est supprimé.

Les dossiers configurables, sous-dossiers, règles de partage/échéance, archivage,
restauration, suppression confirmée et qualification juridique explicite sont
conservés. Les repères juridiques existants sont extraits sans changement de règle
ni de texte dans un composant partagé. Les noms/matricules du tableau sont joints
à la lecture documentaire, y compris pour les personnes absentes de l’annuaire
actif. Aucun droit SQL ou stockage n’est assoupli.

Captures et limites de recette : `docs/captures/coffre-rh-reprise/README.md`.
Aucune nouvelle migration production n’a été appliquée pour cette refonte.
