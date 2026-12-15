# Préparation des horaires — ne pas appliquer

Ces fichiers sont des prototypes SQL testés localement, déplacés hors de
`supabase/migrations` afin qu'un déploiement de migrations ne les applique pas
par inadvertance. Ils ne constituent pas une bascule opérationnelle : les
lecteurs métier, les anciens écrivains et l'application Pointage ne sont pas
harmonisés, la protection des droits doit être éprouvée avec de vraies sessions,
et l'ancien accès anonyme aux horaires reste à fermer après migration du client.

Les tests PGlite les lisent ici. Avant toute mise en production, finaliser et
revoir la solution, tester la transition complète, puis créer de véritables
migrations déployables dans l'ordre adéquat. La lecture de fiche déjà appliquée
reste quant à elle dans `supabase/migrations`.
