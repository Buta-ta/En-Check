// src/lib/valorisationHeuresComplementaires.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 192 — CE QUE LE TAUX DEVIENT QUAND IL EXISTE
// ═══════════════════════════════════════════════════════════════════════════
//
// Au round 191, le taux des heures complémentaires est devenu saisissable,
// avec sa source, son article et sa date. Il était lu et AFFICHÉ. Il ne
// changeait pas un franc sur un bulletin.
//
// Ce module fait la dernière étape : transformer des heures comptées en un
// montant, QUAND — et seulement quand — un taux fondé existe.
//
// ⚠️ CE MODULE NE FIXE TOUJOURS AUCUN TAUX.
//   Il ne prend pas de défaut, ne retombe sur rien, ne « suppose pas 10 % ».
//   Sans taux, il rend `payable: false` avec un motif, et zéro. Un montant
//   inventé sur un bulletin est un rappel de salaire à la clé.
//
// ⚠️ LES TROIS ÉTATS, ET ILS NE SE CONFONDENT PAS.
//   · `payable: false, raison: 'aucun_taux'`   → rien n'est fixé ;
//   · `payable: false, raison: 'taux_a_verifier'` → un taux existe mais sa
//     source ne fonde rien (non lue, abrogée) : on ne paie pas ;
//   · `payable: true`                          → le montant, avec sa preuve.
//   Une absence de taux et un taux qu'on refuse de croire ne se soignent pas
//   de la même façon : la première demande une saisie, la seconde une relecture
//   du texte. Les confondre ferait chercher au mauvais endroit.
//
// ⚠️ LE MONTANT EST CELUI DU TEMPS DE TRAVAIL, PAS UNE PRIME.
//   Une heure complémentaire se paie taux horaire × (1 + majoration / 100).
//   La majoration de 0 % n'est pas une erreur : c'est le cas où la convention
//   ne prévoit aucune majoration, et 0 % doit alors produire le taux horaire
//   plein — pas zéro franc.
// ═══════════════════════════════════════════════════════════════════════════

import { PREUVES_UTILISABLES } from './socleJuridique'
//  ⚖️ ROUND 192 (R7) — L'ÂGE DE LA PREUVE DU TAUX AUSSI.
//  ⚠️ Une majoration fixée par une convention lue en 2019 se paie — mais le
//     bulletin ne doit pas la présenter comme vérifiée hier. Le montant est
//     juste ; ce qu'on sait de sa source ne l'est pas.
import { fraicheurDUneSource } from './fraicheurDeLaPreuve'

/** Pourquoi un montant n'est pas versé. Jamais un code muet. */
export const RAISONS_HC = Object.freeze({
  AUCUN_TAUX: 'aucun_taux',
  TAUX_A_VERIFIER: 'taux_a_verifier',
  HEURES_AUCUNES: 'heures_aucunes',
  TAUX_HORAIRE_INCONNU: 'taux_horaire_inconnu',
})

const arrondi = (v) => Math.round(Number(v) * 100) / 100
const arrondiFranc = (v) => Math.round(Number(v))

/**
 * Ce taux peut-il être versé ? On ne juge pas son montant, on juge sa preuve.
 *
 * ⚠️ C'EST LA MÊME RÈGLE QU'À LA SAISIE (`validerTauxComplementaires`), mais
 *    elle est rejouée ICI parce qu'une ligne peut avoir été écrite avant une
 *    relecture, ou par un chemin qui n'est pas l'écran. Une base ne se relit
 *    pas toute seule : ce qui a été valide en février peut ne plus l'être.
 *
 * @param {object|null} ligne  la ligne de `encheck_taux_heures_complementaires`
 * @returns {{ok: boolean, raison: string|null, motif: string|null}}
 */
