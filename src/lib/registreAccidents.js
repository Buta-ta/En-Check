/**
 * LES ACCIDENTS DU TRAVAIL — le délai et les destinataires viennent du PAYS
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ CE FICHIER A CHANGÉ DE NATURE AU ROUND 153.
 *
 *   Au round 152 il portait `DELAI_LEGAL_HEURES = 48`, deux destinataires
 *   nommés, et l'article 57 de la loi béninoise. Tout cela est béninois.
 *   L'appliquer au Congo aurait été une faute — et recopier un délai d'un pays
 *   à l'autre est plus grave qu'un délai absent : un chiffre faux a l'air
 *   d'une règle.
 *
 *   Ces valeurs vivent désormais dans la fiche pays. Ce fichier ne garde que
 *   l'ARITHMÉTQUE, qui est universelle : compter des heures, comparer à une
 *   échéance, distinguer un retard acquis d'un travail en cours.
 *
 * ⚠️ CE QUI RESTE VRAI DANS TOUS LES DROITS, ET QUI EST ICI
 *
 *   1. Le délai court à partir du DÉCLENCHEUR que la fiche nomme — pas
 *      nécessairement de l'accident.
 *   2. Sans date de déclencheur, aucun délai n'est calculable. On ne dit pas
 *      « à l'heure » par défaut.
 *   3. Un destinataire non déclaré après l'échéance est EN RETARD, pas
 *      « à faire ». Le retard est acquis ; le classer « à faire » laisserait
 *      croire qu'il est encore temps.
 */

import { fichePays, obligationPays, sourcesDeLObligation } from '../data/pays'
import { calculerEcheance } from './moteurObligations'
import { delaiEnHeures } from './socleJuridique'

/** Le domaine qui porte l'obligation dans une fiche pays. */
export const DOMAINE_ACCIDENT = 'accident_travail'

/** Les trois états d'une déclaration. Aucun état intermédiaire inventé. */
export const ETAT_DECLARATION = Object.freeze({
  A_FAIRE: 'A_FAIRE',
  FAITE: 'FAITE',
  EN_RETARD: 'EN_RETARD',
})

/** Une date/heure ISO en millisecondes locales, sans conversion de fuseau. */
function instant(valeur) {
  if (!valeur) return null
  const t = String(valeur).trim()
  const complet = t.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/)
  if (complet) {
    const [, y, mo, d, h, mi, se] = complet
    return new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(se || 0)).getTime()
  }
  const seule = t.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (seule) {
    const [, y, mo, d] = seule
    return new Date(Number(y), Number(mo) - 1, Number(d), 0, 0, 0).getTime()
  }
  return null
}

/**
 * Les heures entre deux instants, sans conversion de fuseau.
 *
 * ⚠️ On ne passe pas par `Date.parse` d'une date seule : elle serait interprétée
 *    en UTC, ce qui décale de plusieurs heures et fausserait un délai de 48 h.
 *
 * @returns {number|null} heures, ou null si l'une des bornes est illisible
 */
export function heuresEntre(depart, arrivee) {
  const a = instant(depart)
  const b = instant(arrivee)
  if (a === null || b === null) return null
  return (b - a) / 3600000
}

/**
 * L'obligation « accident du travail » d'un pays, avec ses sources résolues.
 *
 * ⚠️ Rend `null` si le pays n'a pas de fiche, et l'obligation INCONNU si le
 *    domaine est déclaré sans être renseigné. Les deux refus sont différents.
 */
export function obligationAccident(code) {
  const fiche = fichePays(code)
  if (!fiche) return null
  const obligation = obligationPays(code, DOMAINE_ACCIDENT)
  if (!obligation) return null
  const { resolues } = sourcesDeLObligation(code, obligation)
  return { fiche, obligation, sources: resolues }
}

/** Le délai du pays, en heures — ou null s'il n'est pas exprimable en heures. */
export function delaiLegalHeures(code) {
  const o = obligationAccident(code)
  if (!o?.obligation?.delai) return null
  return delaiEnHeures(o.obligation.delai)
}

/** Les destinataires imposés par le pays. */
export function destinatairesPays(code) {
  const o = obligationAccident(code)
  return (o?.obligation?.destinataires || []).map(d => ({
    ...d,
    article: o.obligation.sources?.join(', ') || null,
  }))
}

/**
 * L'état d'un accident, calculé à un instant donné, pour un pays.
 *
 * @param {object} accident
 *   - `survenu_le`   : date/heure de l'accident
 *   - `informe_le`   : date/heure du DÉCLENCHEUR (souvent l'information de l'employeur)
 *   - `declarations` : { <cle_destinataire>: date ISO }
 * @param {string} code  le pays
 * @param {string} [maintenant] instant de référence. Défaut : maintenant.
 */
