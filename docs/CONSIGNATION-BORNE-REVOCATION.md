# La révocation d'une borne coupe le pointage

> **État au 7 décembre 2026, soir : appliqué, éprouvé, et désormais réparable
> depuis l'écran.**
>
> Trois migrations en production. Le dispositif mord — vérifié en base, pas
> sur parole. L'écran de supervision dit maintenant, en toutes lettres, si
> révoquer coupera le pointage ; le registre super-admin permet de poser le
> lien et de le défaire.
>
> **La borne « Borne 1 » a encore `device_alias = NULL`.** Révoquer ne coupe
> toujours pas son pointage — mais l'écran le dit à côté du bouton, et le
> geste pour y remédier est là. C'est un administrateur qui le pose : la
> décision lui appartient, le serveur l'enregistre.

## Le défaut

L'écran affichait « Révoquer la borne ». Cliqué, la borne passait en rouge,
son heartbeat s'arrêtait — et la tablette continuait de pointer.

```
encheck_borne_revoquer → écrit dans pointage_bornes  (revoque_le)
encheck_punch          → lit   employee_sessions     (jeton → device_id)
```

Les deux ne se parlaient jamais, et les noms ne correspondaient pas :

| Table | Colonne | Valeur |
|---|---|---|
| `pointage_bornes` | `device_id` | `« Borne 1 »` |
| `employee_sessions` | `device_id` | `f9486271-4fcf-445f-a695-a4edb5dfb38f` |

Révoquer coupait la **télémétrie**, pas le pointage. Le pire des états : une
fausse assurance.

## La contrainte qui a dicté la solution

La PWA n'est pas modifiable — son code n'est pas accessible et son
propriétaire ne peut pas le changer. Il n'a pas eu à le faire : la PWA appelle
**déjà**, à chaque démarrage, `encheck_server_time(p_device_id, …)`, qui nous
appartient. Le lien peut donc naître côté serveur.

## Les trois décisions

### 1. Le lien ne se devine pas

Il était tentant de rapprocher « Borne 1 » et `f9486271-…` parce qu'ils se
manifestent à la même minute. C'est un **pari** : plusieurs tablettes peuvent
démarrer ensemble, et une erreur couperait le mauvais appareil.

Le lien se pose par un geste explicite, avec motif consigné — comme toute
intervention sur une borne.

```
encheck_borne_lier_appareil(p_borne_id, p_device_id, p_motif)
```

Garde : `encheck_borne_admin_guard()` (super-admin + MFA). Motif de 5 à 500
caractères, refusé s'il contient un secret (`bs1_`, `bk1_`). Si l'appareil est
déjà rattaché à une **autre** borne, l'appel refuse en nommant cette borne —
sinon on remplacerait un mensonge par un dégât.

### 2. Le garde-fou tient la table, pas une fonction

`encheck_punch` fait 10 800 octets de calcul d'heure, d'ancre et
d'anti-doublon. Le réécrire pour y glisser trois lignes aurait été le meilleur
moyen de casser la paie.

Pire : `attendances` a plusieurs écrivains. Un contrôle posé dans **une**
fonction laisserait passer les autres, et ne survivrait pas à un changement de
client. D'où un déclencheur :

```
attendances_borne_revoquee  →  BEFORE INSERT ON attendances
```

Il s'exécute dans le contexte de l'insertion, en `SECURITY DEFINER` : `anon`
n'a besoin d'aucun droit pour qu'il fonctionne.

### 3. Il ne ferme que la porte des bornes

`encheck_borne_revoquee_pour` ne reconnaît que les appareils qui ont un
`device_alias`. Un téléphone personnel, ou une tablette jamais autorisée,
n'en a pas : la fonction répond faux, et son pointage passe comme avant.

C'est toute la différence entre fermer une porte et murer la maison.

## Ce qui a été vérifié en base, le 7 décembre 2026

| Cas | Attendu | Constaté |
|---|---|---|
| Appareil non lié | passe | **passe** |
| Borne liée, non révoquée | passe | **passe** |
| Borne liée, révoquée | bloquée | **bloquée** |
| Téléphone ordinaire, après révocation d'une borne | passe | **passe** |

Ces épreuves ont tourné dans une transaction volontairement annulée. Contrôle
après coup : 0 borne de test, 0 pointage de test, 1 borne réelle, 3061
pointages réels — intactes.

Deux défauts trouvés par les tests pendant l'écriture, et corrigés :

- `encheck_borne_revoquee_pour` était **appelée mais jamais définie** — un
  remplacement de bloc l'avait effacée. Le déclencheur aurait échoué au
  premier pointage réel.
- **4 fonctions révoquées, 1 seule rendue accessible.** Une fonction sans
  `GRANT` après un `REVOKE` est une fonction morte.

## Le mode strict : déjà en place, et ce n'était pas le sujet

`encheck_settings.punch_mode = 'strict'`. Le nombre de pointages portant une
session valide le confirme :

| Mois | Pointages | Avec session |
|---|---|---|
| Décembre | 4 | 4 |
| Novembre | 36 | 35 |
| Octobre | 109 | 101 |
| Septembre | 231 | 0 |

La bascule a eu lieu fin septembre. Les 2921 pointages « sans session » sont
l'historique d'avant, pas un trou actuel. Rien à changer de ce côté.

