// src/lib/contratTravail.js
import { reglesPays, reglePays } from './conformiteTempsTravail'

// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ LE CONTRAT DE TRAVAIL D'UN EMPLOYÉ — ce que la fiche pays permet de dire
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ LE DÉFAUT QUE CE MODULE FERME.
//
//    `contract_type`, `hire_date`, `contract_end_date` sont en base depuis
//    toujours. Rien ne les confrontait à un texte. Une entreprise pouvait
//    enregistrer un « CDD » sans terme, un essai de six mois sur un agent
//    d'exécution, ou un temps partiel à 39 h — et le produit se taisait.
//
// ⚠️ CE QUE CE MODULE NE FAIT PAS.
//
//    Il ne calcule aucun salaire, ne paie aucune heure complémentaire, ne
//    convertit aucun CDD en CDI. Il répond à trois questions :
//      · ce contrat est-il complet, au sens de ce que la loi exige par écrit ?
//      · l'essai annoncé est-il dans la durée permise ?
//      · la durée contractuelle fait-elle de ce salarié un temps partiel ?
//
// ⚠️ ET LA TROISIÈME QUESTION COMMANDE LE SEUIL DES HEURES SUP.
//
//    Le seuil de 40 h (art. 142) ne s'applique pas de la même façon à un temps
//    partiel : ses heures au-delà du contrat et en deçà de 40 h ne sont pas des
//    heures supplémentaires. Le produit ne sait pas encore les payer — il doit
//    au moins les COMPTER et le DIRE, au lieu d'appliquer 40 h à tout le monde.
// ═══════════════════════════════════════════════════════════════════════════

export const DOMAINE_CONTRAT = 'contrat_travail'

/** Les types de contrat que le produit propose — et ce que la loi en dit. */
export const TYPES_CONTRAT = Object.freeze({
  CDI: { ecritObligatoire: false, termeRequis: false, libelle: 'Contrat à durée indéterminée' },
  CDD: { ecritObligatoire: true, termeRequis: true, libelle: 'Contrat à durée déterminée' },
  Stage: {
    ecritObligatoire: true,
    termeRequis: true,
    libelle: 'Stage',
    //  ⚠️ Le stage n'est PAS un contrat de travail au sens de la loi 2017-05 :
    //     c'est une convention de stage. La fiche pays ne le couvre pas, et ce
    //     module ne prétend pas le contraindre aux règles du CDD.
    horsContratDeTravail: true,
  },
  Interim: {
    ecritObligatoire: true,
    termeRequis: true,
    libelle: 'Intérim',
    //  ⚠️ L'intérim est un DOUBLE contrat (loi 2017-05, art. 18) : le contrat de
    //     mission et le contrat de placement. L'entreprise utilisatrice n'est
    //     pas l'employeur — l'intérimaire « ne relève pas de son effectif »
    //     (art. 20). Le produit doit le savoir avant de compter un effectif.
    doubleContrat: true,
    horsEffectifUtilisatrice: true,
  },
  Apprentissage: {
    ecritObligatoire: true,
    termeRequis: true,
    libelle: 'Apprentissage',
    //  ⚠️ Régime non lu (voir `non_fixe_par_la_loi` de la fiche). On impose
    //     l'écrit parce que le code le fait, on ne dit rien d'autre.
    regimeNonLu: true,
  },
  Freelance: {
    ecritObligatoire: false,
    termeRequis: false,
    libelle: 'Freelance',
    //  🔴 « Freelance » N'EST PAS UN TYPE DE CONTRAT DE TRAVAIL. Un freelance
    //     est un prestataire : il n'y a pas de lien de subordination, donc pas
    //     de contrat de travail au sens de l'article 6 de la loi 2017-05.
    //     Le laisser dans la liste des types SANS le dire ferait compter un
    //     prestataire comme un salarié — dans l'effectif, dans les congés, dans
    //     la déclaration CNSS.
    horsContratDeTravail: true,
  },
})

