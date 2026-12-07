/**
 * LA COUVERTURE AMO, VUE PAR L'EMPLOYEUR — table de correspondance et décision
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CE FICHIER EXISTE
 * --------------------------
 * Les deux écrans AMO du produit — `/employee/amo` (le salarié) et l'onglet
 * de saisie (l'employeur) — doivent dire la MÊME chose sur le même salarié.
 * Si l'un affiche « couvert » et l'autre « rien », quelqu'un croit avoir
 * déclaré ce qu'il n'a pas déclaré.
 *
 * La décision vit donc ici, pure, et les deux écrans s'y réfèrent :
 *   · `lireEtatAmo`  → la couverture telle que la BASE la connaît ;
 *   · `partager`     → les deux parts, avec la règle de calcul du moteur.
 *
 * ⚠️ LA RÈGLE D'ARRONDI EST CELLE DE LA BASE, PAS UNE APPROXIMATION
 *
 *   `encheck_ma_couverture_amo()` (migration du 08/12/2026) calcule :
 *       v_mensuelle := prime_annuelle / 12
 *       part_pat    := round(v_mensuelle * pct / 100)
 *       part_sal    := round(v_mensuelle * (100 - pct) / 100)
 *       (arrondi de PostgreSQL : au plus proche, .5 vers le haut)
 *
 *   Le miroir JavaScript ci-dessous reproduit exactement cela, y compris le
 *   départage vers le haut, que `Math.round` ne fait PAS pour les négatifs
 *   (sans importance ici : les montants sont positifs, mais la fonction est
 *   écrite pour ne pas en dépendre).
 *
 *   Pourquoi ce détail compte : 16 000 F/an → 1 333,333… F/mois.
 *     80 % → 1 066,67 → **1 067**      (et non 1 066, que donne une troncature)
 *     20 % →   266,67 → **267**
 *   Une paie qui perd un franc par salarié et par mois ne se voit pas dans un
 *   test ; elle se voit dans un contrôle.
 */

/** Les trois états que la base sait distinguer. Aucun autre n'est admis. */
export const ETATS_AMO = Object.freeze({
  AUCUNE: 'aucune_couverture',
  MONTANT_INCONNU: 'montant_non_renseigne',
  COUVERT: 'couvert',
})

/**
 * Arrondi identique à `round()` de PostgreSQL pour des montants positifs :
 * au plus proche, les demi-francs vers le haut (et non vers +∞).
 * @param {number} valeur
 * @returns {number}
 */
export function arrondiFranc(valeur) {
  if (!Number.isFinite(valeur)) return 0
  const bas = Math.floor(valeur)
  const reste = valeur - bas
  // 0,5 pile (à la tolérance flottante près) → vers le haut.
  if (reste > 0.5 - 1e-9) return bas + 1
  return bas
}

/**
 * Les deux parts mensuelles d'une prime annuelle.
 *
 * @param {number|null} primeAnnuelle  La prime RÉELLE du contrat.
 * @param {number} partEmployeurPct    Entre 80 et 100 (plancher légal, art. 10).
 * @returns {{mensuelle:number, part_employeur:number, part_salariale:number}|null}
 *   `null` si la prime est inconnue — on n'applique JAMAIS le tarif de
 *   référence comme s'il était dû.
 */
export function partager(primeAnnuelle, partEmployeurPct = 80) {
  const prime = Number(primeAnnuelle)
  if (!Number.isFinite(prime) || prime <= 0) return null

  const pct = Number.isFinite(Number(partEmployeurPct))
    ? Number(partEmployeurPct)
    : 80

  const mensuelle = prime / 12
  const partEmployeur = arrondiFranc((mensuelle * pct) / 100)
  const partSalariale = arrondiFranc((mensuelle * (100 - pct)) / 100)

  return {
    mensuelle: Math.round(mensuelle * 100) / 100,
    part_employeur: partEmployeur,
    part_salariale: partSalariale,
  }
}

