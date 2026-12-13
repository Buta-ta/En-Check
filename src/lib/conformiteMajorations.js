// src/lib/conformiteMajorations.js
// ═══════════════════════════════════════════════════════════════════════════
//  ⚖️ LE PLANCHER LÉGAL D'ABORD, LE RÉGLAGE DE L'ENTREPRISE ENSUITE
//
//  Décision du fondateur :
//    · « il doit être obligatoire chez En-Check qu'une entreprise se réfère à
//      un pays car c'est de là que va découler toutes les règles légales » ;
//    · « l'entreprise ne pourra pas descendre en dessous ».
//
//  Ce module est le SEUL endroit où la hiérarchie des normes est appliquée :
//
//      règle du pays (plancher légal)  →  jamais franchi vers le bas
//                ↓ surcharge possible
//      réglage de l'entreprise         →  peut seulement faire mieux
//
//  POURQUOI CE MODULE EXISTE : `overtime_settings` accepte n'importe quel
//  taux (`rate_major: 0.01` passait la validation de l'écran), et ses défauts
//  sont 25 % / 50 % / 48 h — c'est-à-dire le Code du travail FRANÇAIS, pas
//  béninois. Vérifié en production le 24/10/2026 : EN-NOUS et Pharmacie
//  Blanche Gomes paient le second palier à 20 % là où le plancher est 35 %.
//  Rien dans le produit ne le signalait.
//
//  ⚠️ CE MODULE NE CALCULE AUCUN MONTANT. Il répond à deux questions :
//     ce réglage est-il conforme ? sinon, à quel taux tombe-t-on ?
//     Le calcul de paie reste dans `payrollService`.
// ═══════════════════════════════════════════════════════════════════════════

import {
  ETATS_UTILISABLES,
  MOTIFS_REFUS,
  regleApplicableAvecHierarchie,
} from './reglesPays'

/** Les quatre clés de `overtime_settings` et le taux du pays correspondant. */
const CLES = [
  { cle: 'rate_normal', regle: 'palier1', libelle: 'Heures supplémentaires (1re tranche)' },
  { cle: 'rate_major', regle: 'palier2', libelle: 'Heures supplémentaires majorées' },
  { cle: 'rate_sunday', regle: 'dimanche', libelle: 'Dimanche' },
  { cle: 'rate_holiday', regle: 'ferie', libelle: 'Jour férié' },
]