const joursEntre = (de, a) => {
  if (!de || !a) return null
  const d1 = new Date(`${String(de).slice(0, 10)}T00:00:00Z`)
  const d2 = new Date(`${String(a).slice(0, 10)}T00:00:00Z`)
  if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime())) return null
  return Math.round((d2 - d1) / 86400000)
}

/**
 * Le type de contrat est-il un contrat de travail ?
 *
 * @param {string} type  `CDI`, `CDD`, `Stage`, `Interim`, `Apprentissage`, `Freelance`
 * @returns {{connu: boolean, contractuel: boolean, fiche: object|null, motif: string|null}}
 */
export function qualifierTypeDeContrat(type) {
  const cle = String(type || '').trim()
  if (!cle) {
    //  ⚠️ Un type vide n'est PAS une erreur : le contrat verbal est valable et
    //     vaut CDI (CCT art. 7). Ce qu'on ne peut pas faire, c'est compter un
    //     salarié sans savoir dans quel régime il entre.
    return {
      connu: false,
      contractuel: true,
      fiche: null,
      motif:
        'Type de contrat non précisé : un contrat verbal est valable et vaut '
        + 'CDI (CCT 2005, art. 7). Renseignez-le pour que le produit sache quel '
        + 'régime appliquer.',
    }
  }
  const fiche = TYPES_CONTRAT[cle] || null
  if (!fiche) {
    return {
      connu: false,
      contractuel: true,
      fiche: null,
      motif: `Type « ${cle} » inconnu du produit : aucune règle ne lui est appliquée.`,
    }
  }
  return {
    connu: true,
    contractuel: !fiche.horsContratDeTravail,
    fiche,
    motif: fiche.horsContratDeTravail
      ? `« ${cle} » n’est pas un contrat de travail au sens de la loi 2017-05 `
        + '(art. 6 : lien de subordination). Le compter comme un salarié '
        + 'fausserait l’effectif, les congés et la déclaration sociale.'
      : null,
  }
}

/**
 * Le temps partiel, au sens de l'article 14 de la loi 2017-05.
 *
 * ⚠️ « Inférieure d'un cinquième AU MOINS à la durée légale » : sur une base de
 *    40 h, cela veut dire **32 h ou moins** (40 × 4/5). Un contrat de 35 h
 *    n'est donc PAS un temps partiel au sens de la loi — et le seuil de 40 h
 *    continue de s'y appliquer. C'est contre-intuitif, et c'est écrit dans le
 *    texte.
 *
 * @param {object} options
 * @param {number} options.heuresSemaine  durée contractuelle hebdomadaire
 * @param {number} [options.dureeLegale]  défaut : la fiche du pays, sinon 40
 * @returns {object}
 */
/**
 * La durée MENSUELLE du contrat, convertie en heures par semaine.
 *
 * ⚠️ POURQUOI CETTE FONCTION EXISTE, ET POURQUOI ELLE EST ICI.
 *    La colonne en base s'appelle `contract_hours_per_month` : elle est
 *    MENSUELLE. Tout le droit du travail, lui, raisonne à la SEMAINE (40 h,
 *    art. 142 ; le cinquième, art. 14). La conversion est donc le point où
 *    une erreur d'unité devient une erreur de droit.
 *
 *    Elle était recopiée à quatre endroits : deux fois dans ce module, une
 *    fois dans `hoursCalculator`, une fois dans l'écran des heures
 *    supplémentaires. Quatre copies d'un même 52/12 finissent par diverger —
 *    et celle qui diverge est toujours celle qu'on ne relit pas.
 *
 * @returns {number|null} heures par semaine, ou `null` si la valeur n'est pas
 *          un nombre strictement positif. `null` ≠ 0 : 0 h voudrait dire « ne
 *          travaille pas », et c'est une autre affirmation.
 */
export function heuresHebdomadairesDepuisMensuel(heuresParMois) {
  const mois = Number(heuresParMois)
  if (!Number.isFinite(mois) || mois <= 0) return null
  return Math.round((mois / (52 / 12)) * 100) / 100
}

