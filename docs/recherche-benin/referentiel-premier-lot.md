# Documents RH et référentiel conventionnel : premier lot préparatoire

## Modale à valider

[Proposition d'ajout dans Documents RH](maquettes/maquette-ajout-convention-documents-rh.png). L'image est une maquette, pas un écran existant ; la sélection de la variante ne vaut pas validation du parcours. L'ajout d'une pièce ne confirme ni son authenticité ni son applicabilité, et n'active aucune règle de paie. Dates et qualification sont déclaratives.

## Constat technique

La modale `EnterpriseHrVaultModal` offre un navigateur du coffre et un dépôt privé, mais `ajouterDocumentRh` impose `employeeId`, crée une pièce par salarié et construit un chemin contenant ce salarié. La table et ses contrôles doivent être étudiés dans leur intégralité avant extension : rattacher une convention d'entreprise à un salarié fictif ou rendre un document visible aux salariés par défaut serait inadapté. Réutiliser l'expérience et, après audit des politiques, les mécanismes de stockage existants ; ne pas supposer que les droits du coffre couvrent déjà les pièces d'entreprise. Vérifier droits fins, MFA, suppression et réconciliation en cas d'échec partiel, liens entre entreprises et isolation réelle avant mise en service.

## Inventaire préparatoire

`src/lib/referentielConventions.js` consigne deux textes béninois, leurs versions documentaires, sources et repères contextuels. Ce premier inventaire est statique, limité à des transcriptions partiellement lues et **non raccordé à la paie**. Il ne contient aucune règle déclarée vérifiée, aucun barème calculable ni décision d'applicabilité. Une fin inconnue n'est pas une fin ouverte certifiée. Sources et limites détaillées dans [la matrice](phase-0-matrice-conventions-bj.md).

Il ne constitue pas encore le référentiel persistant demandé : il reste à concevoir une écriture contrôlée et auditée, le versionnement immuable, les droits et la séparation entre données publiques et documents privés, la traçabilité des validations par contexte, les périodes et conflits, et la liaison aux sources du socle existant sans duplication non maîtrisée. Une validation documentaire doit être distincte d'une validation juridique et d'une décision d'applicabilité ; aucun statut « vérifié » sans preuves et responsable identifiés. Tests de sécurité et d'isolation avant usage, puis simulations sans paie avant toute éventuelle activation distincte et explicitement validée.

## Avancement après validation de la maquette

La maquette est validée. Une **migration préparatoire non appliquée** crée une fiche de document conventionnel d'entreprise distincte des fiches de salariés, tout en utilisant le bucket privé RH existant. Le chemin inclut entreprise, déposant et identifiant de pièce ; les politiques prévues contrôlent l'administration, l'entreprise et les droits personnalisés. La lecture exige une fiche existante ; aucun accès salarié n'est prévu. Les fiches sont en lecture/insertion uniquement : suppression, archivage, conservation et récupération des objets orphelins restent à concevoir. Les métadonnées de nom, type MIME et taille restent déclaratives et ne certifient pas le contenu.

Quatre tests PGlite isolés exercent les nouvelles politiques avec des fonctions d'identité simulées : séparation entre entreprises, absence d'administrateur, rôle sans permission, pièce sans objet, immutabilité et objet associé. **Ils ne prouvent pas la sécurité de la base réelle** : il faut encore exécuter les migrations complètes et leurs politiques préexistantes ensemble, tester les accès Storage réels et MFA, l'échec partiel et le nettoyage des objets orphelins (notamment les interactions SELECT/DELETE RLS), puis contrôler les droits effectifs avant tout déploiement. Pas d'application en production ici. L'interface approuvée et le service de dépôt ne sont pas encore branchés.

Le référentiel persistant, son workflow de validation et son audit ne sont pas encore construits. L'inventaire statique reste préparatoire. Aucun changement de paie ni simulation nouvelle.
