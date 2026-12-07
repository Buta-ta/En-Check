/**
 * FISCALITÉ BÉNINOISE DE LA PAIE — recette 2026
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Ce fichier n'est PAS le moteur de paie. Le moteur reste `taxationService`.
 * C'est le CONTRÔLE : une fonction courte, isolée, sans dépendance à la base,
 * qui dit « voici l'impôt dû » pour un brut donné.
 *
 * POURQUOI CE FICHIER EXISTE
 * --------------------------
 * Le 24 octobre 2026, j'ai calculé l'impôt dû sur neuf bulletins d'EN-NOUS.
 * J'ai dit « 57 557 F retenus en moins ». Ce chiffre était FAUX : j'avais
 * oublié la redevance ORTB due en mars. Un fiscaliste l'a relevé.
 *
 * Une erreur de comptage dans une conversation se corrige. Dans un logiciel
 * qui produit des bulletins, elle se paie en redressement. D'où ce fichier :
 * une seule implémentation, testée, que l'on peut opposer au moteur.
 *
 * AVIS DU FISCALISTE (24 octobre 2026), repris ici :
 *  - cinq tranches, 30 % sur la fraction au-delà de 500 000 F, sans 40 % ;
 *  - assiette = BRUT FISCAL, sans déduction de la CNSS salariale ;
 *  - la CNSS salariale réduit le NET, pas la BASE ;
 *  - base imposable arrondie au millier INFÉRIEUR (CGI art. 514 §4) ;
 *  - impôt arrondi à la dizaine la plus proche (CGI art. 514 §5) ;
 *  - redevance ORTB : 1 000 F en mars, 3 000 F en juin ;
 *    en juin seulement, les revenus imposables ≤ 60 000 F en sont exonérés.
 *
 * ⚠️ CE QUE CE FICHIER NE FAIT PAS, VOLONTAIREMENT
 *  - Il ne déduit PAS la CNSS : c'est la position retenue par le fiscaliste,
 *    et il demande encore la disposition écrite qui l'autoriserait. Tant que
 *    cette confirmation n'existe pas, on applique sa position de travail.
 *  - Il n'applique aucun abattement : le Bénin n'en accorde aucun depuis la
 *    réforme de 2022 (CGI art. 122). Pas de quotient familial non plus.
 *  - Il ne traite pas les éléments exonérés ni les avantages en nature :
 *    « brut fiscal » n'est pas « tout le brut du bulletin » (mot du
 *    fiscaliste). La conversion se fait EN AMONT, dans le moteur.
 */

/** Le barème de l'article 125 du CGI, en vigueur depuis le 1er janvier 2022. */
export const BAREME_ITS_BENIN = Object.freeze([
  Object.freeze({ min: 0, max: 60000, taux: 0 }),
  Object.freeze({ min: 60000, max: 150000, taux: 10 }),
  Object.freeze({ min: 150000, max: 250000, taux: 15 }),
  Object.freeze({ min: 250000, max: 500000, taux: 19 }),
  Object.freeze({ min: 500000, max: null, taux: 30 }),
])

/** Seuil d'exonération de la redevance ORTB, en juin, sur le revenu imposable. */
const SEUIL_ORTB_JUIN = 60000

/**
 * Arrondi de la BASE IMPOSABLE au millier de francs INFÉRIEUR.
 * CGI art. 514 §4. 239 673,74 F devient 239 000 F.
 *
 * ⚠️ CE N'EST PAS UN DÉTAIL. L'oublier gonfle l'impôt de 80 à 150 F par
 * bulletin — mesuré sur les trois bulletins d'EN-NOUS. Sur 8 salariés et
 * 12 mois, cela change le montant déclaré à la DGI.
 */
export function baseImposableArrondie(brutFiscal) {
  const revenu = Number(brutFiscal)
  if (!Number.isFinite(revenu) || revenu <= 0) return 0
  return Math.floor(revenu / 1000) * 1000
}

