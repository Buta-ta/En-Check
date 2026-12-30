# Garde du prototype et comparaison documentaire de l'article 66

## Prototype de suppression : protection contre une application accidentelle

Le fichier `supabase/preparations/conventions-suppression/prototype.sql`, hors migrations, s'interrompt désormais inconditionnellement dès le début de sa transaction. Ce garde-fou vise à empêcher une exécution accidentelle du prototype connu comme insuffisant ; il ne rend pas ce prototype sûr. Un test PGlite vérifie que le fichier brut échoue avant création de sa table. Les tests historiques retirent le bloc seulement de leur copie en mémoire, sans changer le fichier et sans tester une base ou le Storage réels. Six tests ciblés et ESLint réussis.

La sérialisation des opérations Storage, la finalisation concurrente et les reprises incertaines restent à résoudre en coordination ; la suppression manuelle demeure indisponible. Aucune migration de production n'a été exécutée.

## Bénin : comparaison ciblée de deux reproductions de l'article 66

La reproduction [PDF hébergée par un tiers](https://www.tagumjoel.com/wp-content/uploads/2020/02/benin-cct.pdf) et la [transcription WageIndicator](https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/) présentent les mêmes éléments suivants à l'article 66 : tranches de jour 12 % de la 41e à la 48e heure et 35 % au-delà, rubrique jour dimanche/férié 50 %, rubrique nuit en semaine 50 % et dimanche/férié 100 %, plage de nuit 21 h–5 h, diviseur 173,33 et décompte hebdomadaire.

Cette comparaison vérifie uniquement le contenu de deux reproductions secondaires dont l'indépendance n'est pas établie : ce n'est ni une copie signée ni une validation de l'actualité, du champ, des cumuls ou de l'applicabilité. L'article vise les **heures supplémentaires**, ce qui n'autorise pas à qualifier comme telles toutes les heures de nuit ou de dimanche à partir d'un total hebdomadaire. Il faut aussi examiner les éventuels régimes d'équivalence, les autres textes applicables et leurs versions, ainsi que le contrat et les faits précis. La [notice NATLEX](https://natlex.ilo.org/dyn/natlex2/r/natlex/fe/details?p3_isn=73371) identifie le texte mais ne certifie pas le contenu lu dans ces reproductions.

Aucune valeur n'est intégrée à un calcul, aucun résultat ni droit n'est déduit ; les règles pays, la fiche et la paie ne sont pas modifiées.

## Étapes restantes

Coordonner un protocole sérialisé et les politiques avant de construire une confirmation de suppression réelle. Rechercher des sources authentifiées, leurs éventuels avenants et champs, puis coordonner le raccordement au socle et l'extension pays. Aucune migration de production sans validation préalable.
