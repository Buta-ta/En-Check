// src/lib/notificationEntreprise.js
// ═══════════════════════════════════════════════════════════════════════════
// 🔔 ROUND 198 — CE QUE L'ENTREPRISE DOIT SAVOIR, ET CE QU'ELLE DOIT POUVOIR PROUVER
// ═══════════════════════════════════════════════════════════════════════════
//
// LE TROU QUE CE MODULE BOUCHE
//
//   L'acte de changement de fondement dit qui a confirmé et quand. Il ne dit
//   pas que l'entreprise a été PRÉVENUE.
//
//   ⚠️ Ce n'est pas la même chose, et c'est exactement la faille de la voie
//      exceptionnelle : le superadministrateur peut appliquer sans confirmation
//      — la décision ③ l'autorise, à condition qu'il motive. Dans ce cas
//      `confirmee_par` reste vide, l'acte est parfaitement régulier… et
//      parfaitement muet. L'entreprise paierait ses salariés sous une règle
//      qu'elle n'a jamais vue.
//
// ⚠️ UNE NOTIFICATION N'EST PAS UN COURRIEL.
//   Un courriel part, ou ne part pas. Le produit ne peut pas prouver qu'il est
//   arrivé. Une notification est une LIGNE EN BASE : datée, lisible, opposable.
//   Le courriel viendra par-dessus — il ne sera jamais la preuve.
//
// ⚠️ CE MODULE NE PARLE PAS À LA BASE. Il décide de ce qu'il faut dire, à qui,
//   avec quelle gravité. L'écriture est dans `notificationEntrepriseService.js`,
//   et les deux portent les mêmes règles — comme `changementFondement.js` et
//   sa migration.
// ═══════════════════════════════════════════════════════════════════════════

/** Le vocabulaire fermé. ⚠️ Un type libre rendrait la liste illisible. */
export const TYPE_NOTIFICATION = Object.freeze({
  SANS_CONFIRMATION: 'changement_fondement_sans_confirmation',
  A_CONFIRMER: 'changement_fondement_a_confirmer',
  APPLIQUE: 'changement_fondement_applique',
  REFUSE: 'changement_fondement_refuse',
  HEURES_EN_ATTENTE: 'heures_complementaires_en_attente',
})

/**
 * La gravité d'un type — et elle n'est pas décorative.
 *
 * ⚠️ `critique` EST RÉSERVÉ À CE QUI A CHANGÉ SANS ACCORD. Une règle imposée
 *    et une règle confirmée ne se lisent pas de la même façon. Les mettre au
 *    même niveau apprendrait à ne plus regarder ni l'une ni l'autre.
 */
export const GRAVITE = Object.freeze({
  INFORMATION: 'information',
  ATTENTION: 'attention',
  CRITIQUE: 'critique',
})

const GRAVITE_PAR_TYPE = Object.freeze({
  [TYPE_NOTIFICATION.SANS_CONFIRMATION]: GRAVITE.CRITIQUE,
  [TYPE_NOTIFICATION.A_CONFIRMER]: GRAVITE.ATTENTION,
  [TYPE_NOTIFICATION.APPLIQUE]: GRAVITE.INFORMATION,
  [TYPE_NOTIFICATION.REFUSE]: GRAVITE.ATTENTION,
  [TYPE_NOTIFICATION.HEURES_EN_ATTENTE]: GRAVITE.ATTENTION,
})

/** Le titre court. ⚠️ Il doit tenir dans une liste sans être tronqué. */
const TITRE_PAR_TYPE = Object.freeze({
  [TYPE_NOTIFICATION.SANS_CONFIRMATION]: 'Une règle de paie a changé sans votre confirmation',
  [TYPE_NOTIFICATION.A_CONFIRMER]: 'Un changement de règle attend votre confirmation',
  [TYPE_NOTIFICATION.APPLIQUE]: 'Le changement de fondement est appliqué',
  [TYPE_NOTIFICATION.REFUSE]: 'Vous avez refusé un changement de fondement',
  [TYPE_NOTIFICATION.HEURES_EN_ATTENTE]: 'Des heures complémentaires restent à valoriser',
})

export function graviteDe(type) {
  return GRAVITE_PAR_TYPE[type] || GRAVITE.INFORMATION
}

export function titreDe(type) {
  return TITRE_PAR_TYPE[type] || 'Information'
}

/**
 * Le corps du message, construit à partir de l'acte.
 *
 * ⚠️ ON Y MET LE CHIFFRE ET LE SENS, pas seulement « le fondement a changé ».
 *    Une entreprise qui apprend qu'une règle a bougé sans savoir de combien
 *    ne peut pas vérifier sa paie — et une information qu'on ne peut pas
 *    vérifier n'informe pas.
 *
 * @param {object} options
 * @param {string} options.type
 * @param {object} options.acte  la ligne de `encheck_changements_fondement`
 * @param {string} [options.motifSansConfirmation]
 * @returns {string}
 */
