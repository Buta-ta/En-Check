// ═══════════════════════════════════════════════════════════════════════════
// 🔎 CE QU'UN BULLETIN DIT DE LUI-MÊME — et les contradictions qui le tuent
//
// MESURE DU 24/10/2026, SUR LES BULLETINS D'EN-NOUS
// ───────────────────────────────────────────────────────────────────────────
// · Avril 2026 : le bulletin de BIYOKILA porte, dans son propre instantané,
//     details.taxation.config.countryCode = "CMR"
//   alors que l'entreprise est au BÉNIN (`enterprises.country_code = 'BJ'`).
//   Impôt retenu : 16 806 F. Impôt dû au barème béninois : 26 660 F.
//   La cause n'est pas un barème faux — c'est que le barème appliqué
//   n'était pas celui du pays de l'entreprise. Personne ne le signalait,
//   parce que RIEN NE COMPARAIT les deux.
// · Avril 2026 toujours : la cotisation CNSS de l'entreprise portait
//   `rate_employee = 20` sur une base plafonnée à 15 000 F, alors que le
//   modèle béninois dit 3,6 % sans plafond. 3 000 F retenus au lieu de
//   9 532 F. Un plafond de 15 000 F sur un salaire de 264 791 F n'est pas
//   une règle : c'est une valeur de brouillon restée en place.
// · Mars 2026 : un bulletin `status = 'sent'` avec `sent_at = NULL`, brut
//   0,00 F, sur un salarié payé à l'heure dont le taux est 0. Unique dans
//   toute la base — mais « remis » et « jamais remis » y étaient écrits
//   ensemble, et aucun écran ne le disait.
//
// CE QUE CE MODULE EST, ET CE QU'IL N'EST PAS
// ───────────────────────────────────────────────────────────────────────────
// Ce n'est PAS un moteur de paie : il ne calcule aucun montant et ne modifie
// aucun bulletin. C'est un LECTEUR DE COHÉRENCE : il prend un bulletin déjà
// calculé et dit ce qui, dedans, se contredit.
//
// ⚠️ POURQUOI PAS UNE CORRECTION AUTOMATIQUE.
//   Un bulletin faux ne se répare pas en le modifiant : il se RECTIFIE, avec
//   une trace. Ce module se contente donc de rendre la contradiction
//   impossible à ignorer. Rendre visible n'est pas corriger — c'est ce qui
//   permet de corriger.
// ═══════════════════════════════════════════════════════════════════════════

import { memePays, normaliserPays } from '../services/paysCodes'

/** Les codes d'alerte, en un seul endroit pour que les tests les nomment. */
export const ALERTES = Object.freeze({
  PAYS_INCOHERENT: 'PAYS_INCOHERENT',
  REMIS_SANS_DATE: 'REMIS_SANS_DATE',
  IMPOT_NON_VERIFIE: 'IMPOT_NON_VERIFIE',
  AUCUN_BAREME: 'AUCUN_BAREME',
})

/**
 * Le pays dont les règles ont RÉELLEMENT servi au calcul.
 *
 * ⚠️ On le lit dans le bulletin, pas dans la fiche entreprise : c'est le
 *    bulletin qui est le document remis, et c'est donc sa version des faits
 *    qui doit être confrontée au pays de l'entreprise. Lire la fiche
 *    entreprise donnerait toujours la bonne réponse — et ne verrait jamais
 *    le problème.
 *
 * ⚠️ ON LE REND NORMALISÉ EN DEUX LETTRES. Le bulletin écrit `BEN` (config
 *    pays, trois lettres) et l'entreprise écrit `BJ` (deux lettres). Les
 *    comparer telles quelles produirait une fausse alerte sur CHAQUE
 *    bulletin — c'est-à-dire un contrôle qu'on désactive au bout de trois
 *    jours. `paysCodes.memePays` existe précisément pour ça.
 *
 * @returns {string|null} code pays à deux lettres, ou null si le bulletin ne le dit pas.
 */
export function paysDuCalcul(bulletin) {
  const brut = bulletin?.details?.taxation?.config?.countryCode
    ?? bulletin?.taxation?.config?.countryCode
    ?? null
  if (brut == null) return null
  return normaliserPays(brut)
}

/** Le nombre de tranches réellement lues par le moteur au moment du calcul. */
export function nombreDeTranches(bulletin) {
  const tranches = bulletin?.details?.taxation?.config?.taxBrackets
    ?? bulletin?.taxation?.config?.taxBrackets
    ?? null
  return Array.isArray(tranches) ? tranches.length : null
}

/** Le bulletin se dit-il remis ? */
export function ditRemis(bulletin) {
  return bulletin?.status === 'sent' || bulletin?.statut === 'sent'
}

/**
 * Confronte un bulletin à ce qu'on sait de son entreprise.
 *
 * ⚠️ `paysEntreprise` ABSENT NE VEUT PAS DIRE « TOUT VA BIEN ».
 *    Si l'on ne connaît pas le pays de l'entreprise, on ne peut pas dire que
 *    le bulletin est cohérent : on se tait sur ce point, et seulement sur
 *    celui-là. Les autres contrôles continuent.
 *
 * @param {object} bulletin  une ligne de bulletin, telle que calculée
 * @param {{paysEntreprise?: string|null, deviseEntreprise?: string|null}} contexte
 * @returns {{alertes: Array<{code: string, message: string}>, bloquant: boolean}}
 */
