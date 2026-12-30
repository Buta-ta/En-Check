# Conventions — stockage et aperçu isolé

## État et validation

La maquette du dossier et celle de vérification ont été validées. Le parcours [simulation historique](maquettes/maquette-conventions-simulation.png) a également été validé. La [maquette de classification](maquettes/maquette-conventions-classification.png) est sélectionnée mais attend une validation explicite. Son texte et ses dates dans l'image sont indicatifs, non une preuve juridique.

`/conventions-apercu` est un premier aperçu réservé par le routeur au super-administrateur. Il montre exclusivement des données fictives, permet d'ouvrir le détail d'une transcription et de revenir au dossier. Il ne sélectionne ni ne lit une entreprise réelle, ne stocke rien, n'envoie aucun document et ne modifie aucune paie. La simulation historique ABSU fictive est désormais connectée à cet aperçu : la période saisie est contrôlée localement, sans montant ni attribution à EN NOUS. Le résultat disparaît si les dates changent ou au retour au dossier. Aucune simulation n’est persistée. L'accès réel et le rendu en session n'ont pas été vérifiés dans ce lot.

## Modèle cible proposé, non implémenté

- **Instrument et version** : pays, type, titre, identifiant stable ; version distincte avec statut de preuve, champ, dates de signature, d'effet, de fin et de connaissance, chacune nullable si inconnue et accompagnée de sa justification. Une fin inconnue n'est pas une fin ouverte confirmée. Historique append-only et liens explicites de correction ou remplacement ; pas d'écrasement des versions ayant servi à une simulation.
- **Source et pièce** : références publiques et niveau de lecture séparés de l'authenticité ; annexes et pages identifiées, date de consultation réellement connue. Une transcription ne devient pas une copie signée. Les pièces privées restent dans un stockage privé par entreprise, jamais dans le catalogue public ou les sources communes du socle.
- **Dossier et déclarations** : entreprise obligatoire ; choix déclarés, périodes et preuve de leur origine, distincts de l'applicabilité juridique. Aucune conversion automatique des champs actuels de convention libre. Données personnelles minimales et classification par salarié à concevoir séparément.
- **Photographie de simulation** : identifiant entreprise, versions exactes, date de connaissance, période, hypothèses, résultat et limites ; créée indépendamment et immuable, sans mise à jour de bulletin. Une correction produit une nouvelle photographie liée à l'ancienne ; les fichiers et les données sensibles ne sont pas dupliqués sans nécessité.

## Accès et frontières à tester

Toute table privée porte l'entreprise et applique RLS pour lectures et écritures, en vérifiant identité administrateur, canal, MFA et accès actif à l'entreprise avec les primitives existantes ; accès anonyme et salarié refusés par défaut. Les clés étrangères composites et contrôles serveur empêchent toute association d'une pièce, d'un dossier ou d'un salarié d'une autre entreprise, y compris via identifiant fourni par le client. Les RPC, si nécessaires, appliquent les mêmes contrôles et ne font pas confiance aux seuls filtres UI. Le catalogue commun ne doit contenir aucune pièce ni métadonnée privée.

Pour les fichiers : bucket privé, politique sur l'objet fondée sur l'entreprise et non sur un nom fourni librement ; contrôler séparément téléchargement, lecture, remplacement et suppression. Définir limites de taille/type, protection contre contenu dangereux, conservation, suppression et journal d'accès avant ouverture. Une URL signée est temporaire, ne doit pas être journalisée comme donnée publique, et sa durée ainsi que la révocation doivent être étudiées.

Tests requis avant migration ou déploiement : accès autorisé et refusé interentreprises pour chaque opération et chaque objet ; utilisateur sans MFA, session employé, anonyme et administrateur sans périmètre ; références croisées ; concurrence et historique ; absence de fuite dans messages d'erreur et URLs ; revue des privilèges et tests sur une base isolée. Les politiques et primitives effectives doivent être inspectées dans l'environnement cible ; aucune migration n'a été créée ni appliquée dans ce lot.

## Étapes restantes

Faire valider classification et ajout de document ; préciser conservation, rôles, confidentialité, versionnement et liaison avec le socle ; implémenter puis tester stockage et isolation localement ; brancher progressivement les contrôles informatifs sans effet sur la paie. Aucune activation de calcul sans décision et validation séparées. Poursuivre la recherche des avenants et de la date de publication au JO AMO, qui restent non confirmés.
