# État de reprise et vérification documentaire Bénin / Togo

## Suppression : modèle isolé, non activé

`supabase/preparations/conventions-suppression/modeleReprise.js` est une machine d'états expérimentale sans accès au coffre : un appel ambigu interdit une relance ou une constatation prématurée, et seule une réponse tardive corrélée permet d'aller à la vérification. L'objet présent ou une vérification impossible conduisent à une intervention humaine. L'absence constatée n'identifie pas l'auteur d'une suppression. Trois tests locaux vérifient ces transitions.

**Ce modèle ne résout pas les opérations concurrentes réelles.** Aucun verrou serveur, corrélation de réponse, journal persistant, fermeture des dépôts en vol ni action Storage ne sont implémentés ici. Le modèle suppose un mécanisme atomique partagé qui reste à concevoir et à coordonner. Après un crash, l'incertitude peut rester bloquée ; il ne prévoit pas de relance automatique. Le prototype SQL antérieur reste non déployable : ne pas l'appliquer.

## Bénin : seconde reproduction de l'article 9

La [reproduction PDF hébergée par un tiers](https://www.tagumjoel.com/wp-content/uploads/2020/02/benin-cct.pdf), article 9, comporte les mêmes trois durées que la [transcription WageIndicator](https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/) : 15 jours pour les travailleurs occasionnels, saisonniers ou temporaires, un mois pour les agents d'exécution, trois mois pour la maîtrise, les cadres et assimilés. Le PDF décrit aussi la distinction CDD/CDI pour le renouvellement.

Il s'agit de deux reproductions secondaires dont l'indépendance éditoriale n'est pas établie, et non de deux originaux signés. Le PDF contient des anomalies de transcription, notamment un passage manifestement incomplet après le paragraphe sur le renouvellement. Ni cette corroboration ni la [notice NATLEX](https://natlex.ilo.org/dyn/natlex2/r/natlex/fe/details?p3_isn=73371) ne suffisent à établir l'authenticité de la copie, les modifications ultérieures, la version en vigueur ou l'applicabilité à une entreprise. Le rattachement reste une proposition, sans changement de fiche ou de règle.

## Togo : lecture partielle utile au parcours heures

La reproduction [interprofessionnelle 2011 diffusée par NATLEX](https://natlex.ilo.org/dyn/natlex2/natlex2/files/download/94353/TGO-94353.pdf), article 32, décrit des tranches hebdomadaires, des conditions propres à la nuit, aux dimanches et jours fériés, et une assiette de calcul définie. Cette lecture va au-delà du sommaire précédemment consulté, mais ne prouve ni actualité, ni application à une entreprise, ni articulation avec les textes légaux ou une branche. Les horaires précis et la demande de l'employeur figurent parmi les faits à examiner ; aucun taux n'est intégré ni appliqué.

La [reproduction zone franche](https://natlex.ilo.org/dyn/natlex2/natlex2/files/download/94808/TGO-94808.pdf), article 1, se réfère explicitement à l'interprofessionnelle et vise les entreprises agréées au statut de zone franche. Son tableau éditorial contient des indications de ratification ambiguës ; il ne faut pas en déduire son statut actuel. Les textes et leurs versions sont distincts, leur articulation effective et leurs signatures restent à vérifier. La consultation PDF a été limitée aux 30 premières pages extraites : l'article 40 interprofessionnel, les annexes et les pages de signature n'ont pas été vérifiés.

## Étapes restantes

Coordonner le protocole serveur et les politiques avant toute migration ou activation ; implémenter une confirmation finale après sécurisation. Poursuivre la recherche de sources authentifiées, d'évolutions et de champs applicables, puis coordonner le raccordement au socle et l'extension pays. Aucun effet paie ni application automatique de ces résultats.