export function diagnostiquerBulletin(bulletin, contexte = {}) {
  const alertes = []

  const paysCalcule = paysDuCalcul(bulletin)
  const attendu = contexte.paysEntreprise ? normaliserPays(contexte.paysEntreprise) : null

  // ── ① LE PAYS DU CALCUL EST-IL CELUI DE L'ENTREPRISE ? ──────────────────
  //  C'est le contrôle qui aurait attrapé avril. Il ne dit pas que le
  //  montant est faux : il dit que le barème appliqué n'est pas celui du
  //  pays où l'entreprise est établie. La nuance compte — un contribuable
  //  peut légitimement relever d'un autre régime, mais alors c'est une
  //  DÉCISION, et elle doit être écrite quelque part.
  if (paysCalcule && attendu && !memePays(paysCalcule, attendu)) {
    alertes.push({
      code: ALERTES.PAYS_INCOHERENT,
      message:
        `Ce bulletin a été calculé avec les règles du pays « ${paysCalcule} », `
        + `alors que l'entreprise est déclarée au « ${attendu} ». `
        + 'Le barème appliqué n’est donc pas celui du pays de l’entreprise. '
        + 'Vérifie le pays de l’entreprise et les tranches personnalisées, puis recalcule.',
    })
  }

  // ── ② « REMIS » SANS DATE DE REMISE ────────────────────────────────────
  //  Deux affirmations inconciliables dans la même ligne. Un bulletin remis
  //  a une date ; sans date, il n'a pas été remis, et son statut ment.
  if (ditRemis(bulletin) && !bulletin?.sent_at) {
    alertes.push({
      code: ALERTES.REMIS_SANS_DATE,
      message:
        'Ce bulletin porte le statut « remis » mais aucune date de remise. '
        + 'Il occupe pourtant sa période : il empêche d’en émettre un vrai. '
        + 'Il doit être tranché — remis (avec sa date) ou annulé.',
    })
  }

  // ── ③ AUCUN BARÈME LU ──────────────────────────────────────────────────
  //  Un impôt calculé sur zéro tranche n'est pas un impôt nul : c'est un
  //  impôt inconnu. On le nomme même si le drapeau `impot_a_verifier` a été
  //  forcé à false par une configuration personnalisée.
  const tranches = nombreDeTranches(bulletin)
  if (tranches === 0) {
    alertes.push({
      code: ALERTES.AUCUN_BAREME,
      message:
        'Aucune tranche fiscale n’a été lue pour ce bulletin : l’impôt à zéro '
        + 'est INCONNU, pas nul. Aucun pays ne peut être déclaré « vérifié » '
        + 'tant que son barème est vide.',
    })
  }

  // ── ④ L'IMPÔT EST-IL PROUVÉ ? ──────────────────────────────────────────
  if (bulletin?.impot_a_verifier === true || bulletin?.details?.impot_a_verifier === true) {
    alertes.push({
      code: ALERTES.IMPOT_NON_VERIFIE,
      message: 'Les règles d’impôt de ce pays n’ont pas été confrontées à un bulletin réel.',
    })
  }

  //  ⚠️ SEULS DEUX CODES BLOQUENT LA REMISE.
  //     · PAYS_INCOHERENT : le barème n'est pas celui du pays déclaré.
  //     · AUCUN_BAREME    : le zéro est un trou, pas un montant.
  //     Les deux autres informent. Bloquer sur IMPOT_NON_VERIFIE est déjà
  //     fait ailleurs (`verifierAvantRemise`) ; le redire ici créerait deux
  //     vérités qui divergeraient un jour.
  const bloquants = new Set([ALERTES.PAYS_INCOHERENT, ALERTES.AUCUN_BAREME])

  return {
    alertes,
    bloquant: alertes.some((a) => bloquants.has(a.code)),
  }
}

/**
 * Le diagnostic d'un LOT — et la liste des bulletins qui l'emportent.
 *
 * ⚠️ UN LOT NE SE JUGE PAS SUR SON PREMIER ÉLÉMENT.
 *    Le 9/12, un envoi a été refusé pour UN bulletin sur huit ; le message
 *    ne disait pas lequel. On rend donc les index, pas seulement un résumé.
 */
export function diagnostiquerLot(bulletins, contexte = {}) {
  const parIndex = (bulletins || []).map((b, index) => ({
    index,
    ...diagnostiquerBulletin(b, contexte),
  }))
  const bloquants = parIndex.filter((d) => d.bloquant)
  return {
    parIndex,
    bloquants,
    bloquant: bloquants.length > 0,
    message: bloquants.length === 0
      ? null
      : `${bloquants.length} bulletin(s) sur ${parIndex.length} ne peuvent pas être remis : `
        + bloquants.flatMap((b) => b.alertes.map((a) => a.message)).join(' '),
  }
}

export default { ALERTES, paysDuCalcul, nombreDeTranches, ditRemis, diagnostiquerBulletin, diagnostiquerLot }