export function etatAccident(accident = {}, code = 'BJ', maintenant = null) {
  const contexte = obligationAccident(code)
  if (!contexte) {
    return {
      calculable: false,
      motif: `Aucune obligation « accident du travail » déclarée pour « ${code} ».`,
      destinataires: [],
      retard: null,
      en_retard: null,
    }
  }

  const { obligation } = contexte
  const decl = accident.declarations || {}
  const ref = maintenant || new Date().toISOString()

  // ⚠️ Le déclencheur est NOMMÉ PAR LE PAYS. Au Bénin c'est l'information de
  //    l'employeur, pas l'accident. On lit `evenement`, et on ne présume rien.
  const champDeclencheur = declarationChampDeclencheur(obligation)
  //  ⚠️ On accepte AUSSI la clé générique `declencheur_le`. Bénin : informé le
  //  24/10. Bangladesh : blessé le 24/10. Un pays qui déclarerait
  //  `evenement: 'accident'` lirait `accident_le` — jamais la bonne clé par
  //  hasard, toujours celle que SA fiche nomme.
  const valeurDeclencheur = accident[champDeclencheur] ?? accident.declencheur_le ?? null

  if (!obligation.delai) {
    return {
      calculable: false,
      motif:
        `Le pays « ${code} » ne déclare aucun délai pour la déclaration d'accident. `
        + "Ce n'est pas un oubli : recopier le délai d'un autre pays serait pire "
        + "qu'un délai absent.",
      destinataires: (obligation.destinataires || []).map(d => ({
        ...d, etat: ETAT_DECLARATION.A_FAIRE, heures: null,
      })),
      retard: null,
      en_retard: null,
    }
  }

  if (!valeurDeclencheur) {
    return {
      calculable: false,
      motif:
        `Le déclencheur du délai (« ${champDeclencheur} ») n'est pas renseigné. `
        + "Le délai court à partir de là : sans cette date, aucun retard ne peut "
        + 'être établi ni écarté.',
      destinataires: (obligation.destinataires || []).map(d => ({
        ...d, etat: ETAT_DECLARATION.A_FAIRE, heures: null,
      })),
      retard: null,
      en_retard: null,
    }
  }

  const ech = calculerEcheance(obligation, valeurDeclencheur)
  const limiteHeures = delaiEnHeures(obligation.delai)

  const destinataires = (obligation.destinataires || []).map(d => {
    const envoye = decl[d.cle] || null

    if (!envoye) {
      // ⚠️ Sans délai exprimable en heures, on ne peut pas qualifier un retard.
      if (limiteHeures === null) {
        return { ...d, etat: ETAT_DECLARATION.A_FAIRE, heures: null }
      }
      const ecoule = heuresEntre(valeurDeclencheur, ref)
      const enRetard = ecoule !== null && ecoule > limiteHeures
      return {
        ...d,
        etat: enRetard ? ETAT_DECLARATION.EN_RETARD : ETAT_DECLARATION.A_FAIRE,
        heures: ecoule === null ? null : Number(ecoule.toFixed(1)),
        heures_restantes: ecoule === null
          ? null
          : Number((limiteHeures - ecoule).toFixed(1)),
      }
    }

    const h = heuresEntre(valeurDeclencheur, envoye)
    return {
      ...d,
      etat: limiteHeures !== null && h !== null && h > limiteHeures
        ? ETAT_DECLARATION.EN_RETARD
        : ETAT_DECLARATION.FAITE,
      heures: h === null ? null : Number(h.toFixed(1)),
      envoye_le: envoye,
    }
  })

  const tousFaits = destinataires.every(d => d.etat === ETAT_DECLARATION.FAITE)
  const auMoinsUnRetard = destinataires.some(d => d.etat === ETAT_DECLARATION.EN_RETARD)

  return {
    calculable: true,
    declencheur: champDeclencheur,
    valeur_declencheur: valeurDeclencheur,
    echeance: ech.calculable ? ech.echeance : null,
    destinataires,
    /** `null` tant que tout n'est pas fait : on ne dit pas « à l'heure » par défaut. */
    en_retard: auMoinsUnRetard ? true : (tousFaits ? false : null),
    complet: tousFaits,
    retard: auMoinsUnRetard
      ? destinataires
        .filter(d => d.etat === ETAT_DECLARATION.EN_RETARD && d.heures !== null && limiteHeures !== null)
        .map(d => ({
          destinataire: d.libelle,
          heures: d.heures,
          depassement: Number((d.heures - limiteHeures).toFixed(1)),
        }))
      : [],
  }
}

/**
 * Le champ d'accident qui porte le déclencheur du délai.
 *
 * ⚠️ La fiche déclare `evenement: 'information_employeur'` ; on le transforme
 *    en nom de champ sans connaître le pays. Un pays qui déclarerait
 *    `evenement: 'accident'` lirait `accident_le`. C'est volontaire : le nom
 *    reste lisible et vérifiable dans la fiche.
 */
export function declarationChampDeclencheur(obligation) {
  const ev = obligation?.delai?.evenement
  if (!ev || ev === 'information_employeur') return 'informe_le'
  return `${String(ev).replace(/_/g, '')}_le`
}

