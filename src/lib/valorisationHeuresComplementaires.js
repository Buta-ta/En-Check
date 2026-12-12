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
import { tauxApplicable } from './tauxHeuresComplementaires'
import { repartirParJour } from './repartitionComplementaires'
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

export default {
  verifierTauxPayable,
  valoriserHeuresComplementaires,
  ligneBulletinHeuresComplementaires,
  valoriserSemaineParSemaine,
  lignesBulletinHeuresComplementaires,
}

/**
 * Le montant, semaine par semaine, quand PLUSIEURS taux se sont succédé.
 *
 * ⚠️ CE QUE CE N'EST PAS. Ce n'est pas « on applique le taux du milieu ». Un
 *    taux qui entre en vigueur le 20 ne régit pas les heures du 3. Découper,
 *    c'est respecter la date d'effet qu'un humain a saisie ; ne pas découper,
 *    c'est payer des heures selon une règle qui n'existait pas encore.
 *
 * ⚠️ LA SEMAINE EST L'UNITÉ, ET C'EST VOULU. Les heures complémentaires se
 *    décomptent à la semaine (arrêté 469, art. 5 ; loi 98-004, art. 147 pour
 *    les heures sup). Une semaine vit sous UN taux : celui applicable à son
 *    lundi. La découper au jour produirait sept montants dont personne ne
 *    pourrait dire lequel fait foi — et un salarié payé à la semaine n'y
 *    verrait aucune différence.
 *
 * ⚠️ UNE SEMAINE DONT AUCUN TAUX NE COUVRE LE LUNDI N'EST PAS VERSÉE.
 *    Elle est rendue dans `semainesNonVersees` avec sa raison. C'est le cas
 *    d'une semaine antérieure au premier taux saisi : elle est comptée, elle
 *    n'est pas payée, et l'écran doit pouvoir le montrer.
 *
 * @param {object} options
 * @param {Array<{lundi: string, complementaires: number}>} options.semaines
 * @param {number|null} options.tauxHoraire
 * @param {Array<object>} options.historique  toutes les versions du taux
 * @param {string} [options.devise]
 * @param {string|null} [options.dateReference]  pour l'âge de la preuve
 * @returns {object}
 */