export function verifierTauxPayable(ligne) {
  if (!ligne || ligne.taux === null || ligne.taux === undefined || ligne.taux === '') {
    return {
      ok: false,
      raison: RAISONS_HC.AUCUN_TAUX,
      motif:
        'Aucun taux d’heures complémentaires n’est fixé : ces heures sont '
        + 'comptées et non valorisées.',
    }
  }

  //  ⚠️ `Number('') === 0`. Une chaîne vide deviendrait « 0 % », donc un
  //     montant au taux horaire nu, présenté comme une majoration conventionnelle.
  const valeur = Number(ligne.taux)
  if (!Number.isFinite(valeur) || valeur < 0 || valeur > 200) {
    return {
      ok: false,
      raison: RAISONS_HC.TAUX_A_VERIFIER,
      motif: `Le taux enregistré (${ligne.taux}) est hors des bornes admises : il n’est pas versé.`,
    }
  }

  const nature = ligne.nature
  if (nature !== 'convention' && nature !== 'entreprise') {
    return {
      ok: false,
      raison: RAISONS_HC.TAUX_A_VERIFIER,
      motif:
        `La nature du taux (${nature || 'absente'}) ne permet pas de le verser : `
        + 'seules une convention ou une décision motivée de l’entreprise le peuvent.',
    }
  }

  if (!ligne.source_preuve || !PREUVES_UTILISABLES.includes(ligne.source_preuve)) {
    return {
      ok: false,
      raison: RAISONS_HC.TAUX_A_VERIFIER,
      motif:
        'La source du taux n’a pas été lue : une valeur dont on ne peut pas '
        + 'vérifier le texte n’est pas versée.',
    }
  }

  if (!ligne.source_reference) {
    return {
      ok: false,
      raison: RAISONS_HC.TAUX_A_VERIFIER,
      motif: 'Le taux n’indique pas la source qui le fixe : il n’est pas versé.',
    }
  }

  if (!ligne.article_cite || !/art(icle|\.)?\s*\d/i.test(String(ligne.article_cite))) {
    return {
      ok: false,
      raison: RAISONS_HC.TAUX_A_VERIFIER,
      motif: 'Le taux ne cite aucun article identifiable : il n’est pas versé.',
    }
  }

  //  ⚠️ Une décision d'entreprise SANS motif reste non versable, même si elle
  //     a été écrite : le motif est ce qui la distingue d'une faute de frappe,
  //     et c'est un humain qui doit pouvoir la relire dans deux ans.
  if (nature === 'entreprise' && String(ligne.motif || '').trim().length < 10) {
    return {
      ok: false,
      raison: RAISONS_HC.TAUX_A_VERIFIER,
      motif:
        'La décision d’entreprise qui fixe ce taux n’est pas motivée : elle '
        + 'n’est pas versée tant que son motif n’est pas écrit.',
    }
  }

  return { ok: true, raison: null, motif: null }
}

/**
 * Le montant des heures complémentaires d'un salarié.
 *
 * @param {object} options
 * @param {number} options.heures          heures complémentaires de la période
 * @param {number|null} options.tauxHoraire  francs par heure
 * @param {object|null} options.taux       la ligne de taux applicable
 * @param {string} [options.devise]
 * @returns {object} `{payable, montant, heures, taux, raison, motif, ligne, source}`
 */
