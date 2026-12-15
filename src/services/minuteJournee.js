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

import { SEUILS_PAR_DEFAUT, filtrerPointagesPayables } from '../lib/seuilsPointagePurs'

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

  const points = filtrerPointagesPayables(attendances)
    .filter((a) => a.employee_id === employeeId)
    .sort((a, b) => new Date(a.check_time) - new Date(b.check_time))

  /*  ═══════════════════════════════════════════════════════════════════════
      🚧 ROUND 185 — LA JOURNÉE APPARTIENT AU JOUR DE SON ENTRÉE.

      ⚠️ CE QUI ÉTAIT FAUX, ET QUI SE VOYAIT SUR LES VRAIES DONNÉES.
         L'ancienne version découpait par jour, puis relisait une fenêtre
         J → J+1 14:00 en absorbant les entrées du lendemain « à moins de
         8 h de la dernière sortie ». Sur la semaine du 7/12 d'Hippo :

           08/12 : 3 h 36 réellement travaillées → le module rendait 14 h 32
           10/12 : 16 h 53 réellement travaillées → le module rendait 0 min

         La première ligne vient de l'absorption : la sortie de 23 h 04 était
         suivie d'une entrée à 23 h 47, puis — le lendemain — d'une entrée à
         00 h 26 (19 min plus tard), puis 10 h 48, puis 12 h 47. Chacune était
         « à moins de 8 h de la dernière sortie », donc toute la matinée du
         09/12 était comptée une seconde fois sur le 08/12.

         La seconde ligne vient du seuil d'appariement : 16 h 53 dépasse le
         contrat par défaut de 16 h, donc la journée disparaissait.

      ⚠️ LA RÈGLE, MAINTENANT, ET ELLE EST CELLE DU MARCHÉ.
         On apparie d'abord les badges en SESSIONS (une entrée, une sortie),
         puis chaque session est rattachée au JOUR DE SON ENTRÉE. C'est ce que
         documentent les bornes de pointage : « la présence est enregistrée à
         la date d'entrée ». Une garde de nuit appartient donc à la journée qui
         l'a ouverte, et la matinée suivante appartient à son propre jour.

      ⚠️ CE QUI DISPARAÎT AVEC L'ANCIENNE FENÊTRE : la règle de « reprise à
         moins de 8 h ». Elle n'existait que pour rattraper des sessions que
         le découpage par jour avait cassées — elle créait le bug qu'elle
         devait corriger. Le rattachement par jour d'entrée la rend inutile.

      ⚠️ CE QUI EST CONSERVÉ, À LA LETTRE :
         · une entrée jamais refermée ne produit AUCUNE minute ;
         · une sortie au-delà du seuil d'appariement ne produit rien non plus
           (on ne fabrique pas une durée de 3 jours à partir d'un badge) ;
         · les pointages estimés et non validés restent écartés en amont.

      ⚠️ LE CALCUL SE FAIT EN SECONDES, ARRONDI À LA FIN. Arrondir session par
         session ferait perdre une minute par session sur une journée découpée
         en quatre — et un bulletin ne se rattrape pas tout seul.
      ═══════════════════════════════════════════════════════════════════════ */
  const secondesParJour = {}
  let entreeOuverte = null

  for (const pt of points) {
    if (pt.check_type === 'in') {
      //  Une nouvelle entrée remplace une entrée jamais refermée : on ne
      //  fabrique pas de durée à partir d'un badge incomplet.
      entreeOuverte = pt
    } else if (pt.check_type === 'out' && entreeOuverte) {
      const debut = new Date(entreeOuverte.check_time)
      const fin = new Date(pt.check_time)
      const ecartH = (fin - debut) / (1000 * 60 * 60)

      if (ecartH >= 0 && ecartH <= APPARIEMENT_H) {
        const jour = entreeOuverte.check_time.split('T')[0]
        secondesParJour[jour] = (secondesParJour[jour] || 0) + (fin - debut) / 1000
      }
      //  Hors tolérance, la session est abandonnée — dans les deux cas,
      //  l'entrée est consommée : elle ne peut pas resservir pour la suivante.
      entreeOuverte = null
    }
  }

  /*  ⚠️ Chaque jour PORTANT UN BADGE apparaît, même à zéro.
         Un jour avec une entrée jamais refermée doit se voir (`0`), pas
         disparaître : c'est justement la ligne que l'employeur doit corriger.
         Et c'est le contrat que les écrans lisent depuis le round 184. */
  const jours = new Set([
    ...points.map((a) => a.check_time.split('T')[0]),
    ...Object.keys(secondesParJour),
  ])

  const minutes = {}
  for (const jour of jours) {
    minutes[jour] = Math.round((secondesParJour[jour] || 0) / 60)
  }

  if (jourSeulement) {
    return { [jourSeulement]: minutes[jourSeulement] || 0 }
  }

  return minutes
}
