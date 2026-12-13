# LES AVANTAGES CONCURRENTIELS — où en est En-Check, et dans quel ordre

**Décision du 9 décembre 2026** : couvrir les points qui donnent leur avantage aux
concurrents. Ce document dit ce qui est **fait**, ce qui est **mesuré mais pas fait**,
et l'ordre dans lequel le reste doit venir.

---

## 1. Les huit chantiers, et ce qu'ils valent vraiment

| # | Chantier | Ce que ça change pour l'entreprise | État |
|---|---|---|---|
| 1 | **Origine des règles** (pays / surcharge / personnalisée) | Créer sa règle sans qu'elle soit effacée au changement de pays | ✅ **FAIT** |
| 2 | **Verrou des règles légales** | Ne pas pouvoir « décider » de son taux d'impôt | ✅ fait (module), ⬜ pas branché dans l'écran |
| 3 | **Règles datées** (`effective_date`, `version`) | Une loi de 2026 ne s'applique pas à un bulletin de 2025 | ⬜ **colonnes vides, moteur ne les lit pas** |
| 4 | **Montée de version des règles pays** | Quand la loi change, on voit l'écart sans recalculer | ⬜ rien |
| 5 | **Formules déclaratives** | Un nouveau pays sans redéploiement | ⬜ décision d'architecture |
| 6 | **Groupe / entités multiples** | Consolider plusieurs sociétés | ⬜ rien (pas de table de groupe) |
| 7 | **Établissements** | Distinguer des sites dans un même pays | ⬜ rien |
| 8 | **Déclarations sociales** | DSN/ITS, etc. | ⬜ hors périmètre revendiqué |

---

## 2. Chantier 1 — l'origine des règles (FAIT)

### Le défaut, mesuré

`enterprise_payroll_contributions` et `enterprise_tax_brackets` avaient déjà une
colonne `origine`, avec :

```sql
origine varchar DEFAULT 'pays'
CHECK (origine IN ('pays', 'personnalisee'))
```

Et l'écran d'ajout (`ConfigurationFiscale.jsx`, l. 548-566) **n'écrivait jamais
`origine`**. La base appliquait donc son défaut : `'pays'`.

Conséquence, pour une entreprise qui ajoute sa cotisation :

1. elle saisit « Mutuelle maison, 1 % » → `origine = 'pays'`
2. elle change de pays (ou applique un modèle)
3. `encheck_remplacer_par_modele_pays()` fait
   `delete ... where origine = 'pays'`
4. **la cotisation maison disparaît, sans un mot.**

Le seul moyen de la sauver était d'aller écrire `personnalisee` à la main en SQL.
Autrement dit : **l'entreprise ne pouvait pas exercer le droit que la base lui
donnait.** On voulait « remplacer le pays, garder le mien » ; on avait « tout est
pays, donc tout est remplaçable ».

### Ce qui a été fait

**Migration `origine_regle_pays_surcharge_personnalisee`** (appliquée le 9/12) :
- trois origines : `pays`, `surcharge`, `personnalisee` ;
- `valeur_pays` (jsonb) garde ce que la surcharge remplace ;
- **le défaut de la colonne n'est plus `pays` mais `personnalisee`** : le choix
  sûr. Une ligne dont on ne sait pas d'où elle vient ne doit pas être effaçable ;
- un déclencheur refuse qu'on écrive `origine = 'pays'` sur une règle qui
  n'existe pas dans le modèle du pays.

**`src/lib/origineRegle.js`** — l'origine se **déduit**, elle ne se déclare pas :
- pas de référence pays → `personnalisee` ;
- référence pays + valeurs identiques → `pays` (donc remplaçable) ;
- référence pays + une valeur changée → `surcharge`, avec la valeur du pays gardée.

**Écran** : `handleSaveContribution` lit désormais le modèle du pays **côté base**
au moment d'enregistrer, et écrit `origine` + `valeur_pays`.

### La contre-épreuve (mesurée, pas supposée)

Testée en transaction annulée, puis appliquée. Résultat :

| Ligne | Origine | Au nettoyage du pays |
|---|---|---|
| `CNSS` (du pays) | `pays` | conservée si le pays la garde |
| `VPS` (du pays) | `pays` | **supprimée** — c'est voulu |
| `MUTUELLE_MAISON` | `personnalisee` | **survit** |
| `CNSS_MAISON` (5 % au lieu de 3,6 %) | `surcharge` | **survit** |

Et une tentative d'écrire une cotisation inventée en `pays` est **refusée** par
la base, avec le nom du pays :

> La cotisation « MAISON_TEST » n'existe pas dans le modèle du pays BJ : elle ne
> peut pas être marquée « pays ».

