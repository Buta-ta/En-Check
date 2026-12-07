# La couverture AMO, vue par le salarié

**Date :** 24 octobre 2026
**Objet :** le salarié peut enfin consulter l'assurance dont il paie une part.
**État :** livré, testé, exécuté sur la vraie base.

---

## 1. Le constat, mesuré

Les deux politiques RLS de `employee_amo` créées la veille s'appuient sur
`admin_has_access_to_enterprise` :

```sql
create policy employee_amo_lecture on public.employee_amo
  for select to authenticated
  using (exists (
    select 1 from public.employees e
     where e.id = employee_amo.employee_id
       and public.admin_has_access_to_enterprise(e.enterprise_id)
  ));
```

**Traduction : seul un administrateur peut lire cette table.** Le salarié, lui,
ne voit rien.

Or l'AMO est une assurance dont la part salariale est **retenue sur son
salaire** (décret 2025-672, art. 10). Prélever de l'argent à quelqu'un sans
qu'il puisse vérifier ce qu'il achète n'est pas seulement inconfortable :
c'est intenable le jour où il conteste, et c'est indéfendable devant un
inspecteur.

---

## 2. Pourquoi une fonction SQL, et pas une politique de plus

Une politique RLS devrait exprimer « cet employé est-il celui de la session ? »
dans une clause `using`, en joignant `employees` — **une table que `authenticated`
a appris à ne plus lire** depuis l'audit du 24 octobre.

`get_current_employee()` fait déjà exactement ce travail :

```sql
SELECT id, enterprise_id
FROM public.employees
WHERE user_id = auth.uid()
  AND employee_portal_enabled = true
  AND is_active IS NOT FALSE
LIMIT 1;
```

`encheck_ma_couverture_amo()` la suit. **Et surtout : elle ne prend AUCUN
paramètre d'identité.**

> **Il n'y a pas d'identifiant à falsifier.**
> Changer l'URL, ajouter `?employee_id=`, forger un jeton — rien de tout cela
> ne change la ligne lue, parce que la ligne est choisie par `auth.uid()` seul.

**Droits :** `revoke all` pour `public, anon` ; `grant execute` à
`authenticated`. Un visiteur non connecté n'obtient rien.

---

## 3. Les quatre cas, et pourquoi ils ne doivent jamais se confondre

| Cas | Ce que l'écran dit | Ton |
|---|---|---|
| Chargement | « Lecture de votre couverture… » | neutre |
| **Erreur de lecture** | « Ce n'est pas une absence de couverture : c'est une panne » | rouge |
| **Pas de session** | « Reconnectez-vous » | rouge |
| **Aucune couverture** | « L'AMO est obligatoire : signalez-le à votre employeur » | rouge (alerte) |
| **Montant non renseigné** | « La couverture existe, le prix n'est pas saisi » | ambre |
| **Couvert** | les deux parts, et la retenue du salarié | vert |

> **La faute la plus grave que cet écran pourrait commettre
> serait de dire « vous n'êtes pas couvert » alors que la lecture a échoué.**

Elle est verrouillée par un test (n° 2 de `etatAmo.test.js`) qui ne doit jamais
être affaibli.

**Et le piège du zéro :** sans couverture, l'écran n'affiche **jamais « 0 F »**.
L'AMO est obligatoire — un zéro dirait « rien à payer », ce qui est faux.

---

## 4. Un test qui n'a pas pu être écrit — et qui n'a pas été remplacé par un plus faible

Le test « une panne est dite comme une panne » était impossible à écrire
honnêtement au niveau du composant :

- simuler une panne produit une **promesse rejetée** ;
- React 19 la remonte à `onUncaughtError` et au gestionnaire global de Vitest ;
- **le test échoue avant l'assertion**, quel que soit le traitement du composant.

Le rendu était pourtant **correct** — vérifié à la main en isolant le cas :
l'écran affichait bien *« Votre couverture n'a pas pu être lue »*, et
`NB_ERR=0`.

**Trois contournements ont été essayés et rejetés :** `onUncaughtError`,
`process.on('unhandledRejection')`, rejet différé par `setTimeout`. Aucun ne
supprimait le rejet — ils ne faisaient que déplacer le problème.

**La solution retenue** : sortir la décision d'affichage dans
`src/utils/etatAmo.js`, une **fonction pure**. Neuf tests, aucun React, aucun
effet, aucune horloge.

> Un test qu'on ne peut pas écrire honnêtement ne doit pas être remplacé par
> un test qui passe pour de mauvaises raisons.

Le commentaire laissé à l'emplacement du test retiré dit pourquoi, pour que
personne ne le réintroduise en croyant à un oubli.

---

## 5. Vérifications sur la vraie base

| Contrôle | Résultat |
|---|---|
| Fonction créée | ✅ |
| `SECURITY DEFINER` | ✅ true |
| `authenticated` peut exécuter | ✅ true |
| **`anon` peut exécuter** | ✅ **false** |
| Sans session → `null` | ✅ true |
| Calcul 80/20 (16 000 F/an) | **1 067 F** employeur / **267 F** salarié |
| Identique au moteur de paie | ✅ oui |

Données de test supprimées ; `employee_amo` est revenue à **0 ligne**.

---

## 6. Ce qui reste ouvert

- **Aucune couverture n'est enregistrée pour personne.** La table est vide :
  chaque salarié verra « aucune couverture enregistrée » — et c'est la vérité.
- **Le fichier de déclaration à l'assureur** n'existe toujours pas.
- **L'écran n'a été vu que par 6 tests jsdom.** Il n'a pas été ouvert dans un
  vrai navigateur avec une session employé réelle.