export function valoriserHeuresComplementaires({
  heures = 0,
  tauxHoraire = null,
  taux = null,
  devise = 'XOF',
  /*  ⚠️ LA DATE DE RÉFÉRENCE EST INJECTABLE, et c'est indispensable : sans
      elle, chaque test dépendrait du jour où on l'exécute, et un test qui
      vieillit finit par échouer sans qu'on ait rien changé. */
  dateReference = null,
} = {}) {
  const h = Number(heures)
  const heuresRetenues = Number.isFinite(h) && h > 0 ? arrondi(h) : 0

  const base = {
    payable: false,
    montant: 0,
    heures: heuresRetenues,
    taux: null,
    tauxHoraire: null,
    devise,
    ligne: null,
    source: null,
    raison: null,
    motif: null,
  }

  if (heuresRetenues <= 0) {
    return {
      ...base,
      raison: RAISONS_HC.HEURES_AUCUNES,
      motif: 'Aucune heure complémentaire sur la période : rien à valoriser.',
    }
  }

  const recevabilite = verifierTauxPayable(taux)
  if (!recevabilite.ok) {
    return {
      ...base,
      raison: recevabilite.raison,
      motif: recevabilite.motif,
      //  ⚠️ On rend la ligne même refusée : l'écran doit pouvoir montrer CE
      //     QUI a été saisi et pourquoi ce n'est pas versé. La cacher ferait
      //     croire que rien n'existe.
      ligne: taux || null,
    }
  }

  const th = Number(tauxHoraire)
  if (!Number.isFinite(th) || th <= 0) {
    return {
      ...base,
      raison: RAISONS_HC.TAUX_HORAIRE_INCONNU,
      motif:
        'Le taux horaire du salarié est inconnu : le montant ne peut pas être '
        + 'calculé, et il n’est pas inventé.',
      ligne: taux,
    }
  }

  const majoration = Number(taux.taux)
  const montant = arrondiFranc(heuresRetenues * th * (1 + majoration / 100))

  return {
    payable: true,
    montant,
    heures: heuresRetenues,
    taux: majoration,
    tauxHoraire: th,
    devise,
    ligne: taux,
    source: {
      reference: taux.source_reference || null,
      article: taux.article_cite || null,
      nature: taux.nature,
      preuve: taux.source_preuve,
      dateEffet: String(taux.date_effet || '').slice(0, 10) || null,
    },
    raison: null,
    motif:
      `${heuresRetenues} h × ${th} ${devise} × (1 + ${majoration} %) = `
      + `${montant} ${devise}${taux.article_cite ? ` (${taux.article_cite})` : ''}.`,
    /*  ⚖️ ROUND 192 (R7) — DEPUIS QUAND PERSONNE N'A RELU CE TEXTE.
        ⚠️ `ton: 'inconnu'` quand `source_lu_le` est vide, et ce n'est pas un
           détail : une majoration dont on ignore la date de lecture n'est pas
           une majoration fraîche. `null` n'est pas « aujourd'hui ». */
    fraicheurPreuve: fraicheurDUneSource({
      dateLecture: taux.source_lu_le || null,
      dateReference,
    }),
  }
}

/**
 * Une ligne de bulletin, ou rien.
 *
 * ⚠️ QUAND RIEN N'EST VERSÉ, ON NE REND PAS DE LIGNE À ZÉRO FRANC.
 *    Un bulletin qui affiche « Heures complémentaires — 0 F » sur chaque
 *    temps partiel laisse croire qu'on a regardé et conclu zéro. Le fait
 *    qu'il n'y ait pas de taux se dit dans le constat, pas dans une ligne
 *    de paie muette.
 *
 * @returns {{code: string, label: string, amount: number, hours: number,
 *            rate: number, source: string, source_taux: object}|null}
 */
export function ligneBulletinHeuresComplementaires(valorisation) {
  if (!valorisation?.payable || !(valorisation.montant > 0)) return null
  return {
    code: 'heures_complementaires',
    label:
      `Heures complémentaires — ${valorisation.heures} h × ${valorisation.tauxHoraire} `
      + `${valorisation.devise} (× +${valorisation.taux} %)`,
    amount: valorisation.montant,
    hours: valorisation.heures,
    rate: valorisation.taux,
    source: 'encheck',
    source_taux: {
      //  ⚠️ Cette origine n'est NI « plancher_pays » NI « defaut_produit » :
      //     c'est une règle conventionnelle, saisie par l'entreprise. La
      //     nommer évite qu'un contrôleur croie à un taux légal.
      origine: 'convention_saisie',
      source: valorisation.source?.reference || null,
      article: valorisation.source?.article || null,
      preuve: valorisation.source?.preuve || null,
      date_effet: valorisation.source?.dateEffet || null,
    },
  }
}

export default { verifierTauxPayable, valoriserHeuresComplementaires, ligneBulletinHeuresComplementaires }
