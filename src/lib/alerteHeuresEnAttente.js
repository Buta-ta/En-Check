// src/lib/alerteHeuresEnAttente.js
// ═══════════════════════════════════════════════════════════════════════════
// 🔔 ROUND 199 — QUAND FAUT-IL DÉRANGER L'ENTREPRISE POUR UNE DETTE ?
// ═══════════════════════════════════════════════════════════════════════════
//
// LE TROU QUE CE MODULE BOUCHE
//
//   Le round 198 a rendu la dette visible SUR LE BULLETIN du salarié, et a
//   empêché la paie de se dire définitive. Mais l'employeur, lui, n'était
//   prévenu nulle part : il fallait qu'il ouvre l'écran des heures pour voir
//   l'encadré. Une dette qu'on ne découvre qu'en cherchant n'est pas signalée,
//   elle est disponible.
//
//   Le type `heures_complementaires_en_attente` existait en base depuis le
//   round 198 — sans aucun émetteur. C'est ce que ce module décide.
//
// ───────────────────────────────────────────────────────────────────────────
// ⚠️ LA DIFFICULTÉ N'EST PAS D'ENVOYER, C'EST DE NE PAS ENVOYER TROP
// ───────────────────────────────────────────────────────────────────────────
//
//   Un écran de pointage recalcule à chaque rendu. Un émetteur naïf
//   déposerait donc une notification par rendu — et une entreprise qui reçoit
//   trois cents fois « 7 h restent à valoriser » désapprend la notification.
//   C'est le défaut classique des alertes, et il coûte plus cher que l'alerte
//   manquante : il détruit la valeur de toutes les suivantes.
//
//   ⚠️ TROIS GARDE-FOUS, ET ILS SE CUMULENT :
//     ① un SEUIL — en dessous, on ne dérange pas pour une heure isolée ;
//     ② une MÉMOIRE — si la même dette a déjà été signalée, on ne répète pas ;
//     ③ une EMPREINTE — la clé de cette mémoire n'est pas « entreprise » mais
//        « entreprise + quelles heures, depuis quand ».
//
//   ⚠️ ET L'EMPREINTE CHANGE QUAND LA DETTE CHANGE. Une dette de 7 h signalée
//      en mars ne doit pas empêcher de signaler 20 h en avril : ce n'est pas
//      la même dette. La clé porte donc les heures ET la période la plus
//      ancienne concernée.
// ═══════════════════════════════════════════════════════════════════════════

/*  ⚠️ LE SEUIL. Pourquoi 4 heures ?
    Ce n'est pas un chiffre légal — aucun texte ne dit « en dessous de tant
    d'heures, taisez-vous ». C'est un arbitrage d'attention, assumé et écrit :
    en dessous de quatre heures, l'information est déjà sur le bulletin du
    salarié et dans l'encadré de l'écran. Déposer en plus une notification
    pour deux heures créerait du bruit sans changer la décision de personne.

    ⚠️ ET C'EST UN PARAMÈTRE, PAS UNE CONSTANTE CACHÉE : un appelant peut le
    changer. Un seuil qu'on ne peut pas desserrer finit par être contourné
    ailleurs. */
export const SEUIL_HEURES_SIGNIFICATIF = 4

/** Le type de notification déposé. ⚠️ Il existe déjà en base. */
export const TYPE = 'heures_complementaires_en_attente'

/**
 * L'empreinte d'une dette : ce qui la distingue d'une autre dette.
 *
 * ⚠️ NE PAS UTILISER LA DATE DU JOUR. Une empreinte qui change chaque jour
 *    ferait redéposer une notification tous les matins — exactement le bruit
 *    qu'on veut éviter.
 *
 * @param {object} options
 * @param {string} options.entrepriseId
 * @param {number} options.heures
 * @param {string|null} [options.periode]  « YYYY-MM » de la période concernée
 * @returns {string}
 */
export function empreinteDeLaDette({ entrepriseId = '', heures = 0, periode = null } = {}) {
  /*  ⚠️ Les heures sont arrondies AVANT d'entrer dans la clé.
      Une dette de 7,0000001 h et une de 7 h sont la même dette : les compter
      comme deux ferait redéposer une notification pour un arrondi flottant. */
  const h = Math.round(Number(heures) * 100) / 100
  return `${entrepriseId}|${periode || 'sans-periode'}|${h}`
}

/**
 * Faut-il déposer une notification ?
 *
 * @param {object} options
 * @param {number} options.heures             les heures en attente
 * @param {string|null} [options.periode]
 * @param {string} [options.entrepriseId]
 * @param {Array<string>} [options.empreintesDejaSignalees]  les empreintes déjà déposées
 * @param {number} [options.seuil]
 * @returns {{deposer: boolean, raison: string, empreinte: string|null,
 *            titre: string|null, corps: string|null, gravite: string}}
 */
