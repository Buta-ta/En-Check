# Recherche intelligente — accès par la marque

## Décision validée le 15 octobre 2026

L'utilisateur remplace la barre permanente par les logos de navigation En-Check
cliquables. Aucun nouveau bouton dans les rangées métier. Les logos décoratifs,
chargements, documents, exports et écrans publics restent inertes.

## Structure et références

- Géométrie de marque inchangée : D-025, `EnCheckBrandMark`,
  `docs/captures/logo/choix-2-tablette-support.png`.
- Navigation conservée : rail et panneau existants ; aucun déplacement du titre,
  de la pancarte ou des actions métier. Aucun bandeau ajouté.
- Dialogue existant et motif de route conservés. Une saisie unique à l'ouverture.
- Bouton de marque transparent, contour de focus avec les jetons existants ;
  nom accessible et aide au survol/focus. Pas de couleurs nouvelles.

## Recette

1. Au repos : ni barre basse, ni espace réservé à celle-ci.
2. Logos de navigation : clic, Entrée ou Espace ouvrent le dialogue, focus saisie.
3. Échap/fermeture : restitue le focus au déclencheur ; brouillon et échange
   conservés dans le même contexte. Nouvelle discussion efface explicitement.
4. Aucun envoi par simple ouverture. Ctrl/Commande K conservé. Une autre
   modale ouverte ne doit pas être recouverte par la recherche.
5. Changement de compte/entreprise, route et expiration : protections existantes
   conservées ; aucune donnée RH dans le stockage persistant.
6. Logo dans le panneau ouvert : remet le focus dans la saisie, sans effacer.
7. Téléphone : navigation accessible et saisie non masquée par le clavier.

## Résultat

Implémenté : fournisseur limité à la coque admin protégée, logos de navigation
explicitement raccordés (rail/panneau, PageHeader, EnTeteBento, Absences, Retards,
Pointages, Pauses, Paie). Les SVG décoratifs restent inchangés et les composants
réutilisés hors coque protégée restent inertes. Logo du rail rendu disponible
même avec entreprise choisie, navigation repliée et sur mobile.

La barre permanente, sa hauteur réservée et sa préférence historique sont
retirées. Le dialogue existant s'ouvre directement et conserve le brouillon et
l'échange à la fermeture ; Nouvelle discussion efface. Focus/clavier, annulation
des requêtes en cours, protection contre les autres modales, changement de
contexte et expiration vérifiés. Adaptation au viewport visuel pour le clavier.

417 tests réussis / 22 fichiers, build et diff check réussis. Lint ciblé des
nouveaux composants et du contrôleur réussi ; aucune erreur/alerte ajoutée
comparée à HEAD. Restent 12 erreurs lint préexistantes dans quatre composants
hérités. Audit charte global NON CONFORME : 2 conformes / 3 écarts / 7 manuels /
3 non applicables.

Captures Chromium clair/sombre 1440 et formats 390/320 :
`docs/captures/recherche-logo/`. Aucun débordement horizontal ni erreur JS.
Montage des vrais composants avec données simulées, sans validation production,
RLS ou clavier physique mobile. Les captures ne constituent pas une refonte de
la présentation héritée du dialogue.
