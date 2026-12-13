# Documents RH — reprise fidèle des trois maquettes choisies

Captures Chromium du composant réel, **données fictives** (pas une session
Supabase authentifiée). Résolution bureau : **1440 × 1000**, mobile : **390 × 844**.
Les simulations de services et le serveur de capture sont isolés hors du code livré.

| Onglet | Clair | Sombre | Mobile |
|---|---|---|---|
| Coffre | `01-coffre-light.png` | `01-coffre-dark.png` | `01-coffre-mobile.png` |
| Envoi | `02-envoi-light.png` | `02-envoi-dark.png` | `02-envoi-mobile.png` |
| Corrections | `03-corrections-light.png` | `03-corrections-dark.png` | `03-corrections-mobile.png` |

## Comparaison avec les références retenues

- Cadres ivoire et double passe de feutre **fine**, sans anciens cadres noirs
  sur chaque panneau. Couleurs, typographie et rayons des jetons En-Check.
- Coffre : bannière globale, dossiers et compteurs, registre/tableau, recherche,
  filtres, actions groupées, pagination et pied.
- Envoi : deux cartes, dropzone, fichier et métadonnées à gauche ; recherche,
  avatars/initiales, matricules et sélection à droite ; partage et pied récapitulatif.
- Corrections : filtres de statut, liste avec sélection latérale, détail à droite,
  comparaison actuellement/proposition, précision employé, réponse et décisions.
- Les cases à cocher et les fautes des images générées sont volontairement
  exclues : **toggles partout**, français corrigé et données réelles en production.
- Les photographies ne sont pas inventées : initiales en l’absence de photo.
- Adaptation mobile en une colonne, défilement interne, pied toujours visible,
  onglets horizontaux et tableau à défilement horizontal.

## Contrôles

- Aucun débordement de la page à 390 px ; 0 case à cocher dans le modal.
- Aucune erreur JavaScript pendant le parcours des trois onglets clair/sombre/mobile.
- **70 tests ciblés verts**, neuf fichiers (React, services, SQL et placement).
- Build Vite/PWA réussi ; ESLint sans erreur, un avertissement préexistant dans
  Employes.jsx.
- Tests React : envoi multiple, reprise partielle sans duplication, sélection
  filtrée, droits de consultation, dossiers et échéances obligatoires, actions
  groupées, qualification, refus/approbation et erreurs avec conservation de réponse.
- Tests SQL/services existants : cloisonnement entreprise, visibilité, RPC globales
  et pagination des lectures. La refonte ne modifie pas leurs droits.
- Audit strict global toujours NON CONFORME sur l’historique du dépôt ; la suppression du CSS de l’ancien hub réduit les compteurs
  C1/C9/C10 : 4084 → 3990 / 109 → 107 / 341 → 328. Aucun nouvel écart de ces catégories.

La vérification visuelle porte sur le code, pas sur la production. La session
connectée du responsable reste à valider après déploiement de la PR.
