# Conventions — intégration au socle et premier lot isolé

## Validation et périmètre

La [maquette du dossier conventionnel Bénin](maquettes/maquette-conventions-benin.png) a été validée par l'utilisateur comme base visuelle. La maquette de vérification a également été validée. Cela ne valide pas les autres parcours ni ne donne une validation juridique. Les écrans complémentaires seront présentés avant codage frontend. Ne pas modifier la page Paie ni l'onglet Préparation.

Le premier lot livre `src/lib/conventionsSimulation.js` et ses tests : fonctions pures, sans base de données, réseau, interface, lecture ou écriture des bulletins, ni calcul de montant. Il n'est pas branché à l'application. La [maquette du détail d'une source](maquettes/maquette-conventions-detail-source.png) a été validée. Un aperçu fictif séparé des deux écrans validés est décrit dans [stockage et aperçu](stockage-acces-et-apercu.md) ; l'ajout de document n'est pas fonctionnel.

## État du socle et contrat d'intégration proposé

| Élément existant vérifié | Articulation envisagée |
|---|---|
| `src/lib/socleVersionne.js` extrait et compare des valeurs numériques ; `encheck_socle_regles` porte pays, domaine, clé, nature, valeur, unité, source, date et chaîne de remplacement. | Conserver le socle pour les valeurs pays qu'il sait représenter. Ne pas y faire entrer une grille d'entreprise ou une incertitude comme une valeur chiffrée générale. Les écarts restent visibles. |
| `encheck_socle_sources` porte une référence, un type, un niveau de lecture et une date, sans distinguer à lui seul authenticité, version, champ et applicabilité. Une source lue exige une date de lecture dans le schéma actuel. | Relier une future version de convention à des sources existantes lorsque leur portée et leur type conviennent ; ne pas inventer une date pour satisfaire la contrainte. Les transcriptions et pièces privées ont besoin d'une représentation adaptée, à concevoir avant stockage. |
| La migration `20261217090000_socle_lecture_entreprise.sql` prévoit lecture des règles légales et sources par les administrateurs reconnus, et maintient les règles entreprise/nominatives fermées. Le service `baremeDuSocle.js` contient des commentaires plus anciens disant le contraire. L'état effectif d'une base donnée n'a pas été interrogé dans ce lot. | Vérifier les migrations appliquées et autorisations réelles avant branchement. Ne pas utiliser un commentaire ancien comme preuve d'une interdiction actuelle ; ne pas déduire qu'une règle privée peut être placée dans le socle : celui-ci ne porte pas d'identifiant entreprise/salarié. |
| `baremeDuSocle` est appelé par `HeuresSupplementaires.jsx` ; `payrollService.js` utilise par ailleurs son propre parcours de décompte. | Ne pas présenter le socle comme unique moteur de toute la paie. Aucun appel de la simulation vers ces parcours et aucune modification de leur comportement. |
| Fiches employeur/employé : `convention_collective` est un texte libre ; les données de catégorie et échelon existent séparément. `payrollService.js` lit `company_collective_agreement` des paramètres pour le libellé du PDF. | Préserver les données historiques et chaque contrat existant. Un futur rapprochement sera proposé à l'utilisateur, jamais converti silencieusement en convention vérifiée ; les différences entre champs entreprise, salarié et paramètres restent à inventorier avant migration. |

## Contrat des fonctions livrées

`controlePeriodeConvention({debut, fin, effet, finEffet})` accepte des dates civiles ISO valides, bornes inclusives. Les états distinguent période hors bornes fournies, chevauchement, dans les bornes fournies et à vérifier. Une fin inconnue ne signifie jamais durée illimitée ; même dans les bornes indiquées, le résultat ne prouve ni signature ni application juridique. Dates invalides et bornes inversées restent à vérifier.

`simulerDossierConvention({scenario, debut, fin})` n'accepte que deux scénarios fictifs explicitement sélectionnés :

- `en_nous_sans_convention_propre` : rappelle que l'absence déclarée d'une convention propre ne prouve pas l'absence d'autres textes ; fournit une piste générale à vérifier.
- `absu_historique` : transcription prenant effet au 01/01/2015, statut ultérieur inconnu ; ne l'attribue pas à EN NOUS, ne calcule pas de salaire, n'utilise pas la grille historique.

Les réponses indiquent `sansEffetPaie`, leurs limites et des liens documentaires. Elles ne constituent pas une photographie persistée, un catalogue juridique complet, une validation d'applicabilité, ni une simulation de bulletin. Une période historique saisie reste à vérifier même après la date d'effet lorsque la fin de validité est inconnue.

## Prochain contrat de stockage — proposition, non migration

1. Catalogue versionné : instrument, version, état, dates distinctes et degré de certitude, champ, sources et références d'annexes, sans suppression ni remplacement des lignes anciennes. Prévoir correction rétroactive avec date de connaissance séparée de date d'effet.
2. Dossier privé : identifiant entreprise obligatoire, périmètre et périodes, déclaration de l'utilisateur, pièces et niveaux de preuve. Les données nominatives et documents privés ne vont pas dans les sources lisibles globalement.
3. RLS et RPC : vérifier à chaque lecture/écriture l'accès actif à l'entreprise avec les primitives existantes ; filtrer aussi salariés et objets de stockage. Tester les accès refusés, les rôles et le contexte multi-entreprise avant toute migration de production.
4. Simulation persistée éventuelle : entrée minimale, références de versions, hypothèses, résultat et moment de création en enregistrement indépendant et immuable ; aucune relation qui écrase un bulletin. Définir conservation et permissions avant réalisation.
5. Activation future : contrôles informatifs séparés, comparaison explicable, vérification juridique, opt-in et stratégie de retour arrière avant toute incidence de paie. Pas de bascule silencieuse.

## Étapes restantes

Poursuivre l'inventaire public ; dessiner et valider les parcours de choix des textes, ajout de pièce et détail des sources, salarié/classification et simulation ; détailler et tester le schéma et l'isolation avant tout stockage. Ensuite seulement, connecter les contrôles informatifs et une simulation indépendante, puis envisager une activation de calcul après validation distincte. La date JO AMO et les avenants non retrouvés restent non confirmés.
