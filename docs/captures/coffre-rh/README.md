# Coffre RH — contrôle du rendu

## Référence approuvée

`docs/design/coffre-rh-maquette-retenue.png` : option choisie par le responsable, puis demande explicite de l’implémenter avec le double feutre.

## Captures navigateur du composant réel

- `clair-1440.png` : envoi, 1440 × 1000, thème clair.
- `sombre-1440.png` : même état, thème sombre et contrôles natifs adaptés.
- `corrections-1440.png` : demandes de tous les employés, sans sélection préalable.
- `mobile-390.png` : 390 × 844, pied d’action visible, corps défilable.

Ces images ne sont **pas** des images générées : Chromium a rendu `EnterpriseHrVaultModal` avec ses vraies feuilles CSS. Les personnes, les réponses réseau et le fichier sont des données de test ; ce ne sont pas des captures de production authentifiée. Les droits et l’isolation sont testés séparément sous PostgreSQL (PGlite).

Contrôles navigateur : aucune erreur JavaScript ; sur mobile, largeur de page 390 px pour 390 px disponibles ; largeur intérieure du corps 347/347 px ; bas du pied à 830 px pour une hauteur de 844 px.

## Fonctionnement

- Entrée **Documents RH** dans l’en-tête de l’annuaire.
- Trois onglets : coffre, envoi de documents, demandes de correction.
- Notification globale et compteur **à traiter** dès l’ouverture : aucune sélection d’employé requise. « À traiter » signifie `pending`, pas « non lu » ; aucun accusé de lecture n’est inventé.
- Actualisation à l’ouverture, au retour dans la fenêtre, toutes les 60 secondes et après décision ; bouton Actualiser manuel.
- Dépôt multi-fichiers vers plusieurs personnes, métadonnées facultatives, partage explicite (privé par défaut).
- Un envoi partiellement réussi peut être repris sans doubler les paires fichier/personne déjà envoyées pendant cette ouverture.
- Les demandes en attente sont toutes chargées ; les 100 dernières décisions sont consultables globalement, l’historique complet restant dans les fiches.
- Pages de 25 lignes pour les documents et les corrections.

## Déploiement

Appliquer **avant le frontend** la migration `supabase/migrations/20261216090000_enterprise_hr_vault.sql` : dossier facultatif et RPC d’administration globale. Elle conserve les contrôles d’accès entreprise et rôle personnalisé ; aucune ouverture de la table de corrections en lecture directe et aucun bucket public.

Aucune migration n’a été exécutée sur la production pendant ce travail.

## Vérifications

- 39 tests ciblés verts (UI, services, SQL du coffre et corrections), puis 35 repassés après les derniers ajustements UI.
- Suite complète : 407 fichiers, 5 765 tests verts et un échec de timing dans la contre-épreuve préexistante de `sequenceEmissionInformationsSql.test.js` (deux appels traversent une seconde). Ce fichier repasse isolément : 7/7. Aucun correctif hors périmètre n’a été fait pour ce test.
- ESLint standard sur les composants et services touchés : aucune erreur ni avertissement.
- Porte ESLint du dépôt : aucune erreur, 7 avertissements préexistants.
- Build Vite/PWA : OK ; avertissement de taille des chunks préexistant.
- Audit charte strict : toujours non conforme à l’échelle du dépôt ; **aucun nouvel écart** par rapport au commit de base (3 796 couleurs en dur, 106 ombres floues, 322 rayons hors liste, identiques avant/après). Le nouveau CSS utilise exclusivement les couleurs des jetons et des ombres sans flou.
