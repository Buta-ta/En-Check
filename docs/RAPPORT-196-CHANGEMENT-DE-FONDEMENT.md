# Rapport 196 — Quand la loi arrive après l'entreprise

**Branche** `arena/723c0479-en-check` · **Base** round 195 (`724dfd4`)
**Suite** 436 fichiers · 6 240 tests verts · `vite build` OK

---

## Le besoin, tel que formulé

> « Sur des cas où c'est à l'entreprise de prendre la décision, il faudrait que côté
> superadmin on puisse transformer une règle d'entreprise établie en l'absence d'une
> loi ou convention en règle légale, si un jour on retrouve le texte de loi ou une
> convention qui touche à ce cas — tout en informant l'entreprise de l'évolution. »

## Les trois arbitrages validés

| # | Question | Décision retenue |
| --- | --- | --- |
| ① | Qui demande ? | L'**administrateur de l'entreprise** fait la demande au **superadministrateur** |
| ② | Quand ça s'applique ? | Le **superadministrateur choisit la date**, mais **la nouvelle règle ne vaut pas pour le passé** |
| ③ | Qui accepte ? | **Hausse comme baisse** : demande de confirmation à l'entreprise. Une fois confirmée, le superadmin applique. Il garde la possibilité d'appliquer **sans confirmation** — mais doit motiver, et l'entreprise est informée |

---

## 🔴 Le choix de conception qui commande tout : un ACTE, pas une mise à jour

La tentation était de « promouvoir » la règle — changer sa `nature` de `entreprise` en
`convention` dans la table. Un `UPDATE` d'une ligne, et c'est fini.

**C'est faux pour toujours.** La paie de mars 2026 aurait alors été calculée selon une
règle présentée comme conventionnelle alors qu'en mars 2026 **aucune convention
n'existait**. On réécrit le passé, et l'écart ne se voit plus nulle part.

**Ce qui a été construit à la place** : une table d'actes
(`encheck_changements_fondement`) qui ne touche **aucune ligne existante**. L'acte :

1. enregistre le fondement retrouvé (référence, article, preuve, date de lecture) ;
2. fige l'ancien taux, le nouveau, et le **sens** du changement ;
3. porte l'étape, les auteurs et les dates de chaque transition ;
4. **produit une nouvelle version** datée, chaînée à l'ancienne via `remplace_id` ;
5. laisse l'ancienne intacte, avec sa nature d'origine.

**Vérifié par un test sur un Postgres réel** : après application, l'ancienne règle a
toujours `nature = 'entreprise'` et `taux = 15`, et **deux lignes coexistent** — on peut
répondre à « pourquoi ce salarié a-t-il été payé ainsi en mars ? ».

---

## Le parcours, et ce que chaque étape refuse

```
① L'admin d'entreprise DEMANDE
      refusé si : date dans le passé · article absent · source non lue
                  · règle déjà conventionnelle · fondement incomplet

② L'entreprise CONFIRME ou REFUSE
      refusé si : l'acte n'est plus à confirmer
      refus motivé obligatoire (10 caractères)

③ Le SUPERADMIN APPLIQUE
      refusé si : pas superadmin · date devenue passée · non confirmée
                  · second passage · acte refusé
      voie exceptionnelle : motif ≥ 20 caractères, tracé dans l'acte
```

**Pourquoi seul le superadministrateur applique.** Sinon une entreprise se donnerait un
fondement de droit sans que personne ne vérifie. C'est l'arbitrage ③ — mais inversé :
l'entreprise confirme, elle n'applique pas.

---

## Ce qui est refusé, et pourquoi c'est le bon comportement

| Refus | Raison |
| --- | --- |
| Date d'effet dans le passé | La décision ②. Le motif du refus **nomme la conséquence** : « les bulletins déjà établis gardent leur fondement d'origine » |
| Date devenue passée **entre** demande et application | Des jours ont passé : on ne l'applique pas « de travers », on redemande une date |
| Source non lue | Une promotion non plus ne fonde rien sur une lecture qui n'a pas eu lieu |
| Article absent | Même exigence que pour toute convention : c'est ce qui rend la promotion opposable |
| Application sans confirmation et sans motif | Une règle changée sans accord et sans raison est indistinguable d'une erreur |

---

## ⚠️ Trois fois la même erreur, et elle se reproduira

Pendant ce lot, **trois colonnes** ont bloqué l'écriture pour la même raison :
assouplir une **contrainte** ne sert à rien tant que la **colonne** reste `NOT NULL`.
Postgres refuse la valeur avant d'évaluer la contrainte.

Sont tombées dans le piège, dans l'ordre : `source_nature`, `article_cite`,
`source_reference`.

> **La leçon, écrite pour la troisième fois :** quand on relâche une exigence, il faut
> regarder la **contrainte** *et* la **colonne**, et le faire pour **chaque** colonne
> concernée. Un test l'a attrapé chaque fois — pas la relecture.

---

## Ce qui n'est pas fait

- **L'écran** de demande / confirmation / application n'existe pas encore. La logique
  (23 tests) et la base (17 tests) sont prêtes ; l'interface du parcours attend.
- **La notification de l'entreprise** (courriel ou in-app) n'est pas branchée : l'acte
  la *prépare* (`motif`, `avertissement` de la voie exceptionnelle), il ne l'envoie pas.
- **Les rapports 193 et 194** contiennent toujours les exemples à 10 % / 15 % non
  étiquetés « exemple arithmétique ». Ce n'est pas corrigé.
