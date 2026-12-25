/**
 * LA DÉCLARATION AMO À LA CNSS — ce que le document doit contenir
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CE FICHIER EXISTE
 * --------------------------
 * L'article 23 du décret 2025-672 impose de transmettre les POLICES à la CNSS
 * dans les douze mois suivant la publication — soit le 29 octobre 2026. Le
 * produit savait calculer et afficher une couverture ; il ne produisait aucun
 * document transmissible. Une couverture saisie que personne ne déclare laisse
 * l'employeur exposé à 200 000 F par salarié (art. 25).
 *
 * ⚠️ CE QUE CE MODULE NE FAIT PAS
 *
 *   1. Il N'INVENTE AUCUN FORMULAIRE. Le décret impose la transmission des
 *      polices ; il ne fixe pas la forme du bordereau. Ce module produit un
 *      état daté et signable, pas une « déclaration officielle » : prétendre
 *      déposer à la CNSS serait faux, et pire qu'une absence.
 *   2. Il NE MET PAS LES PRIMES INCONNUES À ZÉRO. Un salarié couvert dont la
 *      prime n'est pas saisie est listé à part, avec son montant « non
 *      renseigné ». Une déclaration qui totalise zéro pour un salarié couvert
 *      serait une fausse déclaration.
 *   3. Il NE COMPTE PAS UN SALARIÉ COMME DÉCLARABLE SANS POLICE. La référence
 *      de police est ce qui relie le salarié à son contrat : sans elle, la
 *      ligne est signalée comme incomplète.
 *
 * ⚠️ DEUX CATÉGORIES NE SE MÉLANGENT JAMAIS
 *
 *   « Sans couverture » (aucune ligne `employee_amo`) → MANQUEMENT, art. 25.
 *   « Prime non renseignée » (ligne présente, prix vide) → SAISIE INCOMPLÈTE.
 *
 *   Le premier est une infraction qui coûte 200 000 F. Le second ne coûte rien
 *   tant qu'il est corrigé. Les confondre dans un même total ferait soit
 *   paniquer sans raison, soit — bien pire — déclarer une affiliation qui
 *   n'existe pas.
 */

import { ETATS_AMO, lireEtatAmo } from '../utils/couvertureAmoEmployeur'

/** L'amende de l'article 25, par salarié non affilié. */
export const AMENDE_ART25 = 200000

/** Le montant maximal d'ayants droit pris en compte (art. 10 : 4 enfants max). */
export const AYANTS_MAX = 4

/**
 * Construit l'état de déclaration d'une entreprise pour une période.
 *
 * @param {Array<{id:string, first_name?:string, last_name?:string, matricule?:string}>} salaries
 * @param {Object<string, object|null>} amoParSalarie  `employee_amo` par id.
 * @param {{entreprise?:string, debut?:string, fin?:string}} periode
 * @returns {object} l'état, prêt à afficher ou à imprimer
 */
