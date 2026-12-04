# Alerte sur les plafonds d'heures des étudiants étrangers (964 h)

**Produit** : En-Check · **Date** : 22 novembre 2026 · **Statut** : recherche terminée, prête à devenir fiche produit
**Objectif** : vérifier si les concurrents français alertent sur le dépassement du temps de travail cumulé des étudiants étrangers / statuts particuliers, et en tirer le design de la feature En-Check.

---

## 1. Résumé exécutif

- **L'opportunité est réelle et occupée par personne.** Aucun concurrent français (OCTIME, Nibelis, Skello, Lucca/Timmi, Kelio, et la couche TPE/PME Netta, Qoobis, Alenvo, Shiftwork, TimeRadar) n'alerte sur le plafond annuel cumulé des étudiants étrangers (964 h). Zéro mention de « 964 h » sur une page produit.
- **Le mécanisme existe dans le marché, mais uniquement pour le forfait jours.** OCTIME et Nibelis documentent « plafond annuel + seuils d'alerte » pour le forfait jour (218 jours/an). Personne ne l'a étendu aux statuts migratoires. Le chemin technique est balisé par leurs propres docs.
- **La demande est documentée.** Communauté Silae (« le client ne sait pas si l'étudiant a déjà travaillé ») et alexia.fr (« URGENT : comptage de quota », étudiant auto-contrôlé 876 h → 970 h = 6 h de dépassement).
- **Le produit peut démarrer avec zéro friction ajoutée.** À l'embauche, l'entreprise demande déjà CV + titre de séjour + carte Vitale. Le titre de séjour contient déjà tout ce dont le compteur a besoin (date, nationalité, type de titre). Aucun document de plus, aucun questionnaire.
- **Le vrai utilisateur est l'étudiant** (sa carte de séjour en jeu) ; l'entreprise est l'intermédiaire détenteur des données. **Le client est l'entreprise** (sa propre amende + preuve de bonne foi en jeu).
- **Positionnement** : « le premier outil qui alerte sur les plafonds cumulés de statut ».

---

## 2. Cadre légal (France)

### 2.1 Le plafond des 964 h

- Étudiant hors UE titulaire d'un titre « étudiant » (VLS-TS validé ou carte de séjour) : **964 h/an = 60 % de 1 607 h** (CESEDA art. L. 422-1 ; Code du travail art. R. 5221-2 11°, R. 5221-26).
- Sous le plafond : **aucune autorisation de travail** — le titre vaut autorisation de plein droit.
- Au-delà : l'autorisation de travail « devient impérative » (R. 5221-3, II, 1°) ; l'employeur a une obligation de vigilance documentée.
- Le plafond est **personnel** : il cumule les heures de **tous les employeurs**.
- Les **heures supplémentaires comptent** (elles apparaissent sur la fiche de paie, vérifiables par la préfecture).
- Pas de plafond hebdomadaire : l'étudiant peut faire 35 h/sem en vacances, 10 h/sem en semestre, tant que le total annuel reste sous le plafond.

### 2.2 Mécanique du compteur

- Décompte sur **12 mois à compter de la date de délivrance / validation du titre — pas l'année civile**.
- **Compteur remis à zéro une fois par an, par année de validité du titre, avec proratisation** : titre 2 ans → 964 h jusqu'au 30/6 N+1 puis 964 h jusqu'au 30/6 N+2 ; titre de 6 mois → 482 h (document de préfecture).
- Titre < 1 an → plafond proratisé.

### 2.3 Régimes particuliers

- **Étudiants algériens** (Protocole franco-algérien 1968) : **autorisation provisoire de travail (APT) obligatoire dès la 1ʳᵉ heure** + plafond de **50 % de la durée annuelle de travail pratiquée dans la branche**. ⚠️ Le chiffre est **contradictoire entre sources** (822 h 50 chez SKEMA et Groupe Alternance ; 480 h chez Meridiane). Conséquence produit : **le plafond doit être lu sur l'APT, jamais codé en dur.**
- **Contrat d'apprentissage validé OPCO** : exempté des 964 h (peut dépasser).
- **Stages obligatoires intégrés au cursus** : non comptabilisés.
- **Contrat de professionnalisation** : soumis aux 964 h (APT au-delà).
- **Doctorants contractuels** : exemptés.
- **Jurisprudence Cour de cassation (juin 2024)** : la **durée minimale du temps partiel (24 h/semaine) s'applique à l'étudiant étranger** — les 964 h ne sont **pas** une dérogation à ce minimum ; « ce contrat ne pourra donc pas être conclu pour une année complète ». → Le module doit croiser le **plafond annuel** avec la **durée minimale contractuelle** ; l'alerte peut dire « contrat non conforme », pas seulement « quota presque atteint ».

### 2.4 Sanctions et contrôle

- **Étudiant** : retrait ou non-renouvellement du titre, OQTF possible.
- **Employeur** : amende administrative pour emploi d'un étranger au-delà de l'autorisation — **jusqu'à 5 000 fois le taux horaire du SMIC par salarié** (L. 8253-1) ; jusqu'à 30 000 € par salarié en travail non déclaré (L. 8256-2).
- **Contrôle a posteriori** : la préfecture croise les **déclarations DSN de tous les employeurs** au renouvellement du titre ; des refus sont signalés pour des dépassements de **30 à 60 heures**. (Une source 2026 évoque un fichier de croisement « AGORA » et un téléservice « Étudiant-emploi » — signal non vérifié officiellement, ne pas reprendre dans les textes produit.)
- ⚠️ L'affirmation « revalorisation +2,5 % en 2026 (circulaire 10/12/2025) » d'une source (bilingueavocat.fr) est **non vérifiée** — à ignorer.

### 2.5 Les documents (contenu vérifié)

| Document | Nombre d'heures ? | Base légale | Quand |
|---|---|---|---|
| **Attestation employeur** (= attestation France Travail, ex-Pôle emploi, Cerfa 11135*05) | **OUI — mention obligatoire** : heures travaillées par mois + volume hebdomadaire réel (temps partiel) | R. 1234-9 | fin de contrat, quel que soit le motif |
| **Certificat de travail** | **NON** — dates d'entrée/sortie + nature de l'emploi seulement (ni heures, ni mention temps partiel obligatoire) | L. 1234-19 | fin de contrat |
| **Attestation de travail** (d'emploi, pour un tiers, en poste) | **Aucune mention obligatoire** (souvent aucune heure) | non encadrée | cours du contrat, sur demande |
| **Fiche de paie** | **OUI** — heures réellement effectuées du mois | L. 3243-1 | cours du contrat, chaque mois |

### 2.6 Cumul multi-employeurs — l'historique « d'ailleurs »

- **Il n'existe aucun fichier central** : pas d'API, pas de registre national. Chaque employeur déclare sa propre part en DSN ; la préfecture croise au renouvellement. Personne ne peut lire en temps réel les heures faites ailleurs.
- **Obligation du salarié** (droit des salariés multi-employeurs) : transmettre à **chaque** employeur les attestations de temps de travail des **autres** contrats ; la non-remise peut constituer une **faute grave**. L'employeur a **le droit de demander une attestation écrite**, mais **n'a pas accès automatiquement** aux autres contrats.
- **En pratique** : les étudiants tiennent « un tableur Excel, mis à jour à chaque fiche de paie » et conservent les fiches de paie. C'est l'état de l'art du marché.

---

## 3. Paysage concurrent (France)

### 3.1 Verdict

**Aucun produit = compteur cumulé par salarié ancré à la date du titre + statuts migratoires.**

| Outil | Ce qu'il alerte | Plafond statut / 964 h |
|---|---|---|
| **OCTIME** | Compteurs temps réel, alertes durées max / repos, paramétrage CCN | **NON** — mais documente « configurer le plafond annuel de jours travaillés, les périodes de référence et les seuils d'alerte » **en forfait jours** = le mécanisme le plus proche |
| **Nibelis** | « Contrôle automatiquement les plafonds annuels, alerte les managers » (forfait jours Syntec) | NON (forfait jours uniquement) |
| **Skello** | « Alertes légales » = durées maximales, repos, majorations dim/nuit/fériés (CCN HCR 1979) ; 25 000 équipes | NON |
| **Lucca / Timmi Temps** | Alertes dépassements heures supp / repos, forfaits jours et heures | NON |
| **Kelio, Chronos, Factorial, Eurécia, Planday, Combo, So'Horsys** | Alertes durées max réglementaires + paie | NON |
| **TPE/PME : Netta, Qoobis, Alenvo, Shiftwork, TimeRadar** | Alertes basiques ou aucune | **Zéro mention de 964 h** sur tout le périmètre |
| **Paie : Silae, PayFit, ADP** | Déclaration DSN | NON — et la communauté Silae montre le besoin non couvert par le produit |

### 3.2 La nuance clé (creusage)

OCTIME et Nibelis prouvent que le mécanisme **« plafond annuel individuel + période de référence + seuils d'alerte paramétrables » est techniquement réalisable dans leurs moteurs** — et que **ni l'un ni l'autre ne l'a étendu aux statuts migratoires**. La fenêtre est réelle ; le chemin technique est documenté par leurs propres pages produit.

### 3.3 Demande prouvée

- **Communauté Silae** — fil « Travailleurs étudiants étrangers seuil heures (algériens) » : « le plafond est différent pour les étudiants algériens et je trouve des informations contradictoires… **comment faire si le client ne sait pas si l'étudiant a déjà travaillé ou non ?** »
- **Communauté Silae** — fil voisin : demande d'une « liste des salariés étrangers soumis à autorisation de travail » — même territoire, même vide produit.
- **alexia.fr** — questions réelles : « URGENT : comptage de quota d'heures », « Attestation de quota de travail étudiant », alternance + job étudiant ; un étudiant auto-contrôle 876 h (fin novembre) → 970 h (décembre) = **6 h de dépassement**.

---

## 4. D'où viennent les heures « déjà travaillées » ? (le point dur)

- **Pas de source centralisée.** L'historique « chez les autres » n'est lisible par personne, en amont.
- **Les 3 couches** :
  1. **Chez nous** → 100 % automatique depuis les pointages (heures de base + heures supp). Zéro saisie.
  2. **Ailleurs** → la seule mécanique existante : **fiches de paie** (job en cours) et **attestation employeur** (job terminé, total officiel). L'étudiant rapporte les documents ; l'entreprise n'a pas accès.
  3. **Le titre de séjour** → date de délivrance, type, nationalité, APT le cas échéant → fixe régime + période + plafond. **Déjà collecté à l'embauche** (le trio standard = CV, titre de séjour, carte Vitale).
- **Conséquence** : aucun questionnaire d'embauche, aucun document en plus. L'agent note 3 champs tirés du titre (déjà demandé) et le compteur démarre.

---

## 5. Design produit En-Check

### 5.1 Positionnement

« **Le premier outil qui alerte sur les plafonds cumulés de statut** » (étudiant étranger, régime algérien, APT personnalisé).

### 5.2 Principes

- **Les entrées que l'entreprise a déjà** (titre + pointages) → le compteur tourne sans friction.
- **L'étudiant alimente sa part « ailleurs »** (fiche de paie / attestation, optionnel) via l'écran « Mon quota ».
- **L'entreprise reçoit alertes + preuves.**
- **Aucune alerte sans sa source** (règle maison : silence par défaut, chaque alerte cite sa preuve).

### 5.3 Fiche statut par salarié

- Type de titre, date de délivrance, date d'expiration, nationalité, régime (964 h / 50 % algérien / valeur APT personnalisée), APT si présent.
- Compteur : 12 mois glissants depuis la date du titre, **reset 1×/an par année de validité + proratisation**.
- Sources : pointages chez nous (automatique) + heures déclarées « ailleurs » (fiches de paie, attestation employeur, avec pièce jointe et acquit du salarié).

### 5.4 Écran « Mon quota » (portail mobile salarié)

- « **512 h / 964 h** depuis le 12/03 — 7 mois de quota restant ».
- Saisie optionnelle « j'ai travaillé X h ailleurs » (période, employeur, pièce jointe).
- L'étudiant est le seul à en avoir un enjeu personnel → il l'ouvrira ; c'est aussi l'écran qui crée le mot à mot.
- **Décision à trancher** : cet écran vit dans le portail mobile de pointage existant (recommandé) ou en page séparée.

### 5.5 Alertes (toujours défendables)

- **Paliers 80 % / 95 % sur la part « chez nous »** : « 95 % du plafond consommé **uniquement dans nos heures** — risque de dépassement si l'étudiant travaille ailleurs ».
- **Jamais de feu vert sans la part d'ailleurs** : un compteur qui n'a pas les heures d'ailleurs ne doit jamais afficher « tout va bien ».
- **Alerte de fraîcheur** : « dernière fiche de paie / déclaration il y a X jours » — un compteur alimenté par des déclarations est dangereux quand elles deviennent anciennes.
- **Croisement contrat** : minimum 24 h/sem (jurisprudence 2024) → alerte « contrat non conforme ».
- **Projection** : « au rythme actuel, le plafond est atteint le [date] ».
- **Fréquence** : 1 alerte / jour ouvré / salarié maximum.

### 5.6 Attestation de quota (sortie)

- PDF exportable, **mêmes champs que l'attestation employeur** (identité employeur, identité salarié, période, heures par mois, heures supplémentaires) → format officiel reconnu, additionnable à celui des autres employeurs.
- L'étudiant l'emporte chez l'employeur suivant ou à la préfecture ; l'entreprise y trouve sa **preuve de diligence** en contrôle.
- Personne ne produit ce document aujourd'hui — c'est le maillon manquant du circuit attestation → attestation.

### 5.7 Moteur réutilisable

Le squelette « plafond paramétrable par salarié + période + seuils d'alerte » sert aussi pour : l'étudiant **algérien** (50 %, lu sur l'APT), les **APT** précisant un volume, le plafond **saisonnier** (en mois de travail), et à terme le détachement intra-UE. Les « 964 h » ne sont que la première instance, en dur interdit.

---

## 6. Valeur concrète face à l'attestation employeur

L'attestation employeur répond à : *« Combien d'heures ai-je travaillées **chez X, après coup** ? »* — passé, par employeur, document de l'étudiant (chômage).
La feature répond à : *« Est-ce que je (et mon salarié) **vais dépasser** le quota, **maintenant**, et comment je l'empêche / je le prouve ? »* — présent/futur, agrégé, actionnable, document de l'employeur.

| Cas | L'attestation | La feature |
|---|---|---|
| **Job en cours** (temps réel) | N'existe pas (émise à la rupture seulement) | « 612 h / 964 h, plafond atteint le 22 mars au rythme actuel → réduire 3 h/sem » |
| **Multi-employeurs** | Une par employeur, additionnée à la main (l'erreur documentée) | Agrégation automatique du total |
| **Multi-sites du même groupe** | Aveugle (intra-entreprise) | Vue temps réel tous sites — seul l'outil qui possède le pointage multi-sites peut le voir |
| **Risque légal employeur** | Document pour l'étudiant, ne fait rien pour l'employeur | Prévention de l'amende (L. 8253-1) + preuve de bonne foi en contrôle |

**Limite à assumer** : la feature ne garantit pas le total global (la part d'ailleurs n'entre que par l'étudiant). Cette limite existe pour n'importe quel tableur. La feature ajoute : heures chez nous automatiques, calcul, alerte, action, multi-sites, preuve employeur.

---

## 7. Pourquoi l'employeur achète (argumentaire ordonné)

1. **Éviter une amende qui tombe sur lui** — 5 000 × SMIC horaire par salarié (L. 8253-1) : le seul argument chiffrable en €.
2. **Multi-sites** : seul le détenteur du pointage multi-sites voit le dépassement interne au groupe.
3. **Preuve de bonne foi** : historique d'alertes datées + attestation de quota, remis en contrôle DREETS/préfecture.
4. **Zéro temps RH, zéro erreur humaine** (contre le tableur Excel).
5. **Levier de rétention** : « on protège ta carte de séjour » + un écran que l'étudiant va réclamer.

---

## 8. Risques et points ouverts

- **Chiffre algérien contradictoire** (822 h 50 vs 480 h) → lire sur l'APT, valeur par défaut seulement.
- **« AGORA » / « Étudiant-emploi » / « +2,5 % 2026 »** → non vérifiés officiellement, exclure des textes produit.
- **Pas de garantie du total global** → textes d'alerte honnêtes (« notre part »).
- **Croisement 24 h/sem** (jurisprudence 2024) → règle à implémenter, jurisprudence à re-confirmer au moment du dev.
- **À trancher** : priorité d'utilisateur (salarié d'abord, employeur intermédiaire) et branchement sur le Radar (détecteur « Plafond ») après les décisions D1/D4.

---

## 9. Prochaines étapes

1. **Fiche produit** dans `identite/` : modèle de données, règles de déclenchement, textes d'alerte FR, écran « Mon quota », modèle d'attestation.
2. **Chiffrage d'effort** + branchement sur le Radar existant.
3. **Validation terrain** : 2–3 cibles (restauration/commerce multi-sites) — le pitch, c'est l'amende.

---

## 10. Sources

**Cadre légal**
- Juritravail — Embaucher un étudiant étranger : autorisations et procédures — https://www.juritravail.com/Actualite/emploi-d-un-etudiant-etranger-conditions-et-procedures/Id/376471
- ADP France — Étudiant étranger : autorisation de travailler — https://fr.adp.com
- SKEMA — Peut-on travailler avec un visa étudiant en France ? — https://www.skema.edu/fr/news/peut-travailler-avec-un-visa-etudiant-en-france-conditions-heures-autorisees-et-demarches
- PDF préfecture (via Sciences Po) — titre étudiant, droit au travail, compteur — https://www.sciencespo.fr/students/sites/sciencespo.fr.students/files/prefecture-police-carte-sejour-titre-etudiant-droit-travail.pdf
- Micefa — quota 964 h (PDF) — https://www.micefa.org
- Majj Avocats — jurisprudence temps partiel / étudiant étranger (Cassation, juin 2024) — https://majj-avocats.com/jurisprudence-temps-partiel-duree-minimale-hebdomadaire-de-travail-titre-de-sejour-etudiant/
- Voltaire Avocats — carte « étudiant », 964 h, autorisation impérative au-delà — https://www.voltaire-avocats.com/fr/carte-de-sejour-etudiant-quel-volume-dactivite-salariee-autorisee/
- demarchesetrangers.fr — 964 h : calcul, DSN, sanctions employeur (L. 8253-1) — https://demarchesetrangers.fr/blog/964-heures-travail-etudiant-calcul
- Groupe Alternance — limites d'heures par statut — https://www.groupe-alternance.com/media-alternant/media-alternant-combien-heures-travailler-etudiant-semaine/
- Meridiane — guide étudiant (chiffre algérien 480 h, en contradiction) — https://meridiane.fr/en/blog/travailler-etudiant-etranger-france
- EKIM — embaucher un étudiant étranger (documents à conserver) — https://ekim.fr/comment-embaucher-un-etudiant-etranger-en-cdi-alternance-ou-stage/
- alexia.fr — questions « URGENT : comptage de quota », « Attestation de quota » — (forum étudiant)

**Documents de fin de contrat**
- Swim Legal — attestation employeur vierge, Cerfa 11135*05, mentions obligatoires — https://www.swim.legal/blog/attestation-employeur-vierge-pdf
- DroitClair — attestation France Travail : contenu (heures par mois) — https://droitclair.fr/attestation-france-travail/
- DroitClair — certificat de travail : contenu (pas d'heures) — https://droitclair.fr/certificat-de-travail/
- Cardinal Avocats — certificat de travail, mentions obligatoires L. 1234-19 — https://www.cardinal-avocats.com/actualites/1181/documents-de-fin-de-contrat-le-certificat-de-travail/
- France Travail (officiel) — compléter l'attestation : nombre d'heures travaillées — https://www.francetravail.fr/employeur/vous-etes-un-particulier-employe/vous-cessez-demployer-a-domicile/comment-saisir-en-ligne-lattesta.html
- Fiche-paie.net — attestation de travail vs certificat de travail — https://www.fiche-paie.net/page/attestation-de-travail-et-certificat-de-travail-quelles-differences
- Capital.fr — attestation France Travail : heures travaillées — https://www.capital.fr/votre-carriere/attestation-de-pole-emploi-principe-contenu-et-sanctions-1424270
- EFC Formation — salarié multi-employeurs : obligations d'attestations — https://www.efcformation.com/reussite-efc/social/salarie-multi-employeurs-regles/
- demarchesadministratives.fr — cumul d'emplois : attestation écrite, pas d'accès aux autres contrats — https://demarchesadministratives.fr/demarches/est-il-possible-de-cumuler-plusieurs-emplois

**Concurrents**
- OCTIME — Tout savoir sur le forfait jour (plafond annuel + seuils d'alerte) — https://www.octime.com/tout-savoir-sur-le-forfait-jour/
- OCTIME — Solution GTA — https://www.octime.com/solution-gta/
- Nibelis — cadre forfaits jours Syntec (contrôle des plafonds annuels) — https://nibelis.com/cadre-forfaits-jours-que-dit-la-nouvelle-convention-syntec/
- Skello — industries hotels & catering (alertes légales CCN HCR 1979) — https://www.skello.io/en/industries/hotels-and-catering
- Skello — logiciels de pointage — https://www.skello.io/blog/logiciels-pointage
- Grafe — Lucca / Timmi Temps — https://www.grafe.fr/solutions/logiciel-de-gestion-des-temps/
- Almeria — fiche produit Timmi Temps (PDF) — https://www.almeria.fr/wp-content/uploads/FR-Fiche-Produit-Timmi-Temps.pdf
- Communauté Silae — fil étudiants étrangers / seuil heures (algériens) — https://community.silae.fr/partage-avec-la-communaute-67/index13.html
- Communauté Silae — liste des salariés étrangers soumis à autorisation — https://community.silae.fr/utilisation-du-logiciel-6/liste-des-salaries-etrangers-17831
- Softrh — OCTIME — https://sofrh.fr/octime
