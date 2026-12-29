# Raccordement des prêts — points à couvrir avant déploiement

## Parcours distincts constatés dans le dépôt

- L'établissement durable passe par `encheck_paie_bulletin_etablir_v1` et conserve une photographie. Le trigger local de révision compare la révision de la photographie avant insertion.
- La remise collective de `FichesPaie.jsx` appelle directement `encheck_paie_remettre_lot_v1` : elle ne passe pas simplement par la RPC d'établissement ci-dessus. Un raccordement limité à cette dernière oublierait ce parcours, ainsi que l'éventuel remplacement d'un bulletin.
- La finalisation et la remise des rectifications ont des RPC distinctes. Le retrait est encore un parcours distinct. La correction du solde doit suivre l'événement effectif et être reliée à l'original dans chaque cas ; elle ne peut pas être déduite uniquement d'un montant envoyé par le navigateur.
- Le trigger existant sur `payroll_deductions` débite déjà un prêt lié. Une nouvelle écriture ajoutée à la fois au journal et à cette table produirait potentiellement un double débit. Définir explicitement une seule voie de débit et le traitement des échéances déjà présentes.

## Contrôles du montant

`verification_montant_candidat.sql` est un prototype privé non appelé par les parcours de production. Il compare la ligne récurrente à une mensualité, un solde et un brut fournis par un appelant de confiance, et refuse l'absence, la duplication et un montant divergent. Les tests vérifient également arrondis et plafond. **Il ne vérifie pas que les paramètres sont fiables**, ni que tous les prêts applicables sont présents, ni l'absence d'une retenue ponctuelle déjà liée ; il ne doit donc pas être branché seul.

Le calcul actuel utilise `max_percentage_of_net` sur le **brut** (`payrollService.js`) malgré le nom de la colonne. Le prototype reproduit le comportement observé, sans affirmer que cette règle métier est correcte. La validation de la base du plafond et de l'arrondi, notamment en cas de solde fractionnaire, reste nécessaire avant débit réel.

## Conditions de livraison

- Vérifier côté serveur les sources, versions, périodes et montants, ainsi que l'éventuelle retenue ponctuelle déjà liée ; verrouiller les prêts dans un ordre stable.
- Traiter établissement, remise directe, retrait, correction et réponses réseau incertaines sans double débit, avec événements liés et compensations tracées ; ne jamais modifier rétroactivement une photographie.
- Une version candidate de la garde a été testée sans changer ses autres règles, y compris en sous-transaction locale. Il reste à la confronter à la définition et aux droits effectifs, notamment au mécanisme historique d’échéance, puis tester les vrais parcours, la concurrence, les droits et la MFA.
- Coordonner migrations et application après sauvegarde vérifiée ; un prototype PGlite ou un schéma PostgreSQL réduit ne démontre pas la sûreté en production.
