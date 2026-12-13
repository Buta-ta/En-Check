# Round 198 — La dette visible, et l'acte qui avait un moteur sans volant

**Ce qui a été codé le 24 octobre 2026, après validation des trois points**
*Suite verte : 441 fichiers, 6 375 tests. Build : 22,7 s.*

---

## 1. Les trois correctifs sur les heures complémentaires

### ① La dette devient une ligne sur le bulletin

`src/lib/detteEnAttente.js` — 18 tests.

Quand aucun taux fondé n'existe, le bulletin porte désormais :

> **Heures complémentaires en attente de taux — 7 h — montant à déterminer**

montant **zéro**, code `heures_complementaires_en_attente`, drapeau `pending: true`.

⚠️ **`amount: 0` et jamais `null`.** Un `null` dans un total de paie se propage en
`NaN` et fait tomber tout le bulletin : le salarié ne serait alors payé de rien, pour une
ligne qui devait seulement signaler.

⚠️ **Une heure payée ne produit jamais de ligne en attente** — sinon on afficherait un
double dû pour les mêmes heures. Et une période partiellement couverte ne remonte que
`heuresNonVersees` : additionner `heures` et `heuresNonVersees` donnerait 14 h de dette
pour 7 h travaillées.

### ② Un bulletin avec une dette ne peut plus être « définitif »

`etatDeCloture` reçoit désormais la dette. Le défaut était silencieux :

| Avant | Après |
| --- | --- |
| « Aucune semaine ne déborde : ce bulletin est définitif » | « 7 h d'heures complémentaires restent à valoriser : ce bulletin n'est pas un solde » |
| `etat: 'complet'` | `etat: 'provisoire'`, `causeProvisoire: 'heures_complementaires_non_valorisees'` |

⚠️ **Ce n'est pas une étiquette d'affichage.** « Complet » est ce qui autorise à clôturer.
Une paie close sur une dette non comptée ne se rouvre pas toute seule.

Le bulletin expose aussi `heures_en_attente` : `payable: false` ne disait pas *combien*
d'heures n'étaient pas payées.

### ③ L'écran nomme le texte manquant

Le motif dit lequel des trois cas s'applique — ils ne se réparent pas au même endroit :
taux absent → l'employeur doit en fixer un ; taux douteux → il faut relire le texte ;
taux horaire inconnu → c'est la fiche du salarié qui manque.

---

## 2. Le sort du `BAREME_REPLI` — les 25/50 sont morts

J'avais recommandé de le garder avec son étiquette. **C'était insuffisant, et l'argument
tient en une phrase : ce n'était pas leur étiquette, c'était leur valeur.**

| | Avant | Après |
| --- | --- | --- |
| `tauxPalier1` | `25` | **`null`** |
| `tauxPalier2` | `50` | **`null`** |
| `seuilHebdo` | `40` | `40` — **conservé** |

- L'article 147 dit **12 %** puis **35 %**. 25/50 n'étaient ni l'un ni l'autre.
- Ils ne venaient d'aucun texte du dépôt. Sur un pays sans fiche lue, ils produisaient un
  nombre crédible et faux — et un chiffre faux qui s'affiche finit par se citer.
- Le **seuil de 40 h reste** : c'est la durée légale de l'article 142, et `tranchesLegales`
  en a besoin pour découper une semaine. Une frontière, pas un taux.
- `null` n'est pas `0 %` : zéro serait une règle, `null` dit « rien n'est fixé ». Les
  confondre ferait payer au taux horaire nu.

Le refus de verser existait déjà (`source !== 'pays'`) et il est conservé. Son motif ne
s'excuse plus d'un défaut : il n'y en a plus.

---

## 3. L'écran de changement de fondement

`src/components/ChangementFondement.jsx` — 19 tests.

`changementFondement.js` existait depuis le round 196, prouvé par 23 tests, avec sa
migration et 17 tests SQL. **Il n'avait pas d'écran** : personne ne pouvait ni demander,
ni confirmer, ni appliquer.

Ce que l'écran refuse :

- **de promouvoir une règle conventionnelle** — la section n'apparaît même pas ;
- **une date passée** — champ borné à demain, *et* refus par `verifierEnvoi` (même
  fonction que la base) ;
- **un article qui ne nomme aucun numéro**.

Ce qu'il montre :

- **l'aperçu du texte que l'entreprise lira**, avant l'envoi ;
- **la promesse sur le passé**, répétée à chaque étape : « aucun bulletin passé n'est
  réécrit » ;
