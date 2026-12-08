/**
 * LA SAISIE AMO EN SÉRIE — ce qui se remplit une fois, et ce qui ne s'écrase pas
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CE FICHIER EXISTE
 * --------------------------
 * L'écran de saisie AMO livré le 24/10/2026 demande SEPT champs par salarié.
 * Pour six salariés, cela fait quarante-deux saisies — dont l'assureur et la
 * référence de police, qui sont les MÊMES pour tout le monde.
 *
 * Un formulaire à l'unité pour un travail en série n'est pas une maladresse
 * d'ergonomie : c'est ce qui fait qu'une échéance légale n'est pas tenue.
 * L'article 23 du décret 2025-672 tombe le 29 octobre 2026.
 *
 * ⚠️ LA RÈGLE QUI COMPTE LE PLUS : ON N'ÉCRASE PAS UNE PERSONNALISATION
 *
 *    Un salarié déjà couvert, avec SA prime négociée, ne doit pas recevoir
 *    la prime « par défaut » du lot parce qu'un bouton dit « appliquer à
 *    tous ». C'est la règle du dépôt depuis le round 102. Le lot EXCLUT donc
 *    par défaut les couvertures déjà chiffrées, et il faut le dire
 *    explicitement (`ecraser: true`) pour les reprendre — auquel cas la
 *    fonction liste ce qu'elle va remplacer AVANT de le faire.
 *
 * ⚠️ CE QUI N'EST PAS VALIDÉ ICI EST REFUSÉ EN BLOC, PAS RÉPARÉ
 *
 *    Une part employeur à 70 %, un ayant droit à 9, une prime négative :
 *    le lot est refusé avec la raison. Réparer en silence (borner à 80, à 4,
 *    à 0) produirait une donnée que personne n'a saisie — exactement ce que
 *    ce module existe pour éviter.
 */

import { ETATS_AMO, lireEtatAmo } from '../utils/couvertureAmoEmployeur'

/** Tarif de référence — ordre de grandeur de contrat collectif, pas un dû. */
export const TARIF_ADULTE = 16000
export const TARIF_ENFANT = 9000

/** Plancher légal de la part employeur (décret 2025-672, art. 10). */
export const PART_MIN = 80
export const PART_MAX = 100

/** Plafond d'ayants droit retenus (art. 10). */
export const AYANTS_MAX = 4

/** Les champs qui se partagent entre tous les salariés du lot. */
export const CHAMPS_COMMUNS = Object.freeze([
  'organisme',
  'police_reference',
  'date_effet',
])

/**
 * Le tarif de référence pour un salarié : l'adulte, plus ses ayants droit.
 * ⚠️ C'est un ORDRE DE GRANDEUR. L'écran doit le nommer ainsi.
 */
export function tarifReference(nbAyants = 0) {
  const n = Math.min(Math.max(Number(nbAyants) || 0, 0), AYANTS_MAX)
  return TARIF_ADULTE + n * TARIF_ENFANT
}

/**
 * Qui a besoin d'être renseigné, et pourquoi.
 *
 *   'sans_couverture'   → obligation non honorée (art. 25 : 200 000 F)
 *   'montant_inconnu'   → couverture présente, prix absent
 *   'complet'           → rien à faire, et le lot ne doit pas y toucher
 *
 * @returns {Array<{id:string, nom:string, matricule:string|null,
 *                  etat:string, peutRecevoir:boolean, ecraserait:boolean,
 *                  nb_ayants:number}>}
 */
export function etatDesSalaries(salaries = [], amoParSalarie = {}) {
  return (salaries || []).map(s => {
    const ligne = amoParSalarie?.[s.id] ?? null
    const etat = lireEtatAmo(ligne)
    const nom = [s.last_name, s.first_name].filter(Boolean).join(' ')
      || s.matricule || s.id

    return {
      id: s.id,
      nom,
      matricule: s.matricule || null,
      etat: etat.etat,
      // Une couverture déjà chiffrée ne reçoit le lot que si on l'y autorise.
      peutRecevoir: etat.etat !== ETATS_AMO.COUVERT,
      ecraserait: etat.etat === ETATS_AMO.COUVERT,
      nb_ayants: Number(ligne?.nb_ayants_droit) || 0,
    }
  })
}

/**
 * Les valeurs communes déduites des couvertures DÉJÀ SAISIES.
 *
 * Pourquoi déduire au lieu de stocker une configuration d'entreprise :
 * aucune table nouvelle, donc aucune migration, et aucune deuxième source de
 * vérité à tenir à jour. Si toutes les polices portent le même assureur, il
 * sera proposé la prochaine fois. S'il n'y a aucune couverture, l'écran
 * propose le tarif de référence et le laisse nommer l'assureur une fois.
 */
export function valeursCommunesDepuis(salaries = [], amoParSalarie = {}) {
  const compteur = (champ) => {
    const vus = new Map()
    for (const s of salaries) {
      const v = amoParSalarie?.[s.id]?.[champ]
      if (v === null || v === undefined || v === '') continue
      const cle = String(v)
      vus.set(cle, (vus.get(cle) || 0) + 1)
    }
    if (vus.size === 0) return null
    // La valeur la plus fréquente ; à égalité, la première rencontrée.
    return [...vus.entries()].sort((a, b) => b[1] - a[1])[0][0]
  }

  const pct = compteur('part_employeur_pct')

  return {
    organisme: compteur('organisme') || '',
    police_reference: compteur('police_reference') || '',
    date_effet: compteur('date_effet') || '',
    part_employeur_pct: pct !== null ? String(pct) : String(PART_MIN),
  }
}