/**
 * L'état d'un salarié, tel que la base le connaît.
 *
 * ⚠️ `ligne == null` (aucune ligne `employee_amo`) et `ligne.prime_annuelle
 *    == null` (ligne présente, prix absent) sont DEUX choses différentes :
 *    la première est une obligation non honorée (200 000 F d'amende par
 *    salarié, art. 25), la seconde une saisie incomplète. Les confondre
 *    ferait crier au manquement là où il n'y a qu'un champ vide.
 *
 * @param {object|null} ligne  La ligne `employee_amo`, ou null.
 * @returns {{etat:string, prime_annuelle:number|null, part_employeur_pct:number,
 *            part_employeur:number|null, part_salariale:number|null,
 *            date_effet:string|null, organisme:string|null}}
 */
export function lireEtatAmo(ligne) {
  if (!ligne) {
    return {
      etat: ETATS_AMO.AUCUNE,
      prime_annuelle: null,
      part_employeur_pct: 80,
      part_employeur: null,
      part_salariale: null,
      date_effet: null,
      organisme: null,
    }
  }

  const pct = Number.isFinite(Number(ligne.part_employeur_pct))
    ? Number(ligne.part_employeur_pct)
    : 80
  const prime = montantOuNull(ligne.prime_annuelle)

  if (prime === null) {
    return {
      etat: ETATS_AMO.MONTANT_INCONNU,
      prime_annuelle: null,
      part_employeur_pct: pct,
      part_employeur: null,
      part_salariale: null,
      date_effet: ligne.date_effet || null,
      organisme: ligne.organisme || null,
    }
  }

  const parts = partager(prime, pct)
  return {
    etat: ETATS_AMO.COUVERT,
    prime_annuelle: prime,
    part_employeur_pct: pct,
    part_employeur: parts.part_employeur,
    part_salariale: parts.part_salariale,
    date_effet: ligne.date_effet || null,
    organisme: ligne.organisme || null,
  }
}

/**
 * Un montant venu de la base : `numeric` arrive en chaîne ('16000.00'), un
 * champ vide arrive en `''`, une absence en `null`. Trois formes, un seul
 * sens possible — ou `null`.
 */
function montantOuNull(valeur) {
  if (valeur === null || valeur === undefined || valeur === '') return null
  const n = Number(valeur)
  if (!Number.isFinite(n) || n < 0) return null
  return n
}

/**
 * Le résumé d'une liste de salariés, pour l'écran employeur.
 *
 * ⚠️ Ce qui est compté est ce qui reste À FAIRE, pas ce qui est fait :
 *    un employeur qui lit « 16 salariés » n'apprend rien. « 16 sans
 *    couverture » lui dit qu'il est exposé à 3 200 000 F d'amendes.
 *
 * @param {Array<{amo: object|null}>} salaries  Chaque salarié avec sa ligne AMO.
 * @param {number} amendeParSalarie  Montant de l'article 25, par défaut 200 000.
 */
export function resumerCouverture(salaries = [], amendeParSalarie = 200000) {
  let sansCouverture = 0
  let montantInconnu = 0
  let couverts = 0
  let totalPartPatronale = 0
  let totalPartSalariale = 0

  for (const salarie of salaries) {
    const etat = lireEtatAmo(salarie?.amo ?? null)
    if (etat.etat === ETATS_AMO.AUCUNE) {
      sansCouverture += 1
    } else if (etat.etat === ETATS_AMO.MONTANT_INCONNU) {
      montantInconnu += 1
    } else {
      couverts += 1
      totalPartPatronale += etat.part_employeur || 0
      totalPartSalariale += etat.part_salariale || 0
    }
  }

  return {
    total: salaries.length,
    sansCouverture,
    montantInconnu,
    couverts,
    totalPartPatronale,
    totalPartSalariale,
    // Ce que coûte le manquement, tel que la loi le chiffre.
    expositionAmendes: sansCouverture * amendeParSalarie,
  }
}