/**
 * Impôt sur les traitements et salaires, brut, AVANT arrondi.
 *
 * Chaque taux ne s'applique qu'à la FRACTION du revenu comprise dans sa
 * tranche. Appliquer 30 % au revenu entier surimposerait gravement :
 * un salaire de 600 000 F paierait 180 000 F au lieu de 85 100 F.
 *
 * @param {number} brutFiscal revenu imposable mensuel, en francs CFA
 * @returns {number} impôt avant arrondi, en francs CFA
 */
export function itsBrutBenin(brutFiscal) {
  const revenu = Number(brutFiscal)
  if (!Number.isFinite(revenu) || revenu <= 0) return 0

  let impot = 0
  for (const tranche of BAREME_ITS_BENIN) {
    if (revenu <= tranche.min) break
    const plafond = tranche.max == null ? revenu : Math.min(revenu, tranche.max)
    const fraction = plafond - tranche.min
    if (fraction > 0) impot += (fraction * tranche.taux) / 100
    if (tranche.max == null || revenu <= tranche.max) break
  }
  return impot
}

/**
 * Arrondi de l'impôt à la dizaine de francs (CGI art. 514).
 * 22 451 F devient 22 450 F ; 22 456 F devient 22 460 F.
 */
export function arrondiDizaine(impot) {
  const valeur = Number(impot)
  if (!Number.isFinite(valeur) || valeur <= 0) return 0
  return Math.round(valeur / 10) * 10
}

/**
 * Redevance audiovisuelle (ORTB) — CGI art. 125-2.
 *
 * Deux pièges que le texte pose et qu'un calcul naïf rate :
 *  1. La redevance est due SUR LES SALAIRES DE MARS ET DE JUIN : c'est le
 *     mois de PAIE qui compte, pas le mois de travail.
 *  2. En juin SEULEMENT, un revenu imposable ≤ 60 000 F en est exonéré.
 *     En mars, le seuil ne s'applique pas.
 *
 * @param {number} mois 1 à 12
 * @param {number} revenuImposable
 * @returns {number} 1000, 3000 ou 0
 */
export function redevanceOrtb(mois, revenuImposable) {
  const m = Number(mois)
  const revenu = Number(revenuImposable) || 0
  // ⭐ SANS SALAIRE, IL N'Y A RIEN SUR QUOI RETENIR.
  //   La redevance est prélevée SUR LES SALAIRES. Un bulletin à 0 F de brut
  //   ne peut pas en porter une : la retenir reviendrait à réclamer 1 000 F
  //   à un salarié qui n'a rien perçu. Repéré en recalculant les 9 bulletins
  //   d'EN-NOUS : une fiche de mars à 0 F sortait avec 1 000 F dus.
  if (revenu <= 0) return 0
  if (m === 3) return 1000
  if (m === 6) return revenu > SEUIL_ORTB_JUIN ? 3000 : 0
  return 0
}

/**
 * L'impôt total dû au titre d'un mois : barème, arrondi, redevance.
 *
 * @param {number} brutFiscal
 * @param {number} mois 1 à 12
 */
export function itsTotalBenin(brutFiscal, mois) {
  const revenu = Number(brutFiscal) || 0
  // ⭐ L'ORDRE COMPTE : on arrondit la BASE au millier inférieur, PUIS on
  //   applique le barème, PUIS on arrondit l'impôt à la dizaine.
  //   Arrondir après le barème ne donne pas le même résultat.
  const base = baseImposableArrondie(revenu)
  const impotBareme = arrondiDizaine(itsBrutBenin(base))
  return {
    brutFiscal: revenu,
    baseImposable: base,
    itsBareme: impotBareme,
    redevance: redevanceOrtb(mois, base),
    total: impotBareme + redevanceOrtb(mois, base),
  }
}

/** Taux de la part salariale CNSS. Réduit le NET, jamais la base ITS. */
export const TAUX_CNSS_SALARIE = 3.6

/** Taux de la part patronale CNSS (6,4 retraite + 9 prestations familiales). */
export const TAUX_CNSS_PATRONAL = 15.4

/** Versement patronal sur salaires. Charge de l'employeur, base = base ITS. */
export const TAUX_VPS = 4.0