export function qualifierTempsPartiel({ heuresSemaine, dureeLegale = 40 } = {}) {
  const heures = Number(heuresSemaine)
  const legale = Number(dureeLegale)
  if (!Number.isFinite(heures) || heures <= 0) {
    return {
      tempsPartiel: null,
      motif: 'Durée contractuelle non renseignée : le produit ne peut pas dire '
        + 's’il s’agit d’un temps partiel.',
    }
  }
  if (!Number.isFinite(legale) || legale <= 0) {
    return { tempsPartiel: null, motif: 'Durée légale inconnue pour ce pays.' }
  }

  const seuil = legale * (4 / 5)
  return {
    tempsPartiel: heures <= seuil,
    heures,
    dureeLegale: legale,
    seuilTempsPartiel: Math.round(seuil * 100) / 100,
    article: 'loi 2017-05, art. 14',
    motif: heures <= seuil
      ? `${heures} h/semaine, soit au moins un cinquième de moins que ${legale} h : `
        + `c’est un temps partiel (art. 14).`
      : `${heures} h/semaine : au-dessus de ${Math.round(seuil * 100) / 100} h, `
        + 'ce n’est pas un temps partiel au sens de l’article 14 — le seuil '
        + `légal de ${legale} h s’y applique normalement.`,
  }
}

/**
 * La durée d'essai annoncée tient-elle dans ce que la CCT permet ?
 *
 * @param {object} options
 * @param {string} options.type           type de contrat
 * @param {string} options.categorie      `occasionnel` | `execution` | `maitrise`
 * @param {number} options.dureeJours     durée annoncée, en jours
 * @param {boolean} [options.renouvele]   l'essai a-t-il été renouvelé ?
 * @returns {object}
 */
/**
 * La classification de la fiche salarié, traduite dans le vocabulaire de la CCT.
 *
 * ⚠️ POURQUOI CETTE TABLE EXISTE — C'EST UN VRAI TROU, PAS UNE ÉLÉGANCE.
 *    La fiche enregistre `employees.classification` avec cinq valeurs choisies
 *    dans une liste : `cadre`, `agent_maitrise`, `employe`, `ouvrier`,
 *    `stagiaire`. `controlerEssai` raisonne, lui, dans les trois catégories de
 *    la CCT 2005 (art. 9) : `occasionnel` (15 j), `execution` (30 j),
 *    `maitrise` (90 j). Aucun code ne faisait le pont.
 *
 *    Conséquence mesurée : tout contrôle d'essai lancé depuis la fiche tombait
 *    sur « catégorie non renseignée », `conforme: null` — donc aucune
 *    vérification, pour TOUS les salariés, quel que soit le contrat. Un
 *    contrôle qui ne s'exécute jamais n'est pas un contrôle.
 *
 * ⚠️ ET LE PONT EST UNE DÉCISION DE DROIT, PAS UN `switch` COMMODE.
 *    Le Code (art. 21) distingue trois durées d'essai : 15 jours pour les
 *    occasionnels, 1 mois pour les employés et ouvriers, 3 mois pour les
 *    cadres et agents de maîtrise. La table suit ce texte, pas l'ordre
 *    alphabétique des libellés de l'écran.
 *
 * ⚠️ `stagiaire` N'A PAS DE RÉPONSE ICI, ET C'EST VOLONTAIRE : un stagiaire
 *    n'a pas de période d'essai au sens de la CCT. Rendre une catégorie
 *    inventée ferait vérifier son « essai » contre une règle qui ne le
 *    concerne pas. On rend `null`, et le contrôle dira qu'il ne sait pas.
 *
 * @returns {'occasionnel'|'execution'|'maitrise'|null}
 */