export function construireDeclaration(salaries = [], amoParSalarie = {}, periode = {}) {
  const declarables = []
  const sansCouverture = []
  const primeNonRenseignee = []
  const policeManquante = []

  let totalPrime = 0
  let totalPartEmployeur = 0
  let totalPartSalariale = 0
  let totalAnnuelEmployeur = 0
  let totalAnnuelSalarie = 0
  let totalAyants = 0

  for (const salarie of salaries) {
    const ligne = amoParSalarie?.[salarie.id] ?? null
    const etat = lireEtatAmo(ligne)
    const nom = [salarie.last_name, salarie.first_name].filter(Boolean).join(' ')
      || salarie.matricule
      || salarie.id

    if (etat.etat === ETATS_AMO.AUCUNE) {
      sansCouverture.push({ id: salarie.id, nom, matricule: salarie.matricule || null })
      continue
    }

    if (etat.etat === ETATS_AMO.MONTANT_INCONNU) {
      // ⚠️ La couverture EXISTE. On la déclare, mais on refuse de la chiffrer.
      primeNonRenseignee.push({
        id: salarie.id,
        nom,
        matricule: salarie.matricule || null,
        organisme: etat.organisme,
        police_reference: ligne?.police_reference || null,
        date_effet: etat.date_effet,
      })
      continue
    }

    // Couvert et chiffré.
    const ayants = Math.min(Number(ligne?.nb_ayants_droit) || 0, AYANTS_MAX)
    totalAyants += ayants
    totalPrime += etat.prime_annuelle
    totalPartEmployeur += etat.part_employeur
    totalPartSalariale += etat.part_salariale
    const partAnnuelle = Math.round(etat.prime_annuelle * etat.part_employeur_pct / 100)
    totalAnnuelEmployeur += partAnnuelle
    totalAnnuelSalarie += etat.prime_annuelle - partAnnuelle

    const ligneDeclaree = {
      id: salarie.id,
      nom,
      matricule: salarie.matricule || null,
      organisme: etat.organisme,
      police_reference: ligne?.police_reference || null,
      date_effet: etat.date_effet,
      prime_annuelle: etat.prime_annuelle,
      part_employeur_pct: etat.part_employeur_pct,
      part_employeur_mensuelle: etat.part_employeur,
      part_salariale_mensuelle: etat.part_salariale,
      nb_ayants_droit: ayants,
    }
    declarables.push(ligneDeclaree)

    // La police est la pièce qui relie le salarié à son contrat (art. 23).
    // Sans elle, la ligne part quand même — mais signalée.
    if (!ligneDeclaree.police_reference) {
      policeManquante.push({ id: salarie.id, nom })
    }
  }

  const effectif = salaries.length
  const nonAffilies = sansCouverture.length

  return {
    periode: { debut: periode.debut || null, fin: periode.fin || null },
    entreprise: periode.entreprise || null,
    lignes: declarables,
    primeNonRenseignee,
    sansCouverture,
    policeManquante,
    totaux: {
      effectif,
      declarables: declarables.length,
      nonAffilies,
      primesNonRenseignees: primeNonRenseignee.length,
      ayantsDroit: totalAyants,
      // Arrondis au franc : une déclaration ne porte pas de centimes.
      prime_annuelle: Math.round(totalPrime),
      part_employeur_mensuelle: Math.round(totalPartEmployeur),
      part_salariale_mensuelle: Math.round(totalPartSalariale),
      part_employeur_annuelle: Math.round(totalAnnuelEmployeur),
      part_salariale_annuelle: Math.round(totalAnnuelSalarie),
      exposition_amendes: nonAffilies * AMENDE_ART25,
    },
    /**
     * ⚠️ `complet` n'est PAS synonyme de « conforme ». Il dit seulement :
     *    toutes les couvertures saisies sont chiffrées. Un salarié sans
     *    couverture n'empêche pas d'établir l'état — il l'accompagne d'un
     *    manquement chiffré, qui doit rester visible sur le document.
     */
    complet: primeNonRenseignee.length === 0,
    exportable: declarables.length > 0,
  }
}

/**
 * Les avertissements du document, en clair, dans l'ordre du danger.
 * L'écran les affiche tels quels : aucune reformulation locale.
 */
export function avertissementsDeclaration(etat) {
  const liste = []

  if (etat.totaux.nonAffilies > 0) {
    liste.push({
      gravite: 'manquement',
      texte:
        `${etat.totaux.nonAffilies} salarié(s) sans couverture AMO enregistrée : vérifiez leur situation avant toute conclusion.`,
    })
  }

  if (etat.totaux.primesNonRenseignees > 0) {
    liste.push({
      gravite: 'incomplet',
      texte:
        `${etat.totaux.primesNonRenseignees} couverture(s) sans prime saisie : `
        + 'elles ne sont PAS chiffrées ci-dessous. Déclarer zéro serait une '
        + 'fausse déclaration — le montant est inconnu, pas nul.',
    })
  }

  if (etat.policeManquante.length > 0) {
    liste.push({
      gravite: 'incomplet',
      texte:
        `${etat.policeManquante.length} ligne(s) sans référence de police : `
        + "l'article 23 porte sur la transmission des POLICES. "
        + 'Complétez la référence avant de transmettre.',
    })
  }

  if (etat.totaux.declarables === 0 && etat.totaux.effectif > 0) {
    liste.push({
      gravite: 'aucun',
      texte: 'Aucune couverture chiffrée : il n\'y a rien à transmettre pour cette période.',
    })
  }

  return liste
}
