# Résumé quotidien — points de contrôle de mise en service

## État de cette branche

La file, la fenêtre, le plafond et le cron ont été installés en production ; la fonction est active ; le cron a été testé puis suspendu avant publication de l'interface, dont l'avertissement actuel annonce encore qu'aucun envoi n'est possible. Aucune entreprise n'a activé son option. Ne pas enlever l'avertissement de test de l'interface avant validation et mise en service effective.

## Sécurité de la file préparée

- Réservation atomique et verrou global pour limiter les résumés à 100 réclamations sur 24 heures glissantes, avec 10 tâches au maximum en parallèle par invocation ; l'unicité reste par entreprise, jour local, type et identité.
- Les tâches en attente depuis plus d'une heure sont annulées au lieu de partir des jours plus tard. Une tâche réclamée n'est pas automatiquement reprise après interruption ou résultat fournisseur incertain : un opérateur doit examiner l'incident pour éviter un double envoi.
- Le worker interroge aussi le compte Brevo avant chaque lot : seul un plan gratuit avec `creditsType=sendLimit` et un solde entier reconnu est accepté ; 100 crédits sont laissés en marge et une réponse inconnue ou indisponible bloque le lot. Une sonde de production temporaire, supprimée après usage, a observé ce format et 297 crédits disponibles. La fraîcheur et le caractère atomique du compteur ne sont pas établis : plusieurs invocations ou d'autres services peuvent consommer simultanément ces crédits. La marge n'est donc **pas une garantie** de protection des autres courriels. Un envoi accepté par l'API peut être mis en attente par Brevo. Il n'y a aucune garantie universelle de livraison à 18 h, ni de résumé quotidien pour plus de 100 destinataires sur 24 h.
- Les tests PGlite simulent les transactions et les permissions, pas des invocations réseau simultanées en production ; la charge et le délai réel de traitement restent à mesurer.

## Blocages avant activation

1. Les politiques consultées en production autorisent les rôles classiques rattachés aux tables de pointages, congés et demandes d’horaires ; la RPC des corrections s’appuie aussi sur l’adresse de la fiche administrateur. Le filtre du worker exige maintenant rôle classique, rattachement actif et concordance d’adresse Auth/fiche, et exclut les rôles personnalisés. Cela ne remplace pas une validation en contexte réel des droits et des restrictions session/MFA, que le service role ne reproduit pas.
2. Tester le parcours complet avec des comptes réels de test et des boîtes maîtrisées, un employé et un administrateur, avec et sans activité, et vérifier l'isolation interentreprises. Un test manuel ciblé sur EN-Nous a envoyé quatre résumés : employé et administrateur, jour récent et jour sans activité (1 janvier 2000). Les quatre ont été acceptés par Brevo ; deux événements de remise au serveur destinataire sont observés pour l'employé, pas encore pour l'administrateur. Le déclenchement à 18 h et l'isolation réelle interentreprises restent à vérifier.
3. Vérifier le quota Brevo réellement disponible et l'utilisation des autres circuits, la gestion des refus et l'observabilité des échecs. Aucune solution gratuite ne peut garantir 18 h pour un nombre illimité de destinataires avec une limite partagée de 300 courriels par jour.
4. Les identifiants des requêtes HTTP du cron sont désormais journalisés sept jours, sans secret ni données personnelles. Le contrôle reste manuel : aucune alerte automatique n'est encore configurée pour les erreurs ou les tâches bloquées. L'option reste désactivée par défaut et ne doit jamais être activée pour une entreprise sans son choix.
5. Vérifier le premier envoi effectif au bon fuseau après l'activation, sans traiter comme livré un message seulement accepté par l'API.

## Déploiement de la fonction

La fonction v3 charge une fois par instance l'artefact de `deploiement.js` depuis `encheck_resume_quotidien_artefact`, table non accessible aux utilisateurs ; le code est vérifié par SHA-256 avant exécution. Le code source est assemblé par `node scripts/assembler-resume-quotidien.mjs`. L'artefact et l'empreinte du chargeur doivent être mis à jour ensemble ; l'absence ou l'altération de l'artefact échoue sans envoi. L'insertion initiale en production a utilisé le contenu du commit `678c67afaf5efa0906ffbd97f57d45ff5004f833`, vérifié avec SHA-256. La migration crée la table mais ne la peuple pas : `node scripts/preparer-resume-quotidien-sql.mjs > artefact.sql` génère le SQL d'installation après assemblage et vérification de concordance avec l'empreinte du chargeur. L'insertion en base nécessite un rôle d'opération privilégié et doit précéder le déploiement du chargeur correspondant.

Le cron a été activé et testé sans activer d'entreprise, puis suspendu dans l’attente de la publication de l’interface mise à jour. Un appel du déclencheur renvoie 200 avec zéro destinataire ; l'absence de secret renvoie 401. Les essais EN-Nous ont temporairement activé son option, puis elle a été remise à false. Le déclenchement automatique à 18 h et la réception du résumé administrateur restent à confirmer.

## Diagnostic opérateur

Le statut `succeeded` de pg_cron signifie que l'appel SQL a été exécuté, pas que l'Edge ou Brevo ont réussi. Avec un rôle d'exploitation autorisé, contrôler les réponses HTTP conservées par pg_net (leur rétention peut être plus courte que celle des identifiants) :

```sql
select e.lance_le, r.status_code, r.timed_out, r.content
from public.encheck_resume_quotidien_execution e
left join net._http_response r on r.id = e.demande_net_id
order by e.lance_le desc limit 100;

select statut, count(*)
from public.encheck_resume_quotidien_file
where cree_le > now() - interval '24 hours'
group by statut;
```

Une réponse manquante ou expirée n'est pas une preuve d'échec ; `quotaBloque`, les `incertains`, erreurs et tâches `en_cours` anciennes demandent une investigation. Ne pas relancer automatiquement les courriels incertains. `accepte` ne signifie pas livré.
