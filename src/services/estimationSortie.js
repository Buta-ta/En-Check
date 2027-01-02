// Proposition de sortie pour une journée sans sortie enregistrée.
//
// Logique pure (aucun accès réseau) : l'appelant fournit les repères, ce module
// décide. Règles :
//  - la sortie prévue vient du planning lu comme le calendrier (exceptions datées
//    comprises) : elle est passée telle quelle, jamais recalculée ici ;
//  - l'historique personnel ne compte que des sorties validées, même jour de semaine ;
//  - une dispersion trop forte, ou un repère manquant, produit une abstention ;
//  - la proposition est toujours une plage, jamais une heure payée.

export const SEUILS_SORTIE = Object.freeze({
  historiqueMin: 3,          // sorties comparables minimales
  historiqueConfiance: 5,    // au-delà : confiance haute possible
  dispersionMaxMinutes: 45,  // écart interquartile au-delà duquel on s'abstient
  dispersionConfianceMinutes: 20,
  largeurMinMinutes: 10,     // plage affichée : jamais une heure unique
  ecartPlanningMinutes: 30,  // écart max entre planning et médiane pour confiance haute
})

function mediane(valeurs) {
  const t = [...valeurs].sort((a, b) => a - b)
  const m = Math.floor(t.length / 2)
  return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2
}

function quantile(valeurs, q) {
  const t = [...valeurs].sort((a, b) => a - b)
  const pos = (t.length - 1) * q
  const bas = Math.floor(pos)
  const haut = Math.ceil(pos)
  return t[bas] + (t[haut] - t[bas]) * (pos - bas)
}

/** Minutes depuis minuit → « 17 h 15 ». Les minutes à zéro sont écrites « 17 h 00 ». */
export function formaterHeureMinutes(minutes) {
  const total = Math.round(minutes)
  const h = Math.floor(total / 60) % 24
  const m = total % 60
  return `${h} h ${String(m).padStart(2, '0')}`
}

/** « HH:MM » → minutes depuis minuit, ou null si le format est invalide. */
export function minutesDepuisHeure(texte) {
  const correspondance = /^(\d{1,2}):(\d{2})/.exec(String(texte || ''))
  if (!correspondance) return null
  const h = Number(correspondance[1])
  const m = Number(correspondance[2])
  if (h > 23 || m > 59) return null
  return h * 60 + m
}

/**
 * @param {object} repères
 * @param {number|null} repères.heurePrevueMinutes  fin prévue du planning (même source que le calendrier)
 * @param {number[]}    repères.sortiesHistorique   minutes des sorties validées, même jour de semaine
 * @returns {{kind:'proposition', heure:number, plage:{debut:number, fin:number}, confiance:'haute'|'moyenne'|'faible', repères:number, raisons:string[]}
 *         | {kind:'abstention', raisons:string[]}}
 */
export function proposerSortie({ heurePrevueMinutes = null, sortiesHistorique = [] } = {}) {
  const historique = (sortiesHistorique || []).filter(v => Number.isFinite(v))
  const n = historique.length
  const prevue = Number.isFinite(heurePrevueMinutes) ? heurePrevueMinutes : null

  if (n < SEUILS_SORTIE.historiqueMin) {
    if (prevue === null) {
      return { kind: 'abstention', raisons: ['Ni planning ni historique suffisant : aucune heure proposée.'] }
    }
    // Planning seul : plage étroite autour de l'heure prévue, confiance faible.
    const demi = SEUILS_SORTIE.largeurMinMinutes / 2
    return {
      kind: 'proposition',
      heure: prevue,
      plage: { debut: prevue - demi, fin: prevue + demi },
      confiance: 'faible',
      repères: 0,
      raisons: [`Heure prévue au planning : ${formaterHeureMinutes(prevue)}. Historique insuffisant (${n} journée(s) comparable(s)).`],
    }
  }

  const centre = mediane(historique)
  const q1 = quantile(historique, 0.25)
  const q3 = quantile(historique, 0.75)
  const dispersion = q3 - q1

  if (dispersion > SEUILS_SORTIE.dispersionMaxMinutes) {
    return {
      kind: 'abstention',
      raisons: [`Sorties habituelles trop dispersées (${Math.round(dispersion)} min) : aucune heure proposée.`],
    }
  }

  const demi = Math.max(SEUILS_SORTIE.largeurMinMinutes / 2, dispersion / 2)
  const plage = { debut: Math.round(centre - demi), fin: Math.round(centre + demi) }

  const raisons = [`Sortie habituelle le même jour : ${formaterHeureMinutes(centre)} (${n} journée(s) validée(s)).`]
  let confiance = 'moyenne'
  if (n >= SEUILS_SORTIE.historiqueConfiance && dispersion <= SEUILS_SORTIE.dispersionConfianceMinutes) {
    confiance = 'haute'
  }
  if (prevue !== null) {
    const ecart = Math.abs(prevue - centre)
    raisons.push(`Planning : ${formaterHeureMinutes(prevue)}.`)
    if (ecart > SEUILS_SORTIE.ecartPlanningMinutes) {
      // Le planning et l'habitude divergent : on le signale, on ne tranche pas.
      confiance = 'faible'
      raisons.push('Le planning et l’habitude divergent : à confirmer.')
    } else if (confiance === 'haute' && ecart <= SEUILS_SORTIE.ecartPlanningMinutes) {
      raisons.push('Planning et habitude concordent.')
    }
  }

  return { kind: 'proposition', heure: Math.round(centre), plage, confiance, repères: n, raisons }
}
