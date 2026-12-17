# Préparation de la bascule — semaine personnalisable

**État : préparation, aucune entreprise activée.** Aucune de ces étapes n'est une instruction de déploiement immédiat. L'utilisateur effectue lui-même tous les tests en production et sur tablette réelle **après achèvement des travaux et fusion** ; d'ici là, seuls les tests locaux et CI sont autorisés.

## Décisions et périmètre

- Pilotes : EN-NOUS et Pharmacie Blanche Gomes, **séparément**, avec autorisation explicite par entreprise. Une bascule n'active aucun autre module : en particulier ne pas activer automatiquement Planning, heures supplémentaires ou fiches de paie chez Gomes.
- Une entrée détermine son jour métier avec le fuseau et la bascule applicables à cette date ; une sortie appartient à cette entrée ; une entrée après sortie ouvre une nouvelle session. Pas de bascule universelle à 04 h.
- Un historique de pause non prouvé reste `inconnu`, jamais assimilé à `sans_pause`. Une erreur, une révocation après bascule ou une identité incertaine ne provoquent pas de repli silencieux.

## Conditions à terminer avant fusion et activation

1. **Données et droits :** photographie autorisée complète de badges, pauses et versions, périmètre salarié/entreprise éprouvé, prise en compte explicite du masquage RLS et volumes ; aucune liste vide ne vaut preuve de complétude sans contrat serveur. Inclure seuils, fuseau et autres sources nécessaires, ou démontrer leur concordance transactionnelle. Le prototype observe les seuils actuels et versions pays, mais ces seuils ne sont pas historisés et le remplissage pays à 1970 ne prouve pas le passé ; ni l'un ni l'autre ne valident un bulletin. Tester écritures concurrentes, coupure, idempotence, restrictions par rôle et absence de fuite.
2. **Paie et lecteurs :** supprimer les écarts entre parcours versionné, Pointages, Planning, rapports et paie avant que des données versionnées puissent être payées. Couvrir périodes à cheval sur la coupure, pauses et absences, heures supplémentaires hebdomadaires, découpes civiles de nuit/dimanche/férié, taux, majorations et arrondis. Les simulations `simulation_hors_paie` ne constituent ni un bulletin ni une validation juridique.
3. **Application Pointage :** finaliser les contrats sélecteur et session, conserver les contrôles d'identité, distinguer les états métier et persister les échecs de synchronisation non réconciliés. Files locales et plusieurs appareils doivent être traités, sans fallback silencieux. Suivi : [#113](https://github.com/Buta-ta/En-Check-App-Pointage/issues/113) et [#114](https://github.com/Buta-ta/En-Check-App-Pointage/issues/114).
4. **Migration et retour :** ordonner les migrations et permissions dans une transaction, conserver le verrou fermé par défaut, vérifier une absence de bascule simultanée ou d'écritures anciennes incontrôlées, préparer un arrêt par entreprise qui n'efface ni les versions ni les files. Une simple révocation ou un retour historique ne constitue pas une réconciliation. Tester panne et rollback localement.
5. **Livraison :** CI complète verte au commit final, migrations et contrat relus, version de l'application et APK identifiés, procédure d'arrêt et responsable désignés. Ne pas demander au fondateur de tester en production avant achèvement et fusion.

## Recette à remettre au fondateur après achèvement et fusion

Établir alors la séquence exacte et les points d'arrêt, sans demander de communiquer de jeton ou donnée personnelle : comparer les modules et droits effectifs, préparer et sauvegarder l'état de chaque pilote, contrôler les dates et les versions, vérifier salarié et borne, nuit/bascule et deuxième session, pause prévue/sans pause/repos/inconnu, file hors ligne puis synchronisation, changement d'identité et réseau, puis confronter les totaux web, rapports et une paie de contrôle. Noter commit, APK, entreprise, cas, résultat et incident sans exposer de secrets.

Ne passer au pilote suivant ou étendre la bascule qu'après validation par le fondateur ; à la moindre donnée manquante, incohérence, refus non réconcilié ou calcul incertain, arrêter le pilote et conserver l'état pour analyse. Les mécanismes réels d'activation et de retour seront ajoutés une fois leurs garanties établies.