/**
 * Le registre des accidents d'un pays.
 *
 * ⚠️ L'ORDRE EST CHRONOLOGIQUE, et un accident sans date n'est pas placé au
 *    1er janvier 1970 : il va en fin, signalé.
 */
export function construireRegistreAccidents(accidents = [], code = 'BJ', options = {}) {
  const maintenant = options.maintenant || new Date().toISOString()

  const avecDate = []
  const sansDate = []
  for (const a of accidents || []) {
    if (a?.survenu_le) avecDate.push(a)
    else sansDate.push(a)
  }
  avecDate.sort((x, y) => (String(x.survenu_le) < String(y.survenu_le) ? -1 : 1))

  const etats = {}
  const lignes = []

  for (const a of [...avecDate, ...sansDate]) {
    const e = etatAccident(a, code, maintenant)
    etats[a.id] = e
    lignes.push({
      id: a.id,
      salarie: a.salarie_nom || a.employee_id || 'non renseigné',
      survenu_le: a.survenu_le || null,
      informe_le: a.informe_le || null,
      nature: a.nature || 'non renseignée',
      gravite: a.gravite || 'non renseignée',
      etat: e,
    })
  }

  const enRetard = lignes.filter(l => l.etat.en_retard === true)
  const nonCalculables = lignes.filter(l => l.etat.calculable === false)
  const incomplets = lignes.filter(
    l => l.etat.calculable && !l.etat.complet && l.etat.en_retard === null,
  )

  const limite = delaiLegalHeures(code)
  const avertissements = []

  if (enRetard.length > 0) {
    avertissements.push({
      gravite: 'retard',
      texte:
        `${enRetard.length} accident(s) déclaré(s) hors du délai de ${limite} heures `
        + `fixé par le pays « ${code} ». Le retard est acquis : il ne se corrige pas, `
        + 'il se documente.',
      lignes: enRetard.map(l => ({
        salarie: l.salarie,
        survenu_le: l.survenu_le,
        depassements: l.etat.retard,
      })),
    })
  }
  if (incomplets.length > 0) {
    avertissements.push({
      gravite: 'en_cours',
      texte:
        `${incomplets.length} accident(s) dont la déclaration n'est pas terminée : `
        + 'le pays impose plusieurs destinataires, pas un seul.',
      lignes: incomplets.map(l => ({
        salarie: l.salarie,
        restant: l.etat.destinataires
          .filter(d => d.etat !== ETAT_DECLARATION.FAITE)
          .map(d => ({ destinataire: d.libelle, heures_restantes: d.heures_restantes })),
      })),
    })
  }
  if (nonCalculables.length > 0) {
    avertissements.push({
      gravite: 'manquant',
      texte:
        `${nonCalculables.length} accident(s) pour lesquels aucun délai ne peut être `
        + "établi, dans un sens ni dans l'autre.",
      lignes: nonCalculables.map(l => ({ salarie: l.salarie, motif: l.etat.motif })),
    })
  }

  return {
    pays: code,
    lignes,
    etats,
    totaux: {
      accidents: lignes.length,
      en_retard: enRetard.length,
      non_calcules: nonCalculables.length,
      incomplets: incomplets.length,
    },
    avertissements,
    tenable: lignes.length > 0,
    /** ⚠️ Sans délai national, le registre reste tenable — mais il ne juge rien. */
    juge: limite !== null,
  }
}

/**
 * Ce que le document doit porter pour ne pas se faire passer pour un formulaire
 * officiel.
 *
 * ⚠️ Les textes viennent de la fiche. Aucun article n'est cité en dur ici.
 */
export function mentionsObligatoires(code) {
  const contexte = obligationAccident(code)
  if (!contexte) {
    return [{ niveau: 'NON_LU', texte: `Aucune obligation déclarée pour « ${code} ».` }]
  }
  const { obligation, sources } = contexte
  const mentions = []

  for (const s of sources) {
    const lue = s.preuve === 'LU' || s.preuve === 'LU_PARTIELLEMENT'
    mentions.push({
      niveau: lue ? s.nature : 'NON_LU',
      texte: lue
        ? `${s.reference} — lu.`
        : `${s.reference} — existence certaine, contenu NON LU.`,
      url: s.url,
      preuve: s.preuve,
    })
  }

  // ⚠️ Si la forme officielle n'a pas été lue, le document doit le DIRE : il est
  //    un état des faits, pas un formulaire de déclaration.
  if (obligation.forme?.officiel_non_lu) {
    mentions.push({
      niveau: 'NON_LU',
      texte:
        "La forme officielle de la déclaration est fixée par un texte qui n'a pas été "
        + 'lu. Ce document est un ÉTAT DES FAITS daté et signable, PAS un formulaire '
        + 'officiel de déclaration.',
    })
  }

  for (const a of obligation.avertissements || []) {
    mentions.push({ niveau: 'ATTENTION', texte: a })
  }

  return mentions
}