export function valoriserSemaineParSemaine({
  semaines = [],
  tauxHoraire = null,
  historique = [],
  devise = 'XOF',
  dateReference = null,
} = {}) {
  /*  ⚖️ ROUND 194 — LE GRAIN PASSE DE LA SEMAINE AU JOUR.
      ⚠️ CE QUI ÉTAIT FAIT AVANT, ET QUI ÉTAIT APPROXIMATIF. Une semaine vivait
         entièrement sous le taux de son LUNDI. Un avenant qui prenait effet le
         mercredi ne régissait donc qu'à partir du lundi suivant : les heures
         du mercredi au vendredi étaient payées à l'ancien taux, alors que le
         texte nouveau était déjà en vigueur.
      ⚠️ UNE SEMAINE SANS DÉTAIL RESTE POSSIBLE. Un appelant qui n'a que le
         total (`complementaires`) garde le comportement du round 193 : le
         taux de son lundi. On ne casse pas un appelant qui n'a pas migré, et
         on le fait sans que le calcul cesse d'être juste — simplement, il est
         moins précis.
      ⚠️ QUAND LE DÉTAIL EXISTE, on attribue d'abord, PAR JOUR, la part de
         chaque journée qui tombe entre le contrat et le mur légal (voir
         `repartirParJour`). Le taux est ensuite cherché à la date du JOUR. */
  const liste = (Array.isArray(semaines) ? semaines : [])
    .filter((s) => s && s.lundi && Number(s.complementaires) > 0)

  /*  ⚠️ UNE SEULE FORME D'OBJET, ET C'EST LA BASE QUI L'IMPOSE.
         `tauxApplicable` lit `valeur` et `dateEffet` ; la table rend `taux` et
         `date_effet`. Deux vocabulaires pour la même chose, et le piège est
         silencieux : `dateEffet` absent ne lève rien, il fait tomber la ligne
         au filtre de date et rend « aucun taux » — un résultat crédible et
         faux. On normalise donc ICI, au seul endroit où les lignes entrent,
         et le reste du module ne connaît que la forme de la base.
      ⚠️ Pourquoi ne pas avoir corrigé `tauxApplicable` : il est prouvé, il a
         ses tests, et le changer d'un coup casserait les appelants. Le défaut
         était de l'appeler avec une autre forme, pas dans sa forme. */
  const historiqueNormalise = (Array.isArray(historique) ? historique : []).map((l) => ({
    ...l,
    valeur: l.valeur !== undefined && l.valeur !== null ? l.valeur : l.taux,
    dateEffet: l.dateEffet || (l.date_effet ? String(l.date_effet).slice(0, 10) : null),
  }))

  const parTaux = new Map()
  const semainesNonVersees = []
  let totalHeures = 0
  let totalMontant = 0
  let nonVersees = 0

  const th = Number(tauxHoraire)
  const tauxHoraireUtilisable = Number.isFinite(th) && th > 0

  for (const s of liste) {
    /*  ⚠️ LE DÉTAIL PAR JOUR, S'IL EXISTE. `jours` porte les heures travaillées
        de chaque journée de la semaine ; on en tire la part complémentaire de
        chacune, dans l'ordre du temps. */
    const unites = Array.isArray(s.jours) && s.jours.length > 0
      ? repartirParJour({
        jours: s.jours,
        heuresContractuelles: s.heuresContractuelles ?? null,
        dureeLegale: s.dureeLegale ?? 40,
      }).parJour
        .filter((j) => j.complementaires > 0)
        .map((j) => ({ date: j.dateStr, heures: j.complementaires }))
      : null

    //  ⚠️ Sans détail : la semaine entière, datée par son lundi.
    const aTraiter = unites ?? [{ date: s.lundi, heures: Math.max(0, Number(s.complementaires) || 0) }]

    for (const u of aTraiter) {
    const heures = Math.max(0, Number(u.heures) || 0)
    if (heures <= 0) continue
    totalHeures += heures

    //  ⚠️ Le taux applicable à LA DATE DE L'UNITÉ : le jour quand on l'a,
    //     le lundi de la semaine sinon.
    const dateUnite = u.date
    const retenu = tauxApplicable({ historique: historiqueNormalise, date: dateUnite })

    if (!retenu.ligne) {
      nonVersees += heures
      semainesNonVersees.push({
        //  ⚠️ La date de l'UNITÉ : avec le grain fin, une semaine peut avoir
        //     des journées couvertes et d'autres non. Annoncer « le lundi »
        //     ferait chercher le problème au mauvais endroit.
        lundi: s.lundi,
        date: dateUnite,
        heures: arrondi(heures),
        raison: RAISONS_HC.AUCUN_TAUX,
        motif: retenu.motif,
      })
      continue
    }

    //  ⚠️ La recevabilité est rejouée POUR CE TAUX-LÀ : entre deux versions,
    //     l'une peut être fondée et l'autre non (une relecture qui a échoué,
    //     par exemple). Un verdict unique pour tout le mois mentirait sur l'une
    //     des deux.
    const recevabilite = verifierTauxPayable(retenu.ligne)
    if (!recevabilite.ok) {
      nonVersees += heures
      semainesNonVersees.push({
        lundi: s.lundi,
        date: dateUnite,
        heures: arrondi(heures),
        raison: recevabilite.raison,
        motif: recevabilite.motif,
      })
      continue
    }

    if (!tauxHoraireUtilisable) {
      nonVersees += heures
      semainesNonVersees.push({
        lundi: s.lundi,
        date: dateUnite,
        heures: arrondi(heures),
        raison: RAISONS_HC.TAUX_HORAIRE_INCONNU,
        motif: 'Le taux horaire du salarié est inconnu : le montant n’est pas inventé.',
      })
      continue
    }

    const cle = `${retenu.ligne.id || retenu.ligne.date_effet || 'sans-id'}|${Number(retenu.ligne.taux)}`
    if (!parTaux.has(cle)) {
      parTaux.set(cle, {
        ligne: retenu.ligne,
        taux: Number(retenu.ligne.taux),
        heures: 0,
        semaines: [],
      })
    }
    const groupe = parTaux.get(cle)
    groupe.heures += heures
    groupe.semaines.push(dateUnite)
    }
  }

  //  Ordre chronologique : un bulletin se lit du plus ancien au plus récent.
  const tranches = [...parTaux.values()]
    .map((g) => {
      const montant = arrondiFranc(g.heures * th * (1 + g.taux / 100))
      totalMontant += montant
      return {
        taux: g.taux,
        heures: arrondi(g.heures),
        montant,
        semaines: g.semaines.sort(),
        ligne: g.ligne,
        source: {
          reference: g.ligne.source_reference || null,
          article: g.ligne.article_cite || null,
          nature: g.ligne.nature,
          preuve: g.ligne.source_preuve,
          dateEffet: String(g.ligne.date_effet || '').slice(0, 10) || null,
        },
        fraicheurPreuve: fraicheurDUneSource({
          dateLecture: g.ligne.source_lu_le || null,
          dateReference,
        }),
      }
    })
    .sort((a, b) => String(a.source.dateEffet).localeCompare(String(b.source.dateEffet)))

  const montantComplet = tranches.length > 0
  const plusieursTaux = tranches.length > 1

  return {
    payable: montantComplet,
    montant: totalMontant,
    heures: arrondi(totalHeures),
    heuresNonVersees: arrondi(nonVersees),
    devise,
    tranches,
    semainesNonVersees,
    /*  ⚠️ `partiel` VEUT DIRE « CETTE PÉRIODE NE TIENT PAS SOUS UN SEUL TAUX ».
           C'est ce que le round 191 signalait sans le corriger. Maintenant que
           le découpage existe, la marque reste utile : elle dit à l'écran
           qu'il y a plusieurs lignes à lire, pas qu'il manque quelque chose. */
    partiel: plusieursTaux,
    raison: montantComplet ? null : (semainesNonVersees[0]?.raison ?? RAISONS_HC.AUCUN_TAUX),
    motif: montantComplet
      ? (nonVersees > 0 ? `${arrondi(nonVersees)} h ne sont pas versées : aucun taux ne les couvre.` : null)
      : (semainesNonVersees[0]?.motif ?? null),
  }
}

