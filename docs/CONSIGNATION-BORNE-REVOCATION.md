# La révocation d'une borne coupe le pointage

> **État au 7 décembre 2026 : migration appliquée en production.**
> Le dispositif est en place, mais **inerte** tant que la liaison
> borne ↔ appareil n'est pas posée. La borne « Borne 1 » a
> `device_alias = NULL` : révoquer aujourd'hui ne coupe **toujours pas** son
> pointage. C'est le seul geste qui reste à faire, et il appartient à un
> administrateur.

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

## Ce qui reste ouvert — à dire, pas à masquer

1. **La liaison n'est pas posée.** Tant que `device_alias` est `NULL`,
   révoquer reste sans effet sur le pointage. C'est le geste suivant.
2. **Le changement d'appareil.** Forcer la réinstallation de la PWA, ou
   changer de navigateur, crée un nouvel identifiant : la nouvelle empreinte
   n'est pas révoquée. La révocation reste définitive pour l'appareil **connu**.
3. **L'écran ne le dit pas encore.** Rien n'affiche aujourd'hui « cette borne
   n'est pas liée, la révocation ne coupera pas son pointage ». Un bouton qui
   promet plus qu'il ne fait est exactement le défaut qu'on vient de corriger.

## Fichiers

- `supabase/migrations/20261208000002_borne_lien_appareil_et_revocation.sql`
- `src/services/__tests__/revocationBorneCoupePointage.test.js` (8 tests, 1 sabotage)
