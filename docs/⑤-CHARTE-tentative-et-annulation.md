# ⑤ CHARTE — ce que j'ai essayé, ce que j'ai mesuré, et pourquoi je n'ai rien livré

**Résultat : la charte est inchangée. `2 conformes · 3 en écart · VERDICT NON
CONFORME` — exactement comme avant ce round.**

Ce document existe parce qu'un travail tenté puis annulé **doit laisser une
trace**, sinon le prochain round le retentera à l'identique.

---

## Ce qui a été fait, dans l'ordre

1. **C7 mécanisé** — le contrôle « aucun statut par la couleur seule » était
   classé « à l'œil ». Je l'ai rendu mesurable.

   Première version : **0 élément examiné, verdict PASS**. Ma nomenclature
   supposée (`.badge-success`) n'existe pas dans le dépôt. Un contrôle à vide
   qui rassure — pire qu'un contrôle absent.

   Deuxième version, sur la vraie nomenclature (`.dk-badge--neutre`,
   `.est-actif`) : **1 alerte**, `DashboardKenteAnalytics.jsx:116`.
   Vérification faite : **fausse alerte**. Le badge affiche « MàJ », et mon
   extracteur perdait les accents. Un `'—'` est aussi un texte lisible.

   **Conclusion : C7 reste « à l'œil », et c'est honnête.** Une regex ne sait
   pas ce qu'une expression JSX rendra. Le contrôle est revenu à `MANUEL`,
   avec la leçon écrite dans le script pour que personne ne refasse l'essai.

2. **C10 (rayons) et C9 (ombres) corrigés** — 309 rayons hors charte ramenés
   à **0**, 103 ombres floues ramenées à **0**. Le build passait, aucune
   alerte CSS, aucun déséquilibre d'accolades.

3. **Puis tout annulé.** Raison ci-dessous.

## Pourquoi j'ai annulé

Un test existant verrouille la maquette :

```
src/services/__tests__/employesEquipesTaches.test.jsx:1014
  expect(carteEquipe).toContain('border-radius: 16px')
  expect(carteTache).toContain('border-radius: 14px')
```

`16px` et `14px` **ne sont pas dans la liste de la charte** `{6, 8, 11, 12, 999}`.
Autrement dit : un écran porte une maquette validée qui contredit D-016.

Ma substitution mécanique a ramené ces valeurs à `12px`, et le test est tombé —
correctement, il faisait son travail.

**Et c'est là que j'ai dû m'arrêter.** Trois raisons, dans l'ordre de gravité :

1. **Je ne peux pas regarder le résultat.** Le sandbox n'a pas d'accès à
   `cdn.playwright.dev` : impossible d'installer un navigateur, donc aucune
   capture. J'avais 55 fichiers CSS modifiés et **aucun moyen de vérifier que
   l'application restait belle**. Décider à l'aveugle qu'un écran validé est
   « aussi bien » en `12px` qu'en `16px` n'est pas une décision, c'est un pari.

2. **Un conflit existe entre D-016 et la maquette.** Il ne se tranche pas
   depuis le code : soit la maquette a raison et D-016 doit tolérer `14` et
   `16`, soit la charte a raison et la maquette doit être refaite. C'est une
   décision de design, pas un nettoyage.

3. **La mesure ne vaut rien sans le regard.** Un taux de conformité de 60 %
   avec des écrans cassés vaut moins que 40 % avec des écrans justes.

## Ce qu'il faudra pour le faire vraiment

- **Un accès à un navigateur.** `npx playwright install chromium` échoue ici
  (`ECONNRESET` sur `cdn.playwright.dev`). Avec un navigateur : capture avant
  / après sur les 5 écrans les plus vus, comparaison côte à côte.
- **Une décision sur le conflit ci-dessus.** Tant qu'il est ouvert, toute
  correction automatique de C10 cassera un test — et aura raison de le faire.
- **Un ordre de grandeur pour les ombres.** Passer 103 ombres floues en ombres
  dures change visiblement la profondeur de toute l'interface. C'est peut-être
  souhaitable (D-016 le dit), ce n'est sûrement pas neutre.

## Ce qui reste vrai

- Le script `charte-check.mjs` porte désormais, en commentaire, la mesure des
  deux tentatives de mécanisation de C7. C'est la seule chose que ce round
  laisse de durable sur la charte : **la connaissance de ce qui ne marche pas.**
- Les trois écarts restants sont **mesurés, chiffrés et reproduisibles** :
  `node scripts/charte-check.mjs`.
- Ce n'est pas une dette ignorée. C'est une dette qu'on ne peut pas payer
  depuis ce sandbox.
