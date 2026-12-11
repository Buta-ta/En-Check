// src/services/minuteJournee.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ UN SEUL CALCUL DE LA MINUTE TRAVAILLÉE, POUR TOUS LES ÉCRANS
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ LE DÉFAUT, CONSTATÉ LE 24/10/2026 SUR LES DONNÉES RÉELLES D'EN-NOUS.
//
//    Hippo BIYOKILA, 10/12/2026 :
//      entrée  10/12 07:51 (heure du Bénin)  →  06:51 UTC
//      sortie  11/12 00:44 (heure du Bénin)  →  23:44 UTC le 10
//      durée réelle : 16 h 52 min 46 s
//
//    QUATRE calculs différents du même jour, dans le même produit :
//
//      page Pointages      16 h 53   seuils lus en base (20 h)   ✓
//      page Heures sup     16 h 53   borne propre               ✓
//      LA PAIE              0 min    « <= 16 » codé en dur       ✗
//      Rapports             0 min    copie du calcul de la paie  ✗
//
//    Le même salarié, le même jour, deux vérités. Et c'est la paie qui écrit
//    de l'argent.
//
// ⚠️ CE QUE CE MODULE NE FAIT PAS, VOLONTAIREMENT.
//
//    Il ne remplace pas `resoudrePointagesJournee` (hoursCalculator.js), qui
//    est le moteur complet : garde de nuit, auto-clôture, pauses, estimations,
//    anti-rebond. Ce module-ci traite le cas SIMPLE — une entrée, une sortie —
//    qui est celui de la paie et des rapports, et qui était recopié à trois
//    endroits avec des constantes divergentes.
//
//    Il ne remplace pas non plus `overtimeWorkedSeconds` (présentation), qui
//    regroupe des sessions déjà appariées pour un écran.
//
// ⚠️ LA RÈGLE, EN UNE PHRASE : une sortie appartient à la journée de l'entrée
//    qui l'a ouverte, dans la limite du seuil d'appariement de l'entreprise.
// ═══════════════════════════════════════════════════════════════════════════

import { SEUILS_PAR_DEFAUT, filtrerPointagesPayables } from './seuilsPointage'

/**
 * Le seuil d'appariement effectif, en heures.
 *
 * ⚠️ On NE met PAS de borne personnelle ici. La valeur vient de
 *    `encheck_reglages_pointage` (clé `appariement_heures`), lue par
 *    `chargerSeuilsPointage` — la même source que la page Pointages. Un seuil
 *    écrit en dur à cet endroit est exactement ce qui a produit le bug.
 *
 * @param {object|null} seuils  seuils lus en base (peut être null)
 * @returns {number} heures
 */
export function seuilAppariementHeures(seuils) {
  const brut = Number(seuils?.appariementHeures)
  if (Number.isFinite(brut) && brut > 0) return brut
  return SEUILS_PAR_DEFAUT.appariementHeures
}

/**
 * Répartition des minutes travaillées par journée.
 *
 * @param {object} options
 * @param {Array}  options.attendances   tous les pointages (toutes personnes)
 * @param {string} options.employeeId    la personne examinée
 * @param {object} [options.seuils]      seuils `encheck_reglages_pointage`
 * @param {object} [options.jourSeulement]  si fourni, ne calcule QUE ce jour
 * @returns {Object<string, number>} `{ 'AAAA-MM-JJ': minutes }`
 *
 * ⚠️ Une entrée jamais refermée ne produit AUCUNE minute : on ne fabrique pas
 *    de durée à partir d'un pointage incomplet. Une estimation de sortie
 *    (`is_auto_closed`) est écartée par `filtrerPointagesPayables` tant qu'un
 *    humain ne l'a pas validée — doctrine « on invente, on marque, on
 *    n'encaisse pas ».
 */
export function minutesTravailleesParJour({
  attendances = [],
  employeeId,
  seuils = null,
  jourSeulement = null,
} = {}) {
  const APPARIEMENT_H = seuilAppariementHeures(seuils)

  const empAttendances = filtrerPointagesPayables(attendances)
    .filter((a) => a.employee_id === employeeId)
    .sort((a, b) => new Date(a.check_time) - new Date(b.check_time))

  const dates = jourSeulement
    ? [jourSeulement]
    : [...new Set(empAttendances.map((a) => a.check_time.split('T')[0]))]

  const minutes = {}

  for (const dateStr of dates) {
    const startOfDay = new Date(`${dateStr}T00:00:00Z`)
    const endOfNextDay = new Date(startOfDay)
    endOfNextDay.setUTCDate(endOfNextDay.getUTCDate() + 1)
    //  ⚠️ 14 h le lendemain : une garde de nuit qui se termine à 00:44 est
    //     largement couverte ; au-delà de 14 h après minuit, ce n'est plus la
    //     même journée de travail. Cette BORNE DE LECTURE est distincte du
    //     seuil d'appariement : elle délimite ce qu'on regarde, pas ce qu'on
    //     accepte.
    endOfNextDay.setUTCHours(14, 0, 0, 0)

    const duJour = empAttendances.filter((att) => {
      const t = new Date(att.check_time)
      return t >= startOfDay && t <= endOfNextDay
    })

    let totalSecondes = 0
    let currentIn = null
    let lastOut = null

    for (const pt of duJour) {
      const ptDate = new Date(pt.check_time)
      const pointageDateStr = pt.check_time.split('T')[0]

      if (pt.check_type === 'in') {
        let valide = pointageDateStr === dateStr
        //  Une entrée du lendemain matin (moins de 8 h après la dernière
        //  sortie) prolonge la même journée : c'est une reprise après une
        //  coupure courte, pas une nouvelle journée.
        if (!valide && lastOut) {
          const ecart = (ptDate - lastOut) / (1000 * 60 * 60)
          if (ecart >= 0 && ecart < 8) valide = true
        }
        currentIn = valide ? pt : null
      } else if (pt.check_type === 'out' && currentIn) {
        const ecart = (ptDate - new Date(currentIn.check_time)) / (1000 * 60 * 60)
        if (ecart >= 0 && ecart <= APPARIEMENT_H) {
          totalSecondes += (ptDate - new Date(currentIn.check_time)) / 1000
          lastOut = ptDate
          currentIn = null
        }
      }
    }

    minutes[dateStr] = Math.round(totalSecondes / 60)
  }

  return minutes
}