export function categorieEssaiDepuisClassification(classification) {
  const cle = String(classification ?? '').trim().toLowerCase()
  const table = {
    //  Art. 21 : 1 mois pour les employés et ouvriers.
    employe: 'execution',
    ouvrier: 'execution',
    //  Art. 21 : 3 mois pour les cadres et agents de maîtrise.
    cadre: 'maitrise',
    agent_maitrise: 'maitrise',
    //  Les libellés de la CCT restent acceptés tels quels : une fiche remplie
    //  par un import ou une API peut déjà les porter.
    occasionnel: 'occasionnel',
    execution: 'execution',
    maitrise: 'maitrise',
  }
  return table[cle] ?? null
}

export function controlerEssai({ type, categorie, dureeJours, renouvele = false } = {}) {
  const jours = Number(dureeJours)
  if (!Number.isFinite(jours) || jours <= 0) {
    return { conforme: true, motif: 'Aucune période d’essai annoncée.', limites: null }
  }

  const parCategorie = {
    occasionnel: { jours: 15, libelle: 'travailleur occasionnel, saisonnier ou temporaire' },
    execution: { jours: 30, libelle: 'agent d’exécution (manœuvre, employé, ouvrier)' },
    maitrise: { jours: 90, libelle: 'agent de maîtrise, cadre ou assimilé' },
  }
  const limite = parCategorie[categorie]
  if (!limite) {
    return {
      conforme: null,
      motif:
        'Catégorie professionnelle non renseignée : la CCT fixe trois durées '
        + 'd’essai différentes, le produit ne peut pas choisir à votre place.',
      limites: parCategorie,
    }
  }

  const renouvellementInterdit = renouvele && String(type).toUpperCase() === 'CDD'
  if (renouvellementInterdit) {
    return {
      conforme: false,
      depassement: 0,
      motif:
        'Une période d’essai de CDD n’est PAS renouvelable (CCT 2005, art. 9). '
        + 'Le renouvellement est irrégulier même si sa durée totale reste sous '
        + 'la limite.',
      limites: parCategorie,
      article: 'CCT 2005, art. 9',
    }
  }

  const conforme = jours <= limite.jours
  return {
    conforme,
    depassement: conforme ? 0 : jours - limite.jours,
    limiteJours: limite.jours,
    motif: conforme
      ? `${jours} jours d’essai pour un ${limite.libelle} : dans la limite de `
        + `${limite.jours} jours (CCT 2005, art. 9).`
      : `${jours} jours d’essai pour un ${limite.libelle} : ${jours - limite.jours} `
        + `jours de trop. La CCT 2005 (art. 9) plafonne à ${limite.jours} jours.`,
    article: 'CCT 2005, art. 9',
    //  ⚠️ La source est la CCT, pas la loi : l'écran doit le dire.
    source: 'convention_collective',
  }
}

/**
 * Contrôle complet d'un contrat d'employé, à partir de la fiche du pays.
 *
 * @param {object} options
 * @param {string} options.codePays
 * @param {object} options.contrat  `{ contract_type, hire_date,
 *                                    contract_end_date, contract_hours_per_month,
 *                                    essai_jours, essai_renouvele, categorie }`
 * @returns {{manques: Array, alertes: Array, type: object, tempsPartiel: object|null}}
 */
