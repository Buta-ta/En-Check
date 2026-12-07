# Résumé quotidien — points de contrôle de mise en service

## État de cette branche

La file, la fenêtre, le plafond et le cron ont été installés en production ; le cron est inactif, une fonction transitoire est déployée et aucun résumé automatique n'est actif. Ne pas enlever l'avertissement de test de l'interface avant validation et mise en service effective.

## Sécurité de la file préparée

- Réservation atomique et verrou global pour limiter les résumés à 100 réclamations sur 24 heures glissantes, avec 10 tâches au maximum en parallèle par invocation ; l'unicité reste par entreprise, jour local, type et identité.
- Les tâches en attente depuis plus d'une heure sont annulées au lieu de partir des jours plus tard. Une tâche réclamée n'est pas automatiquement reprise après interruption ou résultat fournisseur incertain : un opérateur doit examiner l'incident pour éviter un double envoi.
- Le worker interroge aussi le compte Brevo avant chaque lot : seul un plan gratuit avec `creditsType=sendLimit` et un solde entier reconnu est accepté ; 100 crédits sont laissés en marge et une réponse inconnue ou indisponible bloque le lot. Une sonde de production temporaire, supprimée après usage, a observé ce format et 297 crédits disponibles. La fraîcheur et le caractère atomique du compteur ne sont pas établis : plusieurs invocations ou d'autres services peuvent consommer simultanément ces crédits. La marge n'est donc **pas une garantie** de protection des autres courriels. Un envoi accepté par l'API peut être mis en attente par Brevo. Il n'y a aucune garantie universelle de livraison à 18 h, ni de résumé quotidien pour plus de 100 destinataires sur 24 h.
- Les tests PGlite simulent les transactions et les permissions, pas des invocations réseau simultanées en production ; la charge et le délai réel de traitement restent à mesurer.

## Blocages avant activation

1. Les politiques consultées en production autorisent les rôles classiques rattachés aux tables de pointages, congés et demandes d’horaires ; la RPC des corrections s’appuie aussi sur l’adresse de la fiche administrateur. Le filtre du worker exige maintenant rôle classique, rattachement actif et concordance d’adresse Auth/fiche, et exclut les rôles personnalisés. Cela ne remplace pas une validation en contexte réel des droits et des restrictions session/MFA, que le service role ne reproduit pas.
2. Tester le parcours complet avec des comptes réels de test et des boîtes maîtrisées, un employé et un administrateur, avec et sans activité, et vérifier l'isolation interentreprises. Un test manuel ciblé sur EN-Nous a envoyé quatre résumés : employé et administrateur, jour récent et jour sans activité (1 janvier 2000). Les quatre ont été acceptés par Brevo ; deux événements de remise au serveur destinataire sont observés pour l'employé, pas encore pour l'administrateur. Le déclenchement à 18 h et l'isolation réelle interentreprises restent à vérifier.
3. Vérifier le quota Brevo réellement disponible et l'utilisation des autres circuits, la gestion des refus et l'observabilité des échecs. Aucune solution gratuite ne peut garantir 18 h pour un nombre illimité de destinataires avec une limite partagée de 300 courriels par jour.
4. Remplacer le chargeur transitoire par une fonction autonome, puis activer le cron seulement après validation de bout en bout. L'option reste désactivée par défaut et ne doit jamais être activée pour une entreprise sans son choix.
5. Vérifier le premier envoi effectif au bon fuseau après l'activation, sans traiter comme livré un message seulement accepté par l'API.

## Déploiement de la fonction

Le runtime a démarré une sonde isolée utilisant `npm:@supabase/supabase-js@2` (supprimée après vérification), contrairement à l'import distant `esm.sh`. Le point d'entrée utilise désormais une version npm épinglée. La fonction contient encore des imports locaux : produire un fichier autonome avant de le fournir au connecteur, par exemple avec `npx esbuild supabase/functions/resume-quotidien/index.ts --bundle --format=esm --platform=neutral --external:npm:* --outfile=/tmp/encheck-resume-edge.js`. La sonde ne valide pas le worker complet.

La fonction de production v2 utilise actuellement `bootstrap-temporaire.ts` : au premier appel de chaque instance, elle charge un artefact GitHub public au commit immuable `678c67afaf5efa0906ffbd97f57d45ff5004f833` et vérifie son SHA-256. Si GitHub est indisponible ou limite les requêtes, elle répond 503 sans envoyer : la disponibilité n'est donc pas suffisante pour activer le cron. Le code métier assemblé est reproductible par `node scripts/assembler-resume-quotidien.mjs`. Les essais ont temporairement activé EN-Nous, puis l'option a été remise à false ; aucune autre entreprise n'a été activée. Le lancement sans secret reçoit 401.
