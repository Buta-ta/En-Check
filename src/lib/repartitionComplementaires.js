// src/lib/repartitionComplementaires.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 194 — QUELLES HEURES COMPLÉMENTAIRES SONT FAITES QUEL JOUR
// ═══════════════════════════════════════════════════════════════════════════
//
// LA QUESTION
//   Une semaine de 25 h pour un contrat de 20 h produit 5 h complémentaires.
//   Mais QUELS JOURS ? La réponse décide du taux applicable : un avenant qui
//   prend effet le mercredi ne régit pas les heures du lundi.
//
// ⚠️ CE N'EST PAS UNE RÉPARTITION AU PRORATA, ET C'EST IMPORTANT.
//   « 5 h sur 25 h, donc 20 % de chaque journée » donnerait 0,6 h le lundi et
//   1,2 h le vendredi — des fractions d'heure que personne n'a travaillées.
//   On compte donc CHRONOLOGIQUEMENT : les heures d'un jour ne deviennent
//   complémentaires qu'une fois que le contrat de la semaine est couvert.
//
//   Semaine de 25 h sur 5 jours de 5 h, contrat 20 h :
//     lundi → mardi → mercredi → jeudi  : 20 h, toutes contractuelles
//     vendredi                          : 5 h, TOUTES complémentaires
//   Ce n'est pas une convention de confort : c'est la lecture littérale de
//   « les heures faites au-delà de la durée prévue au contrat ». Le vendredi
//   est le jour où le seuil est franchi, et c'est ce jour-là que les heures
//   sont complémentaires.
//
// ⚠️ ET LE MUR LÉGAL ARRÊTE LA TRANCHES. Au-delà de la durée légale, ce sont
//   des heures SUPPLÉMENTAIRES — elles ne sont pas valorisées ici et ne
//   doivent pas l'être deux fois.
//
// ⚠️ DEUX JOURS À LA MÊME DATE NE SONT PAS ADDITIONNÉS EN DOUBLE : on prend la
//   journée telle qu'elle est fournie. Ce module ne fusionne rien ; l'appelant
//   fournit un jour par date.
// ═══════════════════════════════════════════════════════════════════════════

const arrondi = (v) => Math.round(Number(v) * 100) / 100

/**
 * Répartit les heures complémentaires d'une semaine sur ses journées.
 *
 * @param {object} options
 * @param {Array<{dateStr: string, heures: number}>} options.jours
 * @param {number} options.heuresContractuelles  durée du contrat, h/semaine
 * @param {number} options.dureeLegale           seuil des heures sup, h/semaine
 * @returns {{total: number, parJour: Array<{dateStr: string, heures: number,
 *            complementaires: number, supplementaires: number}>,
 *            contratConnu: boolean}}
 */
export function repartirParJour({
  jours = [],
  heuresContractuelles = null,
  dureeLegale = 40,
} = {}) {
  const contrat = Number(heuresContractuelles)
  const legal = Number.isFinite(Number(dureeLegale)) ? Number(dureeLegale) : 40
  const contratConnu = Number.isFinite(contrat) && contrat > 0

  //  ⚠️ Ordre chronologique IMPOSÉ, pas l'ordre d'arrivée. Une semaine
  //     transmise dans le désordre attribuerait les heures complémentaires au
  //     mauvais jour — et, avec deux taux, au mauvais taux.
  const liste = (Array.isArray(jours) ? jours : [])
    .filter((j) => j && j.dateStr && Number(j.heures) > 0)
    .map((j) => ({ dateStr: String(j.dateStr).slice(0, 10), heures: Number(j.heures) }))
    .sort((a, b) => a.dateStr.localeCompare(b.dateStr))

  if (!contratConnu) {
    //  ⚠️ Durée inconnue : AUCUNE heure n'est déclarée complémentaire. On ne
    //     suppose pas un temps plein (ce serait nier les heures dues), et on ne
    //     suppose pas non plus que tout est complémentaire (ce serait payer
    //     trop). On rend les journées telles quelles, et le constat le dit.
    return {
      total: 0,
      contratConnu: false,
      parJour: liste.map((j) => ({
        dateStr: j.dateStr,
        heures: arrondi(j.heures),
        complementaires: 0,
        supplementaires: 0,
      })),
    }
  }

  let cumul = 0
  let total = 0
  const parJour = []

  for (const j of liste) {
    const avant = cumul
    const apres = cumul + j.heures
    cumul = apres

    /*  Les heures complémentaires du jour : la part de [avant, apres] qui
        tombe entre le contrat et le mur légal. */
    const debutTranche = Math.max(avant, contrat)
    const finTranche = Math.min(apres, Math.max(contrat, legal))
    const complementaires = Math.max(0, finTranche - debutTranche)

    /*  Les heures supplémentaires du jour : la part au-delà du mur légal.
        On les rend pour que l'appelant puisse vérifier qu'aucune heure n'est
        comptée deux fois — un chiffre qu'on ne peut pas contrôler n'est pas
        une garantie. */
    const supplementaires = Math.max(0, apres - Math.max(avant, legal))

    total += complementaires
    parJour.push({
      dateStr: j.dateStr,
      heures: arrondi(j.heures),
      complementaires: arrondi(complementaires),
      supplementaires: arrondi(supplementaires),
    })
  }

  return { total: arrondi(total), contratConnu: true, parJour }
}

export default { repartirParJour }
