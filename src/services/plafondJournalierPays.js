// src/services/plafondJournalierPays.js
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 LE PLAFOND JOURNALIER — L'ARTICLE 146, PAS UN RÉGLAGE MAISON
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CE QUI ÉTAIT FAUX, CONSTATÉ LE 11/12/2026 SUR EN-NOUS (Bénin).
//
//    Le produit appliquait un seuil journalier de **8 heures**, écrit en dur
//    (`featureService.js`, `Pointages.jsx`) et recopié en base dans
//    `overtime_settings.daily_threshold`. Hippo BIYOKILA a pointé
//    07:51 → 00:44 le 10/12, soit 16 h 53. Le produit a répondu :
//
//        « 8 h 52 d'heures supplémentaires, dont 6 h 52 à +35 % »
//
//    Or l'article 146 de la loi 98-004 ne dit pas cela du tout. Il pose un
//    PLAFOND : « l'accomplissement d'heures supplémentaires ne peut avoir
//    pour effet de porter la durée effective du travail à plus de SOIXANTE
//    HEURES PAR SEMAINE, NI PLUS DE DOUZE HEURES PAR JOUR. »
//
//    12 h n'est donc pas un seuil de déclenchement : c'est une LIMITE. Une
//    journée de 16 h 53 n'est pas « 8 h 53 d'heures sup » — c'est une journée
//    qui dépasse de 4 h 53 la durée que la loi autorise. Ce n'est pas une
//    majoration à payer, c'est un dépassement à SIGNALER.
//
//    Et le seuil de déclenchement, lui, n'est pas journalier : l'article 147
//    décompte « de la 41e à la 48e heure », donc à la SEMAINE, sur une base
//    de 40 h (article 142). Aucun texte béninois ne dit « au-delà de 8 h par
//    jour ». Ce 8 ne venait d'aucune source.
//
// ═══════════════════════════════════════════════════════════════════════════
// LA RÈGLE, EN TROIS PHRASES
// ═══════════════════════════════════════════════════════════════════════════
//
//   1. Le plafond vient du PAYS (`temps_travail`, clé `plafond_journalier`).
//      Bénin : 12 h (art. 146). Un pays qui n'en déclare pas n'en reçoit pas.
//   2. L'entreprise peut le BAISSER, jamais le relever. Un plafond légal est
//      un maximum : rien dans le droit du travail ne permet de le négocier
//      à la hausse.
//   3. Au-delà, le produit ne fabrique pas de majoration : il DIT le
//      dépassement, avec son article, et laisse l'employeur décider.
//
// ⚠️ CE MODULE N'EST PAS UN MOTEUR DE PAIE. Il répond à une seule question :
//    « cette journée dépasse-t-elle ce que le pays autorise ? » et rend la
//    phrase qui le dit. Le calcul des heures supplémentaires reste à
//    `decompteHebdomadaire.js` (à la semaine) et à `featureService.js`.

import { reglePays, DOMAINE_TEMPS } from '../lib/conformiteTempsTravail'

/** Tolérance d'arithmétique : 12 h pile n'est pas un dépassement. */
const EPSILON_H = 1 / 3600

/**
 * Le plafond journalier du pays, en heures.
 *
 * ⚠️ Rend `null` quand le pays ne déclare rien — jamais un 8 ou un 12 de
 *    repli. Un plafond inventé se retrouve en infraction affichée sur une
 *    entreprise qui n'a rien fait de mal.
 *
 * @param {string|null} codePays
 * @returns {{valeur:number, article:string|null, nature:string|null, libelle:string}|null}
 */
export function plafondJournalierPays(codePays) {
  const code = String(codePays || '').toUpperCase()
  if (!code) return null
  const regle = reglePays(code, DOMAINE_TEMPS, 'plafond_journalier')
  if (!regle) return null
  const valeur = Number(regle.valeur)
  if (!Number.isFinite(valeur) || valeur <= 0) return null
  return {
    valeur,
    article: regle.article || null,
    //  ⚠️ La fiche BJ précise `nature: 'plafond_heures_sup_comprises'` : les
    //     12 h BORNENT la durée effective, heures supplémentaires comprises.
    //     Ce n'est pas une durée normale — le confondre paierait 12 h au
    //     tarif normal.
    nature: regle.nature || null,
    libelle: regle.libelle || 'Durée effective maximale par jour',
  }
}