export function deciderAlerte({
  heures = 0,
  periode = null,
  entrepriseId = '',
  empreintesDejaSignalees = [],
  seuil = SEUIL_HEURES_SIGNIFICATIF,
} = {}) {
  const h = Number(heures)
  const hrs = Number.isFinite(h) && h > 0 ? Math.round(h * 100) / 100 : 0

  //  ① Rien à signaler : aucune dette.
  if (hrs <= 0) {
    return {
      deposer: false,
      raison: 'aucune_heure_en_attente',
      empreinte: null,
      titre: null,
      corps: null,
      gravite: 'information',
    }
  }

  //  ② En dessous du seuil : l'information existe déjà ailleurs.
  if (hrs < seuil) {
    return {
      deposer: false,
      raison: 'sous_le_seuil',
      empreinte: null,
      titre: null,
      corps: null,
      gravite: 'information',
    }
  }

  const empreinte = empreinteDeLaDette({ entrepriseId, heures: hrs, periode })

  //  ③ Déjà signalée : on ne répète pas.
  const dejaVu = Array.isArray(empreintesDejaSignalees)
    && empreintesDejaSignalees.includes(empreinte)
  if (dejaVu) {
    return {
      deposer: false,
      raison: 'deja_signalee',
      empreinte,
      titre: null,
      corps: null,
      gravite: 'attention',
    }
  }

  return {
    deposer: true,
    raison: 'a_signaler',
    empreinte,
    titre: `${hrs} h d’heures complémentaires restent à valoriser`,
    /*  ⚠️ LE CORPS DIT TROIS CHOSES, DANS CET ORDRE : ce qui se passe, ce que
        ça coûte (rien n'est perdu), et ce qu'il faut faire. Un message qui
        s'arrête à la première ligne inquiète sans orienter. */
    corps:
      `${hrs} heures complémentaires ont été travaillées et ne peuvent pas être `
      + `payées faute d’un taux de majoration fondé. Elles sont dues : elles `
      + `apparaissent sur le bulletin du salarié et le bulletin ne peut pas être `
      + `déclaré définitif tant qu’elles restent en attente. `
      + `Pour les débloquer : une convention collective de branche, ou à défaut `
      + `une décision de l’entreprise motivée et datée. Le taux ne peut pas être `
      + `inventé : aucun texte béninois lu ne le fixe.`,
    /*  ⚠️ `attention` ET NON `critique`. Une dette non chiffrée est un problème
        à traiter, pas une règle imposée en douce. Réserver `critique` à ce qui
        est fait sans accord garde son sens — et c'est ce qui fait qu'on le
        remarque. */
    gravite: 'attention',
  }
}

/**
 * Les empreintes des notifications déjà déposées, à partir des lignes en base.
 *
 * ⚠️ ON RELIT L'EMPREINTE DANS LE CORPS, PAS DANS UNE COLONNE.
 *    Ajouter une colonne aurait demandé une migration ; surtout, le corps est
 *    la seule chose que l'entreprise LIT. Reconstruire l'empreinte depuis ce
 *    qu'elle a lu garantit que la mémoire et le message parlent de la même
 *    chose — une colonne technique pourrait dériver sans que personne ne le
 *    voie.
 *
 * @param {Array<object>} notifications  les lignes reçues de la base
 * @param {object} [contexte]
 * @param {string} [contexte.entrepriseId]  l'entreprise interrogée — la ligne
 *        rendue par la RPC ne la porte pas, et sans elle la mémoire est vide.
 * @param {string} [contexte.periode]
 * @returns {Array<string>}  les empreintes (une par couple entreprise/période/heures)
 */
export function empreintesDesNotifications(notifications = [], { entrepriseId = '', periode = null } = {}) {
  /*  ⚠️ FORME VOLONTAIREMENT TOLÉRANTE : on accepte qu'un appelant passe les
      notifications brutes. Ce qui compte est de ne PAS planter sur une ligne
      inattendue — une alerte qui tombe en erreur cesse d'alerter. */
  return (Array.isArray(notifications) ? notifications : [])
    .filter((n) => n && n.type === TYPE)
    .map((n) => {
      /*  ⚠️ L'HEURE EST DANS LE TITRE — c'est ce que l'entreprise lit en
          premier, et le relire LÀ garantit que la mémoire et le message
          parlent de la même chose. Une colonne technique pourrait dériver
          sans que personne ne le voie ; le texte lu, non.

          ⚠️ ON ANCRE SUR « h » SUIVI D'UN ESPACE OU D'UNE FIN, ET ON NE
             PREND PAS LE PREMIER NOMBRE VENU : « 7 h d'heures » contient
             aussi le « 7 » de rien d'autre, mais un titre qui commencerait
             par une date (« le 12/03, 7 h… ») ferait lire 12. Le `\b` et le
             `h` collé au nombre évitent ce piège. */
      const m = String(n.titre || '').match(/(\d+(?:[.,]\d+)?)\s*h\b/i)
      const heures = m ? Number(String(m[1]).replace(',', '.')) : null
      if (heures === null || !Number.isFinite(heures)) return null

      /*  🔴 LE DÉFAUT QUE LE TEST A ATTRAPÉ.
          `n.entreprise_id` n'existe pas sur les lignes que l'écran reçoit :
          `encheck_notifications_non_lues` rend `(id, type, titre, corps,
          gravite, acte_id, creee_le)` — sans l'entreprise. L'empreinte
          devenait donc `|sans-periode|7` au lieu de `ENT|sans-periode|7`, et
          la mémoire ne reconnaissait JAMAIS une dette déjà signalée : une
          notification par rendu d'écran, exactement le bruit qu'on voulait
          éviter.
          ⚠️ On accepte donc l'entreprise de l'appelant quand la ligne ne la
          porte pas — c'est la même entreprise par construction, puisqu'on
          interroge la base pour une entreprise à la fois. */
      return empreinteDeLaDette({
        entrepriseId: n.entreprise_id || entrepriseId || '',
        heures,
        periode: n.periode || periode || null,
      })
    })
    .filter(Boolean)
}

export default {
  SEUIL_HEURES_SIGNIFICATIF,
  TYPE,
  empreinteDeLaDette,
  deciderAlerte,
  empreintesDesNotifications,
}