export function controlerContrat({ codePays = 'BJ', contrat = {} } = {}) {
  const regles = reglesPays(codePays, DOMAINE_CONTRAT)
  const manques = []
  const alertes = []

  //  ⚠️ Sans règle pays, on ne contrôle RIEN et on le dit. Une fiche vide n'est
  //     pas une autorisation : c'est une ignorance (voir le Congo).
  if (!regles || regles.length === 0) {
    return {
      manques,
      alertes: [{
        niveau: 'inconnu',
        texte:
          `Aucune règle de contrat de travail n’est connue pour ${codePays} : `
          + 'le produit ne contrôle rien. Ce n’est pas une conformité.',
      }],
      type: qualifierTypeDeContrat(contrat.contract_type),
      tempsPartiel: null,
      sourceLue: false,
    }
  }

  const type = qualifierTypeDeContrat(contrat.contract_type)
  if (type.motif) {
    alertes.push({ niveau: type.connu ? 'attention' : 'inconnu', texte: type.motif })
  }

  // Un type inconnu, une convention hors contrat de travail ou un régime non
  // documenté ne permet pas d'appliquer les contrôles d'essai et de durée.
  if (!type.connu || !type.contractuel || type.fiche?.regimeNonLu) {
    alertes.push({ niveau: 'inconnu', texte: 'Le régime de ce contrat ou de cette convention n’est pas vérifié par le produit.' })
    return { manques, alertes, type, tempsPartiel: null, essai: null, sourceLue: true, domaine: DOMAINE_CONTRAT }
  }

  //  ── 1. L'écrit et le terme ───────────────────────────────────────────────
  if (type.fiche?.ecritObligatoire) {
    //  ⚠️ Le produit ne stocke pas encore l'existence d'un écrit : on ne peut
    //     donc pas le vérifier. On le DIT plutôt que de faire comme si.
    alertes.push({
      niveau: 'inconnu',
      texte:
        `Un ${contrat.contract_type} doit être constaté par écrit `
        + '(loi 2017-05, art. 12 et 14). Le produit n’enregistre pas encore '
        + 'l’existence du document : cette exigence n’est pas vérifiée.',
    })
  }
  if (type.fiche?.termeRequis && !contrat.contract_end_date) {
    manques.push({
      champ: 'contract_end_date',
      texte:
        `Un ${contrat.contract_type} suppose un terme (loi 2017-05, art. 12). `
        + 'Sans date de fin, le produit ne peut pas surveiller l’échéance ni le '
        + 'préavis du quatrième renouvellement.',
    })
  }

  //  ── 2. L'essai ───────────────────────────────────────────────────────────
  /*  ⚠️ La fiche enregistre `classification` ; la CCT parle `categorie`. On
      traduit ICI, à l'entrée du contrôle, pour que l'appelant n'ait pas à
      connaître les deux vocabulaires. `categorie` explicite reste prioritaire :
      un appelant qui sait déjà ce qu'il fait n'est pas écrasé. */
  const categorieEssai = contrat.categorie
    ?? categorieEssaiDepuisClassification(contrat.classification)
  const essai = contrat.essai_jours
    ? controlerEssai({
      type: contrat.contract_type,
      categorie: categorieEssai,
      dureeJours: contrat.essai_jours,
      renouvele: contrat.essai_renouvele === true,
    })
    : null
  if (essai && essai.conforme === false) {
    manques.push({ champ: 'essai_jours', texte: essai.motif, article: essai.article })
  } else if (essai && essai.conforme === null) {
    alertes.push({ niveau: 'inconnu', texte: essai.motif })
  }

  //  ── 3. Le temps partiel, et ses conséquences sur le seuil ───────────────
  const dureeLegale = Number(reglePays(codePays, 'temps_travail', 'duree_hebdomadaire')?.valeur) || 40
  let tempsPartiel = null
  if (contrat.contract_hours_per_month) {
    const heuresSemaine = heuresHebdomadairesDepuisMensuel(contrat.contract_hours_per_month)
    tempsPartiel = qualifierTempsPartiel({ heuresSemaine, dureeLegale })
    if (tempsPartiel.tempsPartiel === true) {
      //  🔴 LE SIGNAL LE PLUS IMPORTANT DE CE MODULE.
      alertes.push({
        niveau: 'a_calculer',
        texte:
          `Ce salarié est à temps partiel (${Math.round(heuresSemaine * 100) / 100} h/semaine). `
          + `Le seuil de ${dureeLegale} h ne s’applique donc PAS à lui : ses `
          /*  ⚠️ ROUND 191 — CETTE PHRASE A CHANGÉ, ET PAS SEULEMENT DE STYLE.
                 Elle disait « le taux n'est pas dans la fiche, le produit ne
                 les paie pas ». C'était vrai tant que rien ne lisait de taux.
                 Depuis, un taux peut être SAISI avec sa source, son article et
                 sa date (table `encheck_taux_heures_complementaires`), et la
                 page des heures le lit. Le nier ici ferait dire au produit deux
                 choses contraires à deux écrans de distance.
              ⚠️ CE QUI RESTE VRAI, ET QUI EST LE FOND : aucun texte national ne
                 fixe ce taux. Tant que personne ne l'a saisi avec sa preuve,
                 les heures sont comptées et NON valorisées. C'est ce cas-là que
                 cette phrase décrit — sans prétendre que le taux n'existe nulle
                 part. */
          + 'heures au-delà du contrat et en deçà de la durée légale sont des '
          + 'heures COMPLÉMENTAIRES. Aucun texte national ne fixe leur majoration : '
          + 'elle doit venir d’une convention de branche ou d’une décision de '
          + 'l’entreprise, saisie avec sa source et son article. Tant que ce taux '
          + 'n’est pas renseigné, le produit les compte sans les valoriser et le dit.',
        article: 'loi 2017-05, art. 14',
      })
    }
  }

  return {
    manques,
    alertes,
    type,
    tempsPartiel,
    essai,
    sourceLue: true,
    domaine: DOMAINE_CONTRAT,
  }
}

