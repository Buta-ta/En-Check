# Jours fériés — calendrier national du Bénin

## Complément du 15 octobre 2026

Demande : donner aux entreprises béninoises un panel complet de jours fériés.
Le catalogue national connecté a été relu avant et après l'écriture :
**11 dates avant, 14 dates pour 2026 après ajout** de Korité, Tabaski et Maouloud.
L'écriture DML a été exécutée via le connecteur Supabase, puis vérifiée par SELECT.
Le script idempotent est conservé dans
`supabase/migrations/20261219130000_feries_benin_lunaires_2026.sql`.
Cette exécution DML directe n'inscrit pas une migration dans l'historique distant.

Ces lignes portent `enterprise_id = null`, `country_code = BJ`,
`is_worked = false`, `is_recurring = false`. Elles sont donc partagées par les
entreprises du pays, sans copie par entreprise. Aucun override, ajout propre,
autre pays ou date préexistante n'a été modifié. Les éventuels choix propres
aux entreprises continuent de s'appliquer. Le taux utilise le défaut existant
de la table : cette livraison n'établit aucune nouvelle règle de rémunération.

## Fondement juridique : textes effectivement ouverts et lus

- [Loi n° 90-019 du **27 juillet 1990**](https://sgg.gouv.bj/doc/loi-90-019/download),
  art. 1 : douze fêtes légales ; art. 2 : elles sont chômées et payées.
  Le PDF extrait expose également l'art. 3 sur les journées nationales.
- [Loi n° 2024-32 du **2 septembre 2024**](https://sgg.gouv.bj/doc/loi-2024-32/download),
  lue intégralement : art. 2, fête des religions traditionnelles le deuxième
  vendredi de janvier ; art. 3, vendredi et jeudi précédent chômés et payés ;
  art. 4, abrogation de la loi n° 97-031 du 20 août 1997.

Soit **14 journées pour 2026**, dont deux pour les religions traditionnelles.
L'ancienne mention « loi 90-019 du 1er août 1990 » était erronée et est corrigée.
Les journées nationales du 16 janvier, 28 février et 8 mars ne font pas partie
de la liste de fêtes légales de l'art. 1. Aucun report automatique de week-end
n'est introduit.

## Catalogue 2026

| Date | Fête | Origine de la date |
| --- | --- | --- |
| 1er janvier | Nouvel An | fixe |
| 8 janvier | Veille de la fête des religions traditionnelles | règle légale |
| 9 janvier | Fête des religions traditionnelles | règle légale |
| **20 mars** | **Korité / fin du Ramadan** | **annonce annuelle** |
| 6 avril | Lundi de Pâques | Pâques + 1 jour |
| 1er mai | Fête du Travail | fixe |
| 14 mai | Ascension | Pâques + 39 jours |
| 25 mai | Lundi de Pentecôte | Pâques + 50 jours |
| **27 mai** | **Tabaski** | **annonce annuelle** |
| 1er août | Fête nationale | fixe |
| 15 août | Assomption | fixe |
| **25 août** | **Maouloud** | **annonce annuelle** |
| 1er novembre | Toussaint | fixe |
| 25 décembre | Noël | fixe |

## Sources annuelles et niveau de preuve

Les niveaux ci-dessous distinguent les textes lus des annonces seulement
rapportées ou indexées. Ils sont également enregistrés dans le modèle codé.

- **Korité, 20 mars 2026 — RESUME_SEULEMENT** :
  [Benin News, 18 mars 2026](https://beninnews.bj/2026/03/18/ramadan-benin-20-mars-2026-ferie-chome-paye/),
  article effectivement ouvert, rapportant le communiqué ministériel et
  reproduisant son scan. Le scan n'a pas été transcrit/lisible par l'outil ;
  ne pas le présenter comme un original intégralement lu.
- **Tabaski, 27 mai 2026 — LU (copie presse)** :
  [communiqué ministériel n° 008 du 22 mai 2026](https://lematinal.bj/wp-content/uploads/2026/05/Communique-portant-fete-de-la-Tabaski.pdf),
  PDF effectivement ouvert et lu, hébergé par Le Matinal. Recoupement :
  [Banouto, 22 mai 2026](https://www.banouto.bj/societe/article/20260522-tabaski-2026-au-benin-le-gouvernement-decrete-la-journee-du-mercredi-27-mai-feriee-chomee-et-payee).
- **Maouloud, 25 août 2026 — RESUME_SEULEMENT** :
  [communiqué sur le domaine officiel](https://www.travail.gouv.bj/open-pdf/communiques/la-journee-du-mardi-25-aout-2026-declaree-feriee-chomee-et-payee-2608245528-259.pdf),
  texte officiel indexé consulté ; l'ouverture directe renvoie une application
  web, pas le PDF. Recoupement effectivement ouvert :
  [Le Béninois libéré, 24 août 2026](https://lebeninoislibere.bj/maouloud-2026-la-journee-du-mardi-declaree-feriee-chomee-et-payee/).
  Des reprises divergent sur la date/signature du communiqué ; seule la date
  fériée concordante du 25 août est reprise ici.

Ces annonces ne prouvent **aucune date pour une autre année**. Les originaux
lisibles de Korité et Maouloud restent à archiver pour renforcer la preuve.

## Fonctionnement du modèle et de la page

`CALENDRIER_BJ` est rattaché à la fiche pays BJ. `feriesDuModele()` combine :

- six dates fixes récurrentes ;
- deux journées de janvier calculées ;
- trois journées liées à Pâques (comput grégorien Meeus/Jones/Butcher) ;
- les dates lunaires **publiées pour l'année demandée uniquement**.

Les annonces sont stockées par année dans `lunaires[].annonces`, avec URL et
niveau de preuve. Elles ne sont ni calculées ni transformées en récurrences.
Une année sans annonce reste dans `nonCalculables` : aucun glissement
silencieux des dates de 2026 vers 2027.

Le modèle importable utilise `feriesAAjouter()` puis les fonctions CRUD
existantes. Après l'ajout national effectué, aucune action entreprise n'est
nécessaire pour créer ces trois fêtes. La page relit la base ; les autres
consommateurs ont un cache mémoire de cinq minutes au maximum.

Le dédoublonnage historique du modèle repose sur la date ; cette livraison
ne refond pas l'identification de plusieurs fêtes coïncidant le même jour.
La gestion historique des règles de janvier avant 2025 reste hors périmètre.
Le chargement, ses zooms, son pourcentage et son animation ne sont pas modifiés.

## Vérifications

- Tests du modèle : 14 dates en 2026, dates et preuves des trois annonces,
  non-récurrence, absence d'extrapolation vers 2027, complément de 11 à 14,
  second import vide, conservation des calculs fixes/Pâques/janvier.
- Test SQL sur PostgreSQL embarqué PGlite : deux exécutions donnent 14 lignes
  nationales, parité avec le modèle, aucun changement des témoins entreprise
  et pays étranger, compatibilité du dédoublonnage avec le code BEN.
- Relecture réelle du catalogue national Supabase après écriture : 14 lignes
  pour 2026, toutes chômées. Ceci n'est pas une recette d'authentification/RLS
  de chaque entreprise ni un audit rétroactif des bulletins déjà émis.