function nombre(v) {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/**
 * Le taux minimal exigé par le pays pour chaque clé de réglage.
 *
 * @returns {{ disponible: boolean, motif: string|null, planchers: object|null }}
 *   `disponible: false` signifie « le pays ne permet pas de trancher » —
 *   jamais « pas de plancher ». La différence est essentielle : sans elle,
 *   une absence de règle deviendrait une autorisation de payer 0 %.
 */
export function planchersDuPays({ pays, date = null, champ = 'temps_plein_non_agricole' } = {}) {
  const { regle, motif } = regleApplicableAvecHierarchie({ pays, date, champ })

  if (!regle || !regle.montant) {
    return { disponible: false, motif: motif || MOTIFS_REFUS.NON_VALIDEE, planchers: null }
  }

  const m = regle.montant
  const paliers = Array.isArray(m.paliers) ? m.paliers : []
  return {
    disponible: true,
    motif: null,
    etat: regle.etat,
    source: regle.source_article,
    planchers: {
      palier1: nombre(paliers[0]?.majoration_pct),
      palier2: nombre(paliers[1]?.majoration_pct ?? paliers[0]?.majoration_pct),
      // ⚠️ Si le pays ne fixe pas explicitement le dimanche, on ne prend PAS
      //    le taux du férié « au hasard » : on laisse `null`, et le contrôle
      //    dira « non établi ». Deviner ici reviendrait à créer une règle.
      dimanche: nombre(m.dimanche_pct),
      ferie: nombre(m.ferie_pct),
    },
  }
}

/**
 * Le réglage de l'entreprise est-il au moins au niveau du plancher légal ?
 *
 * @returns {{
 *   disponible: boolean, motif: string|null,
 *   conforme: boolean,
 *   manquements: Array<{cle, libelle, saisi, plancher}>,
 *   inconnus: string[],
 * }}
 */
export function verifierConformiteMajorations({
  pays,
  date = null,
  champ = 'temps_plein_non_agricole',
  reglages = {},
} = {}) {
  const base = planchersDuPays({ pays, date, champ })
  if (!base.disponible) {
    return {
      disponible: false,
      motif: base.motif,
      conforme: false,
      manquements: [],
      inconnus: [],
    }
  }

  const manquements = []
  const inconnus = []

  for (const { cle, regle, libelle } of CLES) {
    const plancher = base.planchers[regle]
    const saisi = nombre(reglages[cle])

    //  Un champ absent du formulaire n'est pas un manquement : la sauvegarde
    //  peut être partielle (on ne modifie qu'un taux). On ne juge que ce qui
    //  est réellement proposé.
    if (saisi === null) continue

    if (plancher === null) {
      inconnus.push(cle)
      continue
    }

    if (saisi < plancher) {
      manquements.push({ cle, libelle, saisi, plancher })
    }
  }

  return {
    disponible: true,
    motif: null,
    conforme: manquements.length === 0,
    manquements,
    inconnus,
    etat: base.etat,
    source: base.source,
  }
}

/**
 * Le réglage à appliquer RÉELLEMENT : jamais moins que le pays.
 *
 * ⚠️ Cette fonction ne « corrige » pas l'entreprise en silence. Elle dit quel
 *    taux s'applique quand même, pour que le calcul reste juste — et elle
 *    renvoie `releve: true` pour que l'écran puisse l'expliquer. Un taux
 *    silencieusement remplacé serait aussi trompeur qu'un taux faux.
 */
export function reglagesEffectifs({
  pays,
  date = null,
  champ = 'temps_plein_non_agricole',
  reglages = {},
} = {}) {
  const base = planchersDuPays({ pays, date, champ })
  const effectifs = { ...reglages }

  if (!base.disponible) {
    //  Pays non tranché : on ne touche à rien, mais on le dit. Le refus de
    //  calculer, lui, appartient à l'appelant.
    return { effectifs, disponible: false, motif: base.motif, releves: [] }
  }

  const releves = []
  for (const { cle, regle } of CLES) {
    const plancher = base.planchers[regle]
    if (plancher === null) continue
    const actuel = nombre(effectifs[cle])
    if (actuel === null) continue
    if (actuel < plancher) {
      releves.push({ cle, de: actuel, vers: plancher })
      effectifs[cle] = plancher
    }
  }

  return { effectifs, disponible: true, motif: null, releves }
}

/**
 * Les quatre taux EFFECTIVEMENT applicables à une entreprise — plancher compris.
 *
 * ⚠️ POURQUOI CETTE FONCTION EXISTE (13/12/2026). `reglagesEffectifs` existait
 *    déjà, mais PERSONNE NE L'APPELLE hors de ses tests : le barème appliqué
 *    était le réglage stocké, tel quel (`rate_normal ?? 25`,
 *    `rate_major ?? 50`). Un taux refusé à la saisie restait donc le taux payé
 *    dès lors qu'il était déjà en base — ce qui est le cas de deux entreprises
 *    réelles, dont EN-NOUS (20 % au second palier) et la Pharmacie Blanche
 *    Gomes (20 % / 20 %). « Le produit me dit que c'est interdit et l'applique
 *    quand même » n'était pas une impression : c'était le comportement.
 *
 * ⚠️ ELLE NE ÉCRIT RIEN. Corriger le taux de paie n'est pas réécrire le réglage
 *    du client : la ligne en base reste ce que l'entreprise a déclaré (elle a
 *    donc toujours à corriger son réglage), et c'est le CALCUL qui refuse de
 *    descendre sous la loi. Une donnée qu'on corrige en silence est une donnée
 *    qu'on ne peut plus expliquer.
 *
 * ⚠️ PAYS NON ÉTABLI : on ne relève RIEN, et `disponible: false` le dit. On
 *    ne peut pas affirmer que 20 % est illégal en République du Congo : la
 *    fiche n'est pas validée. Relever au hasard serait inventer une loi.
 *
 * @returns {{ effectifs: object, disponible: boolean, motif: string|null,
 *             releves: Array<{cle, de, vers}>, source: string|null }}
 */
export function reglagesEffectifsPourPays(pays, reglages = {}, { date = null, champ = 'temps_plein_non_agricole' } = {}) {
  const { effectifs, disponible, motif, releves } = reglagesEffectifs({ pays, date, champ, reglages })
  const base = planchersDuPays({ pays, date, champ })
  return { effectifs, disponible, motif, releves, source: base.disponible ? base.source : null }
}

/**
 * Le barème que le calcul doit appliquer, avec sa provenance.
 *
 * C'est LE point d'entrée pour un calcul (heures sup, paie, aperçu d'écran) :
 * il rend des taux déjà bornés par la loi, et l'article qui les borne.
 *
 * @returns {{
 *   source: 'pays'|'reglage'|'indisponible',
 *   taux: object,          // les quatre clés, bornées quand c'est possible
 *   article: string|null,
 *   releves: Array, motif: string|null,
 * }}
 */
export function baremeApplicable({ pays, date = null, champ = 'temps_plein_non_agricole', reglages = {} } = {}) {
  const { effectifs, disponible, motif, releves, source } = reglagesEffectifsPourPays(
    pays, reglages, { date, champ },
  )
  return {
    /*  `pays` = le plancher a pu être lu ; `indisponible` = il n'a pas pu
        l'être, et les taux sont ceux de l'entreprise SANS borne. La différence
        est visible exprès : elle dit si le calcul est adossé à une loi ou à
        une déclaration. */
    source: disponible ? 'pays' : 'indisponible',
    taux: effectifs,
    article: source || null,
    releves,
    motif,
  }
}

/**
 * Le message affiché quand un taux est refusé. Il dit le chiffre saisi, le
 * plancher, et d'où vient ce plancher — jamais « valeur invalide ».
 */
export function messageNonConformite(manquement) {
  return (
    `${manquement.libelle} : ${manquement.saisi} % est inférieur au plancher ` +
    `légal de ${manquement.plancher} %.`
  )
}
