# En-Check — Dérogations à la charte

Une dérogation n'est pas une préférence : c'est un écart **déclaré, daté, motivé**,
qui restreint l'application de la charte à un écran précis. Elle est numérotée
**DÉR-01, DÉR-02…**, tracée ici, et redevable : à la première rétro de l'écran
concerné, l'écart disparaît.

> **Correction du 18/11 (règle proposée, en attente ta phrase).** Les quatre
> dérogations avaient pris des numéros `D-022` à `D-025`, comme des décisions.
> C'est une faute de tenue : le prochain vrai choix serait devenu « D-026 » alors
> qu'il n'y a eu que 21 décisions, et une dérogation se serait glissée dans la
> série opposable. Un numéro `D-0xx` est réservé à ce que **tu** décides ; une
> dérogation est un constat daté, pas une décision.

Règles :
1. Une dérogation ne porte jamais sur une décision entérinée — elle porte sur un
   écran qui n'est pas encore à la charte (l'état du dépôt, pas la règle).
2. Une dérogation ne se renouvelle pas : date de fin = la rétro de l'écran.
3. Un code en dérogation porte un commentaire `// DÉR DÉR-0x : <objet> — lever à <date/événement>`.

## Dérogations actives

| N° | Ancien n° | Écran | Écart vs charte | Raison | Depuis | Lever à |
|---|---|---|---|---|---|---|---|
| DÉR-01 | D-022 | `src/pages/Dashboard.jsx` (accueil) | Peau « éditoriale chaude » (canvas `#F5F2EB`, accent `#BF713B`, Inter) non conforme palette B / peau D ; dashboard non redeviné | D-019 + D-021 : le dashboard vient après Employés ; D-018 : la barre est déjà conforme | 18/11/2026 | Rétro du dashboard |
| DÉR-02 | D-023 | `Employee360.jsx` (modale fiche employée) | Bento kente « #228 » (or/terre), modale hors D-020 | D-019 : les modales sont redevinées en dernier ; la fiche employée est un écran livré le 17/11 | 18/11/2026 | Rétro des modales |
| DÉR-03 | D-024 | Motifs SVG/WebP culturels (bandes, bandeaux) | Couleurs hors palette B | D-007 : les pièces culturelles sont inchangées ; les motifs ne sont pas des surfaces de contenu | 18/11/2026 | Jamais tant que D-007 tient |
| DÉR-04 | D-025 | Anciennes pages non redevinées (Absences, Planning, Paie, Pointages, …) | Peaux pré-charthe (or/terre/crème) | D-019 : une page = une branche ; le dépôt ne passe pas conforme page par page | 18/11/2026 | Rétro page par page |
| DÉR-05 | — | `src/components/FicheEmployeModal.css` (modale fiche employé, 21/11) | Feuille de 940 px, hors des 420 / 560 / 760 de D-020 (et son voile passe à 44 %, conforme) | Le passeport 256 px + deux colonnes de champs ne tiennent pas en 760 ; le fondateur a demandé « garde la même interface » | 21/11/2026 | Rétro du passeport en colonne rabattable |

| DÉR-06 | — | `src/pages/ConfigurationPointeuse.jsx` (suppression de machine) | Trois actions dans la confirmation, hors limite D-020 de deux boutons | Actions existantes conservées à la demande de garder la page et son métier ; décision du fondateur attendue pour déplacer « Mettre en pause plutôt » hors de la fenêtre | 08/11/2026 | Arbitrage du fondateur sur les actions de confirmation |

