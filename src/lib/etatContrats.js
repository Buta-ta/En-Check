// src/lib/etatContrats.js
// ═══════════════════════════════════════════════════════════════════════════
// 📊 L'ÉTAT DES CONTRATS D'UNE ENTREPRISE — les comptes que la page Contrat
//    affiche en haut, et qui décident de ce qu'il faut aller corriger.
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CE FICHIER EXISTE POUR UNE RAISON DE COMPTAGE, PAS D'AFFICHAGE.
//
//   Un KPI qui se calcule dans le JSX d'une page est un KPI qu'aucun test ne
//   peut vérifier, et que la page suivante recalculera autrement. Ici, la
//   règle est écrite UNE fois, et la page ne fait que l'afficher.
//
// ⚠️ CE QUE CES CHIFFRES NE DISENT PAS, ET C'EST LE PLUS IMPORTANT.
//
//   « Sans type de contrat » ne veut pas dire « en infraction » : un contrat
//   verbal est valable et vaut CDI (CCT 2005, art. 7). Le produit ne peut pas
//   compter un salarié dans un régime qu'il ignore — c'est un TROU DE DONNÉE,
//   pas une faute de l'employeur. Les mots de l'écran doivent dire « à
//   renseigner », jamais « non conforme ».
//
//   De même, « contrat complet » ne veut pas dire « contrat conforme » : la
//   conformité se juge dans `controlerContrat`, contre les textes du pays.
//   Ce module ne regarde que la PRÉSENCE des champs.
//
// ⚠️ NULL ≠ VIDE, ENCORE UNE FOIS.
//   `contract_end_date` nul sur un CDI est NORMAL : c'est un contrat sans
//   terme. Sur un CDD, c'est un manque. La distinction est faite ici, pas
//   laissée au hasard d'un `if`.
// ═══════════════════════════════════════════════════════════════════════════

/** Les trois états d'un dossier, du plus urgent au plus serein. */
export const ETATS_DOSSIER = Object.freeze({
  MANQUE: 'manque',
  INCOMPLET: 'incomplet',
  COMPLET: 'complet',
})

/** Un champ est renseigné s'il porte une valeur, zéro exclu pour les dates. */
const renseigne = (v) => v !== null && v !== undefined && String(v).trim() !== ''

/**
 * Les manques d'UN salarié, en clair.
 * @returns {{ manques: string[], contratAvecTerme: boolean, essaiRenseigne: boolean }}
 */
export function manquesDUneFiche(salarie = {}) {
  const manques = []
  const type = renseigne(salarie.contract_type)
  const debut = renseigne(salarie.hire_date)
  const fin = renseigne(salarie.contract_end_date)
  const essai = renseigne(salarie.essai_jours)

  //  ⚠️ Le type d'abord : sans lui, les trois autres questions changent de
  //     sens. Un CDD sans terme n'est pas « incomplet », il est impossible.
  if (!type) manques.push('type de contrat')
  if (!debut) manques.push('date d’embauche')

  /*  Le terme n'est exigé QUE d'un contrat qui en a besoin. Un CDI sans date
      de fin est un CDI, pas un dossier vide — compter l'inverse ferait
      apparaître presque toute l'entreprise en rouge, et un écran qui crie
      toujours ne se lit plus. */
  const typeNormalise = String(salarie.contract_type || '').trim().toUpperCase()
  const contratAvecTerme = typeNormalise === 'CDD' || typeNormalise === 'STAGE'
  if (contratAvecTerme && !fin) manques.push('terme du contrat')

  //  L'essai est un TROU DE DONNÉE, pas une erreur : NULL = personne n'a
  //  renseigné, 0 = pas d'essai. Les deux sont comptés ici comme « à
  //  renseigner » seulement s'il est NULL — 0 est une vraie réponse.
  const essaiRenseigne = salarie.essai_jours !== null
    && salarie.essai_jours !== undefined

  return { manques, contratAvecTerme, essaiRenseigne }
}

/** L'état d'un salarié, avec les mots de l'écran. */
export function etatDUneFiche(salarie = {}) {
  const { manques } = manquesDUneFiche(salarie)
  if (manques.length === 0) {
    return { etat: ETATS_DOSSIER.COMPLET, manques }
  }
  //  Sans type de contrat, le dossier ne peut pas être qualifié : c'est le
  //  manque le plus lourd, celui qui empêche tout contrôle.
  const sansType = manques.includes('type de contrat')
  return {
    etat: sansType ? ETATS_DOSSIER.MANQUE : ETATS_DOSSIER.INCOMPLET,
    manques,
  }
}

/**
 * Les comptes d'une entreprise — les KPI de la page.
 *
 * @param {Array<object>} salaries les salariés actifs de l'entreprise
 * @returns {{
 *   total: number, avecContrat: number, sansType: number,
 *   incomplets: number, complets: number, essaiNonRenseigne: number,
 *   parType: Record<string, number>,
 *   plusFrequentManque: string|null,
 * }}
 */
export function etatDesContrats(salaries = []) {
  const liste = Array.isArray(salaries) ? salaries : []

  let sansType = 0
  let incomplets = 0
  let complets = 0
  let essaiNonRenseigne = 0
  const parType = {}
  const compteManques = {}

  for (const s of liste) {
    const { manques, essaiRenseigne } = manquesDUneFiche(s)
    const type = renseigne(s?.contract_type) ? String(s.contract_type).trim() : null

    if (type) parType[type] = (parType[type] || 0) + 1
    else sansType += 1

    if (!essaiRenseigne) essaiNonRenseigne += 1

    for (const m of manques) compteManques[m] = (compteManques[m] || 0) + 1

    const { etat } = etatDUneFiche(s)
    if (etat === ETATS_DOSSIER.COMPLET) complets += 1
    else if (etat === ETATS_DOSSIER.INCOMPLET) incomplets += 1
  }

  /*  ⚠️ LE MANQUE LE PLUS FRÉQUENT COMMANDE LE TRAVAIL, et c'est pour lui
      qu'on calcule : afficher six chiffres sans dire par où commencer, c'est
      donner du travail de lecture au lieu d'en retirer. */
  const plusFrequentManque = Object.entries(compteManques)
    .sort((a, b) => b[1] - a[1])[0]?.[0] || null

  return {
    total: liste.length,
    //  « avec un contrat » = un type est renseigné. C'est le minimum pour
    //  qu'un dossier soit qualifiable.
    avecContrat: liste.length - sansType,
    sansType,
    incomplets,
    complets,
    essaiNonRenseigne,
    parType,
    plusFrequentManque,
  }
}

/**
 * La phrase qui dit ce que les chiffres ne disent pas.
 *
 * ⚠️ ELLE EST ICI, PAS DANS LE JSX, pour que les tests puissent refuser
 *    qu'on la réécrive en « non conforme » un jour de fatigue.
 */
export function phraseDePortee({ total = 0, sansType = 0 } = {}) {
  if (!total) return null
  if (!sansType) {
    return 'Un contrat complet au sens de cette page veut dire « tous les champs sont '
      + 'renseignés ». La conformité, elle, se juge plus bas, contre les textes du pays.'
  }
  return `${sansType} dossier${sansType > 1 ? 's' : ''} sans type de contrat. `
    + 'Ce n’est pas une infraction : un contrat verbal est valable et vaut CDI '
    + '(CCT 2005, art. 7). C’est un trou de donnée, et le produit ne peut pas '
    + 'compter ces salariés dans un régime qu’il ignore.'
}