## Les trois migrations

| Version | Ce qu'elle fait |
|---|---|
| `20261207210321` | colonne `device_alias`, geste de liaison, déclencheur `BEFORE INSERT` |
| `20261208000003` | `encheck_bornes_lister` rend le lien ; geste de **déliaison** |
| (correctif) | `anon` retiré de `lier`, `délier`, `revoquer` |

### L'écran, désormais

**Supervision** — une huitième colonne, « Pointage ». Elle dit « coupé » ou
« non coupé », avec le nom de l'appareil ou « aucun appareil rattaché ». Une
alerte en tête remonte les bornes non liées : *« Révoquer ne coupera pas le
pointage — aucun appareil rattaché »*.

**Registre super-admin** — le lien s'affiche sous chaque borne, et deux gestes
apparaissent : « Rattacher l'appareil » (en tête quand il manque, contour
plein) et « Détacher l'appareil ».

> ⚠️ **Délier ne révoque pas.** C'est un retour en arrière assumé : la borne
> redevient « non liée » et ses pointages repassent. Le présenter comme une
> révocation déguisée aurait été pire que le défaut d'origine.

### Le texte qui avait menti

« La borne ne pourra plus se connecter ni synchroniser. » Vrai pour la
télémétrie, faux pour le pointage. Il dit maintenant la vérité de **cette**
borne — coupure annoncée si un appareil est rattaché, mise en garde sinon.
Un test interdit le retour de la phrase exacte.

## Un piège de droits, trouvé en appliquant

`revoke all ... from public` **ne suffit pas**. Mesuré en base juste après
l'application : `anon` pouvait encore exécuter le geste de déliaison.
Supabase accorde ses droits à `anon` et `authenticated` par des `GRANT`
explicites, que `PUBLIC` ne couvre pas. Corrigé en nommant les rôles, et
étendu aux gestes voisins. Vérifié : `anon = false`, `authenticated = true`.

## Éprouvé en base, dans une transaction annulée

```
lie = OK        → le pointage passe
révoqué = bloqué → le déclencheur mord
délié = OK      → le pointage repasse
```

Puis : 0 résidu de test, 1 borne réelle, 3061 pointages réels — intacts.

## Ce qui reste ouvert — à dire, pas à masquer

1. **La liaison n'est pas posée sur « Borne 1 ».** L'écran le dit et le geste
   existe ; il manque la décision.
2. **Le changement d'appareil.** Réinstaller la PWA ou changer de navigateur
   crée un nouvel identifiant, non révoqué. La révocation reste définitive
   pour l'appareil **connu**.
3. **L'identifiant à rattacher doit être connu.** L'écran ne peut pas le
   deviner : `mobile_devices.app_version` est `NULL` partout, donc aucune
   preuve ne relie un appareil à une borne. Un humain décide.

## Fichiers

- `supabase/migrations/20261208000002_borne_lien_appareil_et_revocation.sql`
- `supabase/migrations/20261208000003_borne_lien_montre_et_delie.sql`
- `src/services/__tests__/revocationBorneCoupePointage.test.js` (8 tests)
- `src/services/__tests__/borneLienEcran.test.jsx` (16 tests, 3 sabotages)
- `src/services/bornesSupervision.js` — `etatDuLien`, `lienDeLaBorne`

---

## 9 décembre — supprimer une borne ne rend pas la parole à sa tablette

**Le défaut, trouvé en suivant la base et non l'écran.**

Révoquer coupait bien le pointage. Mais « Supprimer » était actif juste à côté,
sur la même ligne, dès que la borne était révoquée. Une fois la ligne
`pointage_bornes` partie, plus aucun `device_alias` ne reliait la tablette à
quoi que ce soit : le déclencheur ne trouvait plus de borne révoquée et
**laissait passer**. La révocation s'évaporait au moment le plus naturel, le
nettoyage.

Vérifié en base : `pointage_borne_events` n'a aucune clé étrangère vers
`pointage_bornes`. Le journal gardait l'action, pas l'identifiant que la
tablette envoie. L'information nécessaire au refus était détruite avec la borne.

**Le correctif** — `20261209000001_borne_supprimee_reste_revoquee.sql` :

- nouvelle table `pointage_bornes_revoquees` : l'identifiant de la tablette,
  l'entreprise, la date où le refus a commencé. **Aucun secret, aucune
  empreinte de jeton** ;
- `encheck_borne_revoquee_pour` consulte désormais **deux** endroits : les
  bornes vivantes et ce souvenir ;
- `encheck_borne_supprimer` transmet le souvenir **avant** de détruire la ligne ;
- `encheck_borne_lier_appareil` efface la dette quand le même appareil redevient
  une borne autorisée — sans cette sortie, on aurait fabriqué la borne
  éternellement maudite, et le réflexe aurait été de purger la table à la main.

**Ce qui ne change pas** : la suppression reste interdite sur une borne encore
active, exige super-admin + MFA et un motif. La table du souvenir est en RLS
sans politique, sans aucun droit pour `anon`, `authenticated` ni `PUBLIC`.

**Vérifié en base le 9 décembre** : table inaccessible directement ; identifiant
inconnu → `false` (aucun dégât) ; identifiant présent au souvenir → `true`
(refus) ; les deux bornes actives restent `false` (elles pointent).