/**
 * Le seuil à appliquer aux heures sup de CE salarié.
 *
 * ⚠️ POURQUOI CETTE FONCTION EXISTE, ET CE QU'ELLE NE FAIT PAS.
 *    Elle ne change pas le calcul de la paie : elle dit quel seuil est le bon
 *    pour ce salarié, et rend `null` — « je ne sais pas » — quand le contrat
 *    manque. Un temps partiel n'a pas de seuil à 40 h ; il n'a pas non plus de
 *    seuil à 20 h tant que les heures complémentaires ne sont pas calculées.
 *
 * @returns {{seuil: number|null, motif: string, regime: string}}
 */
export function seuilPourCeSalarie({ codePays = 'BJ', contrat = {} } = {}) {
  const dureeLegale = Number(reglePays(codePays, 'temps_travail', 'duree_hebdomadaire')?.valeur) || 40
  if (!contrat?.contract_hours_per_month) {
    return {
      seuil: dureeLegale,
      regime: 'duree_legale',
      motif:
        'Durée contractuelle non renseignée : le produit applique la durée '
        + `légale de ${dureeLegale} h. C’est un DÉFAUT DE DONNÉE, pas une `
        + 'situation conforme.',
    }
  }
  const heuresSemaine = heuresHebdomadairesDepuisMensuel(contrat.contract_hours_per_month)
  const tp = qualifierTempsPartiel({ heuresSemaine, dureeLegale })
  if (tp.tempsPartiel === true) {
    return {
      seuil: null,
      regime: 'temps_partiel',
      heuresContractuelles: Math.round(heuresSemaine * 100) / 100,
      motif:
        `Temps partiel à ${Math.round(heuresSemaine * 100) / 100} h/semaine : le `
        + 'seuil des heures supplémentaires ne s’applique pas. Les heures '
        + 'complémentaires ne sont pas calculées par le produit (régime absent '
        + 'de la fiche pays).',
    }
  }
  return {
    seuil: dureeLegale,
    regime: 'duree_legale',
    heuresContractuelles: Math.round(heuresSemaine * 100) / 100,
    motif: `Contrat à ${Math.round(heuresSemaine * 100) / 100} h/semaine : la durée `
      + `légale de ${dureeLegale} h s’applique.`,
  }
}

/**
 * Combien de jours reste-t-il avant l'échéance d'un CDD ? (pour l'alerte)
 */
export function echeanceCDD({ contract_end_date, aujourdhui = null } = {}) {
  if (!contract_end_date) return null
  const jour = aujourdhui || new Date().toISOString().slice(0, 10)
  const reste = joursEntre(jour, contract_end_date)
  if (reste === null) return null
  return {
    terme: String(contract_end_date).slice(0, 10),
    joursRestants: reste,
    echu: reste < 0,
    proche: reste >= 0 && reste <= 30,
  }
}