- **l'historique** avec l'ancien ET le nouveau taux — c'est lui qui prouve qu'on n'a rien
  réécrit.

⚠️ **La voie exceptionnelle passe par `appliquerEtNotifier`, jamais par `appliquer`.**
Appliquer en silence est exactement le défaut que ce round ferme.

---

## 4. La notification de l'entreprise

`src/lib/notificationEntreprise.js` (26 tests) + `src/components/BandeauNotifications.jsx`
(12 tests) + migration `20261219000001`.

### Le trou que ça bouche

L'acte dit qui a confirmé et quand. **Il ne disait pas que l'entreprise a été prévenue.**
Et la décision ③ autorise le superadministrateur à appliquer *sans* confirmation : dans ce
cas `confirmee_par` reste vide, l'acte est parfaitement régulier — et parfaitement muet.

> L'entreprise paierait ses salariés sous une règle qu'elle n'aurait jamais vue passer.

### Trois décisions de conception

**Une notification n'est pas un courriel.** Un courriel part, ou ne part pas ; le produit
ne peut pas prouver qu'il est arrivé. Une notification est une **ligne en base** : datée,
lisible, opposable. Le courriel viendra par-dessus — il ne sera jamais la preuve.

**La lecture est par administrateur, pas par notification.** Une entreprise a plusieurs
administrateurs : le premier qui ouvre l'écran ne doit pas faire disparaître l'information
pour les autres. D'où une table `encheck_notifications_lues` plutôt qu'un drapeau.

**Une règle imposée ne se raconte pas comme une règle convenue.** `critique` est réservé à
ce qui a changé sans accord ; `information` à ce qui a été confirmé. Les mettre au même
niveau apprendrait à ne plus regarder ni l'un ni l'autre.

L'écran ne dit jamais « appliqué » tout court pour la voie exceptionnelle — il dit
**« appliqué sans accord de l'entreprise, qui en a été informée »**. Et si l'information
n'est pas partie : **« et l'entreprise n'a pas encore été prévenue »**, en rouge.

### Le pont en base

`encheck_cf_appliquer_et_notifier` applique **et** notifie en un geste, et un trigger pose
`notifiee_le` dans la même transaction. `encheck_cf_confirmer_et_notifier` enregistre un
refus et prévient — mais **une notification qui échoue ne défait pas le refus** : le refus
est l'essentiel, l'échec est signalé et peut être rejoué.

---

## 5. Trois défauts trouvés par les tests, et pas par moi

Ce round a produit trois bugs réels, tous attrapés par la suite.

**① La zone morte temporelle.** `heuresComplementairesEnAttente` était déclarée après son
usage : `ReferenceError`, et le bulletin sortait **sans aucune heure**. Puis, corrigée trop
bas, elle est tombée dans la branche `monthly` — visible du calcul de paie, invisible de
`etatDeCloture`. Il a fallu la remonter avant le branchement par type de contrat.

**② La section vide.** `ChangementFondement` affichait un titre suivi de rien quand il n'y
avait ni taux ni acte. Une section vide se lit comme une panne, et elle décalait la
numérotation des sections voisines — un test de page l'a signalé.

**③ Le test qui mesurait autre chose.** « Un texte récent n'affiche pas de ligne d'âge »
ne passait pas `dateReference` : l'âge était « inconnu », donc l'encadré s'ouvrait. Le test
échouait **avant** ce round. Il est corrigé, et il mesure enfin ce qu'il annonce.

---

## 6. Ce qui reste ouvert

| Sujet | État |
| --- | --- |
| Écran d'administration des notifications côté superadmin | L'écran entreprise existe ; la vue superadmin se limite à l'écran de l'acte |
| Notification d'heures en attente | Le type existe en base (`heures_complementaires_en_attente`), aucun émetteur ne le produit encore |
| Courriel par-dessus la notification | Volontairement absent : la preuve est la ligne, pas le message |
| Arrêté béninois fixant le taux | Toujours à demander au ministère |

---

## 7. En une phrase

**On n'a pas inventé de taux : on a rendu visible une dette qui ne l'était pas, refusé de
déclarer une paie définitive tant qu'elle restait due, et donné un volant à un acte qui
n'avait qu'un moteur — en s'assurant que l'entreprise l'apprenne, y compris quand elle
n'a rien accepté.**