/**
 * Les lignes de bulletin d'une valorisation par semaine.
 *
 * ⚠️ UNE LIGNE PAR TAUX, PAS UNE LIGNE PAR SEMAINE. Un bulletin de mars qui
 *    afficherait quatre fois « heures complémentaires » serait illisible ; le
 *    détail des semaines reste dans `tranches`, pour l'écran et pour le
 *    contrôle, pas pour le total.
 *
 * @returns {Array<object>}
 */
export function lignesBulletinHeuresComplementaires(valorisation) {
  if (!valorisation?.payable || !(valorisation.montant > 0)) return []
  return (valorisation.tranches || [])
    .filter((t) => t.montant > 0)
    .map((t) => ({
      code: 'heures_complementaires',
      label:
        `Heures complémentaires — ${t.heures} h × ${t.heures > 0 ? Math.round(t.montant / t.heures) : 0} `
        + `${valorisation.devise} (× +${t.taux} %${t.source.article ? `, ${t.source.article}` : ''})`,
      amount: t.montant,
      hours: t.heures,
      rate: t.taux,
      source: 'encheck',
      source_taux: {
        origine: 'convention_saisie',
        source: t.source.reference || null,
        article: t.source.article || null,
        preuve: t.source.preuve || null,
        date_effet: t.source.dateEffet || null,
      },
    }))
}