/**
 * Le plafond EFFECTIF : celui du pays, éventuellement baissé par l'entreprise.
 *
 * ⚠️ Une valeur d'entreprise SUPÉRIEURE au plafond légal est REFUSÉE, pas
 *    appliquée : on garde le plafond du pays et on le dit. À l'inverse, une
 *    valeur plus basse est un choix légitime de l'employeur (il protège ses
 *    salariés au-delà du minimum) et elle s'applique.
 *
 * @param {string|null} codePays
 * @param {number|null|undefined} plafondEntreprise  ce que l'entreprise a saisi
 * @returns {{valeur:number|null, source:string, article:string|null,
 *            refus?:{valeurDemandee:number, motif:string}}}
 */
export function resoudrePlafondJournalier(codePays, plafondEntreprise) {
  const pays = plafondJournalierPays(codePays)

  const demandee = Number(plafondEntreprise)
  const aDemande = plafondEntreprise !== null
    && plafondEntreprise !== undefined
    && plafondEntreprise !== ''
    && Number.isFinite(demandee)
    && demandee > 0

  //  Pays muet : on ne compare à rien. Si l'entreprise a saisi un plafond,
  //  il s'applique comme règle d'entreprise — et on le dit.
  if (!pays) {
    if (!aDemande) return { valeur: null, source: 'pays_muet', article: null }
    return { valeur: demandee, source: 'entreprise', article: null }
  }

  if (!aDemande) {
    return { valeur: pays.valeur, source: 'pays', article: pays.article }
  }

  if (demandee > pays.valeur + EPSILON_H) {
    return {
      valeur: pays.valeur,
      source: 'pays',
      article: pays.article,
      refus: {
        valeurDemandee: demandee,
        motif:
          `${demandee} h dépasse le plafond légal de ${pays.valeur} h`
          + `${pays.article ? ` (${pays.article})` : ''}. Un plafond ne se relève `
          + "pas : la valeur du pays est conservée.",
      },
    }
  }

  return {
    valeur: demandee,
    source: 'entreprise',
    article: pays.article,
  }
}

/**
 * Cette journée dépasse-t-elle le plafond ? Et de combien ?
 *
 * ⚠️ C'est un CONSTAT, pas un refus de calculer. On n'ampute pas les heures :
 *    une journée réellement pointée reste réellement pointée. On dit
 *    seulement qu'elle sort du cadre légal, avec sa source.
 *
 * @param {number} secondesTravaillees
 * @param {{valeur:number|null, article:string|null, source:string}} plafond
 * @returns {null|{depassementHeures:number, plafondHeures:number,
 *                 article:string|null, texte:string, gravite:string}}
 */
export function controlerPlafondJournee(secondesTravaillees, plafond) {
  const plafondH = Number(plafond?.valeur)
  if (!Number.isFinite(plafondH) || plafondH <= 0) return null

  const heures = Number(secondesTravaillees) / 3600
  if (!Number.isFinite(heures) || heures <= plafondH + EPSILON_H) return null

  const depassement = heures - plafondH
  const minutes = Math.round(depassement * 60)
  const heuresAffichees = Math.floor(minutes / 60)
  const minutesRestantes = minutes % 60
  const duree = minutesRestantes === 0
    ? `${heuresAffichees} h`
    : `${heuresAffichees} h ${String(minutesRestantes).padStart(2, '0')}`

  const article = plafond.article
  return {
    depassementHeures: Number(depassement.toFixed(4)),
    plafondHeures: plafondH,
    article,
    gravite: 'depassement_plafond_legal',
    texte:
      `Cette journée dure ${duree} de plus que le plafond de ${plafondH} h`
      + `${article ? ` fixé par l'${article}` : ''}. Le plafond borne la durée `
      + "EFFECTIVE, heures supplémentaires comprises : le dépasser n'est pas "
      + 'une majoration à payer : c’est une journée hors cadre légal.',
  }
}

/**
 * Le plafond, expliqué pour un écran de réglages — d'où il vient, ce qu'on
 * peut en faire, ce qu'on ne peut pas.
 *
 * @param {string|null} codePays
 * @returns {object|null}
 */
export function expliquerPlafondJournalier(codePays) {
  const pays = plafondJournalierPays(codePays)
  if (!pays) {
    return {
      connu: false,
      texte:
        "Ce pays ne déclare pas de plafond journalier dans sa fiche. Le "
        + "produit n'en invente pas : aucun dépassement ne sera signalé, et "
        + "c'est une ignorance, pas une conformité.",
    }
  }
  return {
    connu: true,
    valeur: pays.valeur,
    article: pays.article,
    nature: pays.nature,
    texte:
      `${pays.valeur} h par jour${pays.article ? ` (${pays.article})` : ''}. `
      + "C'est un MAXIMUM : votre entreprise peut le baisser, jamais le "
      + 'relever. Ce n\'est pas un seuil de déclenchement des heures '
      + 'supplémentaires — celles-ci se décomptent à la semaine.',
  }
}