| DÉR-07 | — | `src/pages/PaieWorkspace.css` (bloc d'en haut, maquette B, 08/12) | Trois `border-radius: 1px` sur les traits de feutre, hors de la liste {6, 8, 11, 12, 999} de D-016 | un trait de feutre est une passe de marqueur, pas un objet : le passer à 6 px arrondirait une trace de marqueur. Le fondateur a choisi la planche où le trait est visible (`maquette-paie-haut-B-intercalaires.png`) | 08/12/2026 | Prochaine rétro du bloc de tête, si la charte admet un rayon de trait |

| DÉR-08 | — | `src/components/EnCheckBrandMark.jsx` (plaque de la marque) | Un disque de fond (`--charte-surface`, rayon 61,5) derrière la marque sur les quatre emplacements à fond espresso | Le boîtier de la tablette est en encre : sur la barre espresso, la marque tombe à **1,04:1** et disparaît. Un logo se doit d'être lisible partout ; le disque est le plus petit fond qui règle ça, et il ne s'allume que là (propriété `plaque`) | 08/12/2026 | Quand la barre latérale passera au sable, ou si la charte admet une version inversée de la marque |
| DÉR-09 | — | `src/components/EnCheckBrandMark.jsx` (traits de l'empreinte) | L'empreinte de la maquette est un dessin au trait à cinq fils ; la marque n'en garde que **trois arcs**, et la coche est en encre au lieu d'être à cheval sur le cadre | À 22–24 px, cinq fils d'argile se referment en pâté et la marque devient une tache (vérifié au rendu, planche `docs/captures/logo/essai-g-3vs2.png`). Trois arcs gardent le blanc entre eux. La coche en encre tient 14,27:1 ; en argile sur sable, 3,64:1 | 08/12/2026 | À la première refonte de la marque, si une version « détaillée » pour le grand format est demandée |

| DÉR-10 | — | `src/pages/HeuresSupplementaires.jsx` et `src/components/EnTeteBento.css` (en-tête sombre) | C7 / D-009 : feutre vert seul lorsque les notifications sont toutes lues ; clignotement continu demandé | Le fondateur a choisi explicitement le vert sans texte visible après présentation de l'option textuelle ; une annonce accessible non visible est conservée, mais ne remplace pas un mot visible | 08/12/2026 | Prochaine rétro de l'en-tête ou décision contraire du fondateur |

| DÉR-11 | — | `AssistantDock` / `assistantDock.css` | Fond terre estompé sans contour extérieur, champ et capsules translucides au lieu des surfaces opaques et du contour 2 px espresso au repos | L'utilisateur a rejeté la barre encadrée et a demandé explicitement « exactement ce rendu » pour la maquette 2 inspiration Skello, puis a validé la maquette 2 « terre, hors en-tête » ; exception locale à l'assistant, palette de jetons conservée, focus clavier visible, sans nouvelle ombre floue | 15/10/2026 | Nouvelle décision visuelle de l'utilisateur ou intégration de cette forme au kit |

| DÉR-12 | — | `src/pages/HeuresSupplementaires.jsx` et `src/components/EnTeteBento.css` (en-tête clair) | C7 / D-009 : feutre vert seul lorsque les notifications sont toutes lues ; clignotement continu | Extension au mode clair demandée par le fondateur ; l'annonce accessible et la réduction du mouvement restent présentes | 08/12/2026 | Prochaine rétro de l'en-tête ou décision contraire du fondateur |

| DÉR-13 | — | `src/pages/Pointages.jsx`, `Retards.jsx`, `Absences.jsx`, `Planning.jsx` et `src/components/VoyantCloche.css` | C7 / D-009 : vert sans texte visible si aucune notification non lue ; clignotement continu | Extension explicitement validée par le fondateur ; annonce accessible, choix personnel et préférence système de mouvement réduit conservés | 08/12/2026 | Prochaine rétro de ces en-têtes ou décision contraire du fondateur |

| DÉR-14 | — | `src/pages/HeuresSupplementaires.css` (contraste sombre) | Contrôle global strict C1/C9/C10 non conforme et captures de recette non disponibles : portes de fusion non satisfaites | Écarts de charte préexistants dans le dépôt ; Chromium du banc ne démarre pas sans bibliothèques NSS. Les contours et icônes modifiés utilisent les jetons existants. | 08/12/2026 | Arbitrage du fondateur sur ces portes et recette visuelle clair/sombre |

| DÉR-15 | — | `PausesLoadingScreen` / `loading/PausesDepointageScene.css` | Mouvement au chargement et zoom cyclique de 2 200 ms, au-delà du mouvement standard de 200 ms sans animation de chargement (§6.1) ; illustration éditoriale approuvée | Demande explicite du fondateur : scène de dépointage option 2, collègues et bureaux visibles, fond animé partagé Employés et effet de zoom ; exception limitée à ce chargement, mouvement réduit et vue fixe au prêt conservés | 15/10/2026 | Nouvelle décision du fondateur ou rétro des écrans de chargement |

| DÉR-16 | — | Messager des en-têtes Heures supplémentaires, Pointages, Retards, Absences et Planning | Illustration éditoriale articulée et séquence de 7,6 s hors mouvement standard ; C1/C9/C10 globaux encore non conformes | Personnage et animation montrés puis validés explicitement ; le fondateur valide la recette et autorise le déploiement. Exception limitée au mode personnel personnage, aucune modification des cadres, réduction du mouvement prioritaire, captures et mesures dans `docs/captures/messager-cadres/` | 15/10/2026 | Nouvelle décision du fondateur ou rétro de ces cinq en-têtes |

Complément DÉR-16 (15/10/2026) : le fondateur demande des textes précis liés
aux notifications réelles, un affichage plus compact dans Retards, puis au clic
le retrait de la lettre et un salut. Réaction de 1,8 s limitée au personnage,
bouton clavier avec focus visible, sans lecture automatique ni ouverture de
panneau. Aucun changement de cadres. Captures clair/sombre et limites :
`docs/captures/messager-salut/`. Contrôle global C1/C9/C10 toujours non conforme.


## Dérogations levées

| N° | Ancien n° | Écran | Levée le | Remarques |
|---|---|---|---|---|
| DÉR-02 (partiellement) | D-023 | La MODALE de la fiche employé | 21/11/2026 | Peau post-it à la charte posée : bandeau de motif et filigrane retirés, contour de 2 px, ombres dures, voile à 44 %, action principale en espresso (l’or ne conduit plus). Reste sous DÉR-02 : le bento or/terre de la PAGE `Employee360.jsx`. L’écart de largeur de la modale est repris sous DÉR-05. |

## Format d'une entrée

```
| DÉR-0x | (ancien D-0xx) | route + fichier | l'écart, en une phrase, avec les valeurs | pourquoi, en une phrase | dd/mm/yyyy | l'événement qui la lève |
```


Complément DÉR-16 — 15/10/2026 : après rejet du texte brut, le fondateur
choisit la maquette A « Mini-fiche courrier » parmi deux rendus. Illustration
accompagnée d'une petite fiche ivoire à enveloppe et double feutre terre.
Contours, couleurs et rayons par jetons ; ombres dures contenues dans le calque,
aucun changement au cadre hôte. Captures : `docs/captures/messager-courrier/`.