export function corpsDeNotification({ type, acte = {}, motifSansConfirmation = null } = {}) {
  const ref = acte.fondement_reference || 'une convention'
  const article = acte.fondement_article || 'sans article'
  const nouveau = acte.nouveau_taux
  const ancien = acte.ancien_taux
  const date = String(acte.date_effet || '').slice(0, 10)

  const socle =
    `Nouveau fondement : ${ref}, ${article}. `
    + `Taux : ${ancien} % → ${nouveau} %, applicable à partir du ${date}. `
    + 'Les bulletins antérieurs gardent leur fondement d’origine : rien n’a été '
    + 'réécrit dans le passé.'

  if (type === TYPE_NOTIFICATION.SANS_CONFIRMATION) {
    /*  ⚠️ LA PHRASE QUI DOIT RESTER MÊME SI ELLE DÉPLAÎT.
        Une règle imposée se dit comme telle. Adoucir (« une mise à jour a été
        effectuée ») ferait passer une décision unilatérale pour une routine. */
    const motif = String(motifSansConfirmation || '').trim()
    return 'Le fondement de votre taux d’heures complémentaires a changé SANS votre '
      + 'confirmation. ' + socle
      + (motif ? ` Motif invoqué par le superadministrateur : ${motif}.` : '')
      + ' Vous pouvez contester ce point auprès du superadministrateur.'
  }

  if (type === TYPE_NOTIFICATION.A_CONFIRMER) {
    return 'Un changement de fondement a été demandé pour votre taux d’heures '
      + 'complémentaires. Il ne s’appliquera qu’après votre confirmation. ' + socle
  }

  if (type === TYPE_NOTIFICATION.REFUSE) {
    const motif = String(motifSansConfirmation || '').trim()
    return 'Votre refus est enregistré'
      + (motif ? ` (motif : ${motif})` : '') + '. '
      + 'Aucune règle n’a été modifiée : votre taux d’heures complémentaires reste '
      + 'celui que vous aviez fixé. Le superadministrateur en est informé et devra '
      + 'formuler une nouvelle demande.'
  }

  return 'Le changement de fondement que vous avez confirmé est appliqué. ' + socle
}

/**
 * La notification complète, prête à écrire.
 *
 * @returns {{type, titre, corps, gravite, acteId, regleId}|null}
 *          `null` si le type est inconnu : on n'invente pas un message.
 */
export function construireNotification({ type, acte = {}, motifSansConfirmation = null } = {}) {
  if (!Object.values(TYPE_NOTIFICATION).includes(type)) return null
  const corps = corpsDeNotification({ type, acte, motifSansConfirmation })
  /*  ⚠️ GARDE-FOU DE LONGUEUR, IDENTIQUE À LA CONTRAINTE SQL.
      Une notification vide passerait la validation JS et serait refusée par
      Postgres — exactement le genre d'accord à l'écran suivi d'un refus
      serveur qu'on a déjà corrigé ailleurs. */
  if (corps.trim().length < 20) return null
  return {
    type,
    titre: titreDe(type),
    corps,
    gravite: graviteDe(type),
    acteId: acte.id || null,
    regleId: acte.regle_id || null,
  }
}

/**
 * ⚠️ L'ACTE A-T-IL ÉTÉ PORTÉ À LA CONNAISSANCE DE L'ENTREPRISE ?
 *
 * C'est la question que l'écran du superadministrateur doit poser sur chaque
 * acte appliqué. `false` n'est pas un détail : c'est un acte régulier qui n'a
 * informé personne.
 */
export function entrepriseInformee(acte) {
  if (!acte) return false
  if (acte.etape !== 'appliquee') return true // rien à notifier tant que ce n'est pas appliqué
  return Boolean(acte.notifiee_le)
}

/**
 * Le ton d'un acte appliqué sans confirmation : ce que l'écran doit afficher.
 *
 * ⚠️ ON NE DIT PAS « APPLIQUÉ ». ON DIT « APPLIQUÉ SANS ACCORD ».
 *    Le premier se lit comme une réussite ; le second comme ce que c'est.
 */
export function libelleDeLActe(acte) {
  if (!acte) return { texte: 'Aucun acte', ton: 'neutre' }
  const sansAccord = acte.sans_confirmation === true

  if (acte.etape === 'appliquee') {
    if (sansAccord && !acte.notifiee_le) {
      return {
        texte: 'Appliqué sans accord, et l’entreprise n’a pas encore été prévenue',
        ton: 'critique',
      }
    }
    if (sansAccord) {
      return { texte: 'Appliqué sans accord de l’entreprise, qui en a été informée', ton: 'attention' }
    }
    return { texte: 'Appliqué après confirmation de l’entreprise', ton: 'normal' }
  }
  if (acte.etape === 'refusee') return { texte: 'Refusé par l’entreprise', ton: 'attention' }
  if (acte.etape === 'confirmee') return { texte: 'Confirmé, en attente d’application', ton: 'normal' }
  if (acte.etape === 'a_confirmer' || acte.etape === 'demandee') {
    return { texte: 'En attente de confirmation de l’entreprise', ton: 'attention' }
  }
  return { texte: acte.etape || 'État inconnu', ton: 'neutre' }
}

export default {
  TYPE_NOTIFICATION,
  GRAVITE,
  graviteDe,
  titreDe,
  corpsDeNotification,
  construireNotification,
  entrepriseInformee,
  libelleDeLActe,
}
