# Notifications des heures supplémentaires — diagnostic et brouillon

## Constat

La page lit les notifications d'entreprise par `encheck_notifications_non_lues`.
Ce mécanisme est distinct de la cloche globale. Les objets de la migration
`20261219000001` et ceux des changements de fondement / taux dont elle dépend
n'étaient pas présents dans la base connectée lors du contrôle en lecture seule.
La production Vercel était configurée sur ce même projet.

## Ce qui est préparé, mais pas déployé

`brouillons/notifications_heures_isolees.sql` prépare seulement une liste
et des lectures individuelles, plus un dépôt réservé au superadministrateur. Il
ne déploie ni les actes ni les taux et refuse de modifier une installation de
notifications préexistante. Accès refusé et réponse invalide ne valent pas
« aucune notification ». Tests PGlite : isolement, refus, lectures individuelles,
permissions, MFA, canal, refus des rôles personnalisés, plafond et installation existante.

**Brouillon incomplet : ne pas appliquer en production ni lancer un `db push`
global.** La notification automatique des heures complémentaires est encore
problématique : le chiffre vient d'un calcul de page, et le texte actuel affirme
que les heures ne peuvent pas être payées, y compris si un taux recevable existe.
La RPC de dépôt existante refuse en outre l'administrateur ordinaire. Déduire
« tout est lu » d'un système dont l'émetteur ne fonctionne pas serait trompeur.
Une source fiable côté serveur et le circuit de création restent à concevoir et
tester ; les notifications antérieures ne peuvent pas être reconstituées.

Le script autonome ne remplace pas la migration historique entière : le suivi
superadministrateur et les notifications d'actes ne sont pas activés. Le pont
avec les actes et les contrôles de sécurité restent à examiner, sans réécrire
les taux ou règles de paie. Toute activation sur la base réelle exige une
validation distincte du fondateur après test isolé et vérification des migrations
concurrentes.

## Vérification complémentaire de la piste des bulletins

`payroll_slips.payload` comporte potentiellement les informations de paie, mais
il ne constitue pas une preuve calculée côté serveur : la production autorise
`authenticated` à insérer et modifier `payroll_slips`, sous réserve des
politiques RLS applicables (notamment appartenance à l'entreprise, canal, MFA
et rôle personnalisé). Le calcul de `heures_en_attente` est effectué par
`PayrollService` dans le navigateur. Les bulletins ne peuvent donc pas être
utilisés comme source de vérité indépendante pour déclencher cette alerte.
Aucune donnée de paie n'a été consultée ou modifiée pour cette vérification.

Le brouillon est rangé hors de `supabase/migrations` pour éviter toute
application accidentelle par un déploiement automatique. Il refuse les rôles
personnalisés tant que leurs permissions n'ont pas fait l'objet d'une revue ;
les tests isolés ne remplacent pas une vérification sur une base de test réelle.

## Rectification du périmètre : voyant de la cloche existante

La demande est un indicateur des seules notifications de pointage et d'heures
supplémentaires de la cloche du Dashboard, et non un nouveau centre de
notifications dans la page. Le circuit spécifique préparé dans la PR 653 a été
retiré. Le voyant réutilise la relève de la cloche (alertes de pointage,
assiduité, conflits, retards et sorties présumées), ses clés de lecture locales,
et ne charge pas les notifications de congés, planning ou commerce. Les
notifications futures classées heures supplémentaires sont incluses si elles
sont produites par la cloche existante ; ce changement ne crée pas un nouveau
producteur d'alertes d'heures supplémentaires.

Les erreurs des sources nécessaires et les réponses bloquées donnent un état
neutre. Le point vert signifie uniquement que les lignes de la cloche sur ce
périmètre sont lues ou absentes, pas qu'aucun dépassement de paie n'existe. Le
marquage de la cloche existante repose notamment sur le stockage du navigateur :
il n'est pas synchronisé universellement entre appareils. Aucun objet SQL n'est
créé, aucune notification historique n'est reconstituée.