**État de la base après migration** : 20 cotisations, 28 tranches, 7 bulletins —
inchangés. Aucune ligne mal classée (`non_pays = 0` : toutes sont bien des copies
du pays, aucune n'est une création).

---

## 3. Chantier 2 — le verrou (module fait, pas branché)

`refusVerrou()` existe et est testé : une règle `modifiable: false` refuse
l'écriture avec un message qui dit **pourquoi** (« c'est la configuration du PAYS
qu'il faut corriger »).

**Ce qui manque** : aucune configuration de pays ne porte encore ce drapeau. Il
faut décider, pays par pays et règle par règle, ce qui est verrouillé. Exemple
pour le Bénin : barème ITS et taux CNSS verrouillés ; abattement et arrondis
modifiables.

⚠️ **L'absence de drapeau n'est pas une interdiction** — c'est testé. Présumer
verrouillé bloquerait toute personnalisation sur les 22 pays qui n'ont pas encore
de catalogue.

---

## 4. Chantier 3 — les règles datées : le trou le plus grave

**Mesuré** : `countries_payroll_config` a bien `effective_date`, `version`,
`source`, `derniere_verification`. **Et le moteur ne les lit nulle part.**

```bash
grep "effective_date\|\.version" src/services/taxationService.js → 0 résultat
```

État réel des 22 pays : `version = '1.0'` partout, `effective_date` renseignée
pour 3 pays seulement (CI, CM, SN, tous au 2024-01-01), `source` vide pour 18
pays sur 22.

**Ce que ça coûte, concrètement.** Un bulletin de janvier 2026 calculé en
novembre 2026 utilise le barème **d'aujourd'hui**, pas celui de janvier. Si la loi
change en cours d'année, tous les bulletins antérieurs recalculés (rectificatif,
rappel, régularisation) sortiront faux — et faux en silence.

**Ce que font les concurrents** : les règles sont versionnées et datées, et le
moteur résout « les règles en vigueur **pour cette période** », jamais « les
dernières ». Un éditeur résume : *« une paie de mai utilise les taux de mai, et
une correction de mars utilise ceux de mars, la même semaine »*.

**Ce qu'il faut faire** : rendre `effective_date` obligatoire sur les tables de
règles d'entreprise, et faire lire au moteur la version applicable à
`period_start`. C'est le chantier le plus lourd et le plus utile.

---

## 5. Chantiers 4 à 8 — ce qu'ils demandent

**4. Montée de version.** Une fois les règles datées, il faut pouvoir dire :
« votre bulletin d'octobre a utilisé la version 1.0 ; la loi est passée en 1.1 ;
voici ce que ça change ». Le bulletin garde déjà son instantané — la pièce
principale existe.

**5. Formules déclaratives.** Les concurrents encodent les règles en JSON ou dans
un langage maison (JetLang chez PayFit). C'est ce qui leur permet d'ouvrir un
pays sans redéployer. ⚠️ C'est une **décision d'architecture**, pas une tâche :
elle engage les trois prochaines années. À ne pas prendre dans la foulée d'un
correctif.

**6. Groupe / entités multiples.** Aucune table de groupe aujourd'hui. Le marché
(et Odoo explicitement) dit : **une société par pays**, un lien de groupe pour
consolider. Peu de code, aucun impact sur les calculs.

**7. Établissements.** Aucune table non plus. Sert à distinguer des sites **dans
un même pays** (pointage, planning, rapports) — **sans effet fiscal**. À ne pas
confondre avec le pays : voir la note ci-dessous.

**8. Déclarations sociales.** En-Check ne produit pas de DSN ni de déclaration
ITS aujourd'hui. C'est un produit à part entière (formats, calendriers,
organismes). À traiter comme tel, pas comme une case à cocher.

### ⚠️ Sur le pays par établissement : ce n'est pas la bonne réponse

J'ai vérifié ce que font les autres. **Aucun ne fait « un établissement, un pays
différent du siège »** :

- **Odoo** : *« branches always follow the parent company's localization »* et
  *« les entités opérant dans différents pays doivent être des sociétés, pas des
  branches »*.
- **Lucca** : une structure ne peut avoir qu'un plan de paie, et un plan = un pays.
- **SAP** : une zone de paie par pays.
- **PayFit** : un moteur par pays, pas de mélange possible.

Déplacer le pays vers l'établissement serait donc imiter un cas que personne ne
gère, pour un besoin qui n'existe pas encore. **La bonne réponse est la leur :
une société par pays, un lien de groupe pour consolider.**

---

## 6. L'ordre recommandé

1. ✅ Origine des règles — **fait**
2. Brancher le verrou (chantier 2) — petit, il ferme la porte « décider de son impôt »
3. **Règles datées (chantier 3)** — le plus grave, parce que c'est faux en silence
4. Groupe / entités (chantier 6) — petit, sans impact sur les calculs
5. Montée de version (chantier 4) — découle de 3
6. Formules déclaratives (chantier 5) — décision d'architecture, à part
7. Établissements (chantier 7) — seulement si un besoin réel apparaît
8. Déclarations sociales (chantier 8) — produit à part

---

## 7. Reproduire

- Migration : `supabase/migrations/20261209120000_origine_regle_pays_surcharge_personnalisee.sql`
- Module : `src/lib/origineRegle.js` · tests `src/lib/__tests__/origineRegle.test.js` (16)
- Écran : `src/pages/ConfigurationFiscale.jsx`, `handleSaveContribution`
- Fonction de remplacement : `encheck_remplacer_par_modele_pays` (base)
- Contrainte et défaut : `information_schema.columns` sur `origine`