/**
 * Vérifie les valeurs communes. Refuse, ne répare pas.
 * @returns {{ok:boolean, erreurs:string[]}}
 */
export function validerCommunes(communes = {}) {
  const erreurs = []

  const pct = Number(communes.part_employeur_pct)
  if (!Number.isFinite(pct)) {
    erreurs.push('La part employeur doit être un nombre.')
  } else if (pct < PART_MIN) {
    erreurs.push(
      `La part employeur ne peut pas être inférieure à ${PART_MIN} % `
      + '(décret 2025-672, art. 10). Saisie : ' + pct + ' %.',
    )
  } else if (pct > PART_MAX) {
    erreurs.push(`La part employeur ne peut pas dépasser ${PART_MAX} % (art. 10). Saisie : ${pct} %.`)
  }

  const date = communes.date_effet
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
    erreurs.push(`Date d'effet illisible : « ${date} ». Format attendu AAAA-MM-JJ.`)
  }

  return { ok: erreurs.length === 0, erreurs }
}

/**
 * Prépare le lot à écrire.
 *
 * @param {object} params
 * @param {object} params.communes   organisme, police_reference, date_effet, part_employeur_pct
 * @param {Array<{id:string, inclusion:boolean, prime_annuelle:string|number|null, nb_ayants_droit:number|string}>} params.lignes
 * @param {object} params.amoParSalarie  pour savoir ce qu'on écraserait
 * @param {boolean} params.ecraser  autorise la reprise des couvertures chiffrées
 * @returns {{ok:boolean, erreurs:string[], ecritures:Array<object>,
 *            remplacements:Array<object>, ignorees:Array<object>}}
 */
export function preparerLot({ communes = {}, lignes = [], amoParSalarie = {}, ecraser = false } = {}) {
  const verif = validerCommunes(communes)
  const erreurs = [...verif.erreurs]
  const ecritures = []
  const remplacements = []
  const ignorees = []

  // ⚠️ ON S'ARRÊTE ICI SI LES VALEURS COMMUNES SONT ILLÉGALES.
  //
  //    Mesuré : sans ce retour, une part employeur à 50 % produisait quand
  //    même des écritures à 50 % — la validation servait à décorer. Les
  //    valeurs communes s'appliquent à TOUTES les lignes : si elles sont
  //    fausses, aucune ligne ne peut être bonne.
  if (!verif.ok) {
    return { ok: false, erreurs, ecritures: [], remplacements: [], ignorees: [] }
  }

  const pct = Number(communes.part_employeur_pct)

  for (const ligne of lignes || []) {
    if (!ligne.inclusion) {
      ignorees.push({ id: ligne.id, raison: 'non sélectionné' })
      continue
    }

    const ancienne = amoParSalarie?.[ligne.id] ?? null
    const etatAncien = lireEtatAmo(ancienne)
    const dejaChiffree = etatAncien.etat === ETATS_AMO.COUVERT

    // ⚠️ La personnalisation ne s'écrase pas par défaut (règle du round 102).
    if (dejaChiffree && !ecraser) {
      ignorees.push({
        id: ligne.id,
        raison: 'couverture déjà chiffrée : protégée (cochez « remplacer » pour la reprendre)',
      })
      continue
    }

    const ayants = Number(ligne.nb_ayants_droit)
    if (!Number.isInteger(ayants) || ayants < 0 || ayants > AYANTS_MAX) {
      erreurs.push(
        `Ayants droit invalides pour ${ligne.id} : ${ligne.nb_ayants_droit}. `
        + `Attendu un entier de 0 à ${AYANTS_MAX} (art. 10).`,
      )
      continue
    }

    const primeBrute = ligne.prime_annuelle
    const primeVide = primeBrute === null || primeBrute === undefined || primeBrute === ''
    const prime = primeVide ? null : Number(primeBrute)

    if (prime !== null && (!Number.isFinite(prime) || prime < 0)) {
      erreurs.push(`Prime invalide pour ${ligne.id} : ${primeBrute}. Attendu un montant positif ou vide.`)
      continue
    }

    const ecriture = {
      employee_id: ligne.id,
      organisme: communes.organisme || null,
      police_reference: communes.police_reference || null,
      date_effet: communes.date_effet || null,
      part_employeur_pct: pct,
      nb_ayants_droit: ayants,
      prime_annuelle: prime,
    }
    ecritures.push(ecriture)

    if (dejaChiffree) {
      remplacements.push({
        id: ligne.id,
        avant: { prime_annuelle: etatAncien.prime_annuelle, part_employeur_pct: etatAncien.part_employeur_pct },
        apres: { prime_annuelle: prime, part_employeur_pct: pct },
      })
    }
  }

  if (ecritures.length === 0 && erreurs.length === 0) {
    erreurs.push('Aucun salarié sélectionné : il n\'y a rien à enregistrer.')
  }

  return {
    ok: erreurs.length === 0,
    erreurs,
    ecritures,
    remplacements,
    ignorees,
  }
}
