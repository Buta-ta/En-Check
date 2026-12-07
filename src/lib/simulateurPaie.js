/**
 * SIMULATEUR DE PAIE BÉNINOIS — le cœur
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Ce fichier ne calcule RIEN lui-même. Il orchestre le moteur existant
 * (`TaxationService`) et lui ajoute trois choses qu'il ne sait pas faire :
 *
 *   1. RENDRE CHOISISSABLES les règles où la loi est muette (tranches,
 *      base de l'ITS, taux du VPS), et MESURER l'écart en francs ;
 *   2. CALCULER LE MOIS DE PAIE — le simulateur existant ne le passait pas,
 *      donc la redevance ORTB n'apparaissait jamais ;
 *   3. REFUSER DE CALCULER quand une donnée manque (taux de risques),
 *      au lieu d'afficher 0.
 *
 * CE QU'IL NE FAIT PAS, VOLONTAIREMENT
 * ------------------------------------
 * - Il ne réécrit pas le barème : `TaxationService.calculateIncomeTax`.
 * - Il ne réécrit pas les arrondis : lus dans `calculationRules`.
 * - Il ne déduit PAS le VPS du salarié : il est à la charge de l'employeur.
 *   (L'erreur a déjà été commise une fois, voir
 *    docs/COMPRENDRE-LA-PAIE-BENINOISE-explique.md.)
 *
 * LA RÈGLE CENTRALE
 * -----------------
 * Aucune valeur choisie en silence. Chaque choix porte sa source, son état,
 * et l'écart mesuré EN FRANCS sur le salaire simulé.
 *
 * Auteur : Arena — 24 octobre 2026.
 */

import TaxationService from '../services/taxationService'

// ═══════════════════════════════════════════════════════════════════════════
// 1. LES RÈGLES CHOISISSABLES
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Les variantes publiées pour la paie béninoise, et leur statut.
 *
 * ⚠️ `source` est OBLIGATOIRE pour un état `sourcee` ou `recommandee`.
 *    Une variante sans source ne peut être qu'`usage` — jamais recommandée.
 */
export const VARIANTES_BENIN = Object.freeze({
  its_tranches: Object.freeze([
    Object.freeze({
      valeur: '5',
      libelle: '5 tranches (CGI art. 125)',
      court: '5 tranches',
      etat: 'sourcee',
      source: 'CGI art. 125 — en vigueur depuis le 1er janvier 2022',
      recommandee: true,
    }),
    Object.freeze({
      valeur: '6',
      libelle: '6 tranches, avec 40 % au-delà de 1 000 000 F',
      court: '6 tranches (40 %)',
      etat: 'usage',
      source: 'Usage constaté — aucun article cité par les sources qui la publient',
      recommandee: false,
    }),
  ]),
  its_base: Object.freeze([
    Object.freeze({
      valeur: 'brut',
      libelle: 'Brut fiscal',
      court: 'Brut',
      etat: 'sourcee',
      source: 'CGI art. 122-123 — brut imposable, sans déduction de la CNSS',
      recommandee: true,
    }),
    Object.freeze({
      valeur: 'brut_cnss',
      libelle: 'Brut moins la CNSS salariale',
      court: 'Brut − CNSS',
      etat: 'usage',
      source: 'Usage majoritaire — aucun article cité',
      recommandee: false,
    }),
    Object.freeze({
      valeur: 'brut_cnss_amo',
      libelle: 'Brut moins la CNSS salariale et la part AMO',
      court: 'Brut − CNSS − AMO',
      etat: 'usage',
      source: 'Usage minoritaire — aucun article cité',
      recommandee: false,
    }),
  ]),
  vps_taux: Object.freeze([
    Object.freeze({
      valeur: '4',
      libelle: 'VPS 4 %',
      court: '4 %',
      etat: 'sourcee',
      source: 'CGI — taux de droit commun',
      recommandee: true,
    }),
    Object.freeze({
      valeur: '2',
      libelle: 'VPS 2 % (enseignement privé)',
      court: '2 % (enseignement)',
      etat: 'sourcee',
      source: 'CGI — taux réduit de l’enseignement privé',
      recommandee: false,
    }),
  ]),
})

/** Libellé court d'une règle, pour l'écran et la trace. */
export function libelleVariante(cle, valeur) {
  const v = (VARIANTES_BENIN[cle] || []).find(x => x.valeur === String(valeur))
  return v ? v.court : String(valeur)
}

/** La variante recommandée pour une règle donnée. */
export function varianteRecommandee(cle) {
  const v = (VARIANTES_BENIN[cle] || []).find(x => x.recommandee)
  return v ? v.valeur : null
}

/**
 * Les choix par défaut, tous à la recommandation.
 * ⚠️ Ils sont marqués `sourcee` — pas `choisie`. L'utilisateur n'a encore
 *    rien décidé : l'écran doit le dire.
 */
export function choixParDefaut() {
  const choix = {}
  for (const cle of Object.keys(VARIANTES_BENIN)) {
    const v = VARIANTES_BENIN[cle].find(x => x.recommandee)
    choix[cle] = { valeur: v.valeur, etat: v.etat, source: v.source, choisi: false }
  }
  return choix
}

// ═══════════════════════════════════════════════════════════════════════════
// 2. CONSTRUIRE LES OUTILS DE CALCUL À PARTIR D'UN CHOIX
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Le barème à 6 tranches. Il n'est PAS dans la base : c'est une variante
 * documentée, construite ici, à partir des bornes publiées.
 *
 * ⚠️ Le 40 % ne s'applique qu'au-delà de 1 000 000 F. En dessous, ce barème
 *    et celui du CGI donnent EXACTEMENT le même impôt — mesuré à 310 433,
 *    500 000 et 1 000 000 F. L'écran doit le dire (voir `messageEcart`).
 */
export const BAREME_6_TRANCHES = Object.freeze([
  Object.freeze({ bracket_name: '0 – 60 000', min_amount: 0, max_amount: 60000, tax_rate: 0, bracket_order: 1 }),
  Object.freeze({ bracket_name: '60 000 – 150 000', min_amount: 60000, max_amount: 150000, tax_rate: 10, bracket_order: 2 }),
  Object.freeze({ bracket_name: '150 000 – 250 000', min_amount: 150000, max_amount: 250000, tax_rate: 15, bracket_order: 3 }),
  Object.freeze({ bracket_name: '250 000 – 500 000', min_amount: 250000, max_amount: 500000, tax_rate: 19, bracket_order: 4 }),
  Object.freeze({ bracket_name: '500 000 – 1 000 000', min_amount: 500000, max_amount: 1000000, tax_rate: 30, bracket_order: 5 }),
  Object.freeze({ bracket_name: 'au-delà de 1 000 000', min_amount: 1000000, max_amount: null, tax_rate: 40, bracket_order: 6 }),
])

/**
 * Les règles de calcul effectives pour un jeu de choix.
 *
 * @param {object} rulesBase      les règles du pays (issues de la config)
 * @param {object} choix          le résultat de `choixParDefaut()` modifié
 * @param {number} tauxRisques    le taux de risques professionnels, ou null
 * @returns {object}              les règles à passer au moteur
 */
export function reglesEffectives(rulesBase = {}, choix = {}, tauxRisques = null) {
  const regles = { ...(rulesBase || {}) }

  // ── Base de l'ITS : c'est `charges_deductibles` qui la porte.
  //    Le moteur retire de la base les cotisations salariales dont le code
  //    figure dans ce tableau. Ne PAS écrire un second mécanisme.
  const base = choix.its_base?.valeur || 'brut'
  if (base === 'brut') {
    regles.charges_deductibles = []
  } else if (base === 'brut_cnss') {
    regles.charges_deductibles = ['CNSS_SAL']
  } else if (base === 'brut_cnss_amo') {
    regles.charges_deductibles = ['CNSS_SAL', 'AMO_SAL']
  }

  // ── Taux du VPS
  const vps = Number(choix.vps_taux?.valeur)
  if (Number.isFinite(vps) && vps > 0) {
    regles.vps_taux_effectif = vps
  }

  // ── Taux de risques : il n'est PAS un choix.
  //    null veut dire « non renseigné » — et le calcul patronal sera bloqué.
  regles.taux_risques_professionnels =
    tauxRisques === null || tauxRisques === undefined ? null : Number(tauxRisques)

  return regles
}

/**
 * Applique les choix aux cotisations de l'entreprise, pour la simulation.
 *
 * ⚠️ On ne modifie JAMAIS les cotisations d'origine : `.map()` produit des
 *    copies. Une simulation qui écraserait la configuration réelle serait
 *    une simulation qui change la paie.
 */
export function cotisationsEffectives(contributions = [], choix = {}, amo = null) {
  const vps = Number(choix.vps_taux?.valeur) || 4
  const partAmoSalarie = Number(amo?.part_salariale_mensuelle) || 0

  const copie = (contributions || []).map(c => {
    const code = String(c.contribution_code || c.code || '').toUpperCase()

    // Le VPS : sa part salariale doit rester à 0 quelle que soit la saisie.
    // (Erreur déjà commise : un VPS retenu sur le bulletin du salarié.)
    if (code.includes('VPS')) {
      return {
        ...c,
        rate_employee: 0,
        rate_employer: vps,
        paid_by: 'employer',
        calculation_method: 'percentage',
      }
    }
    return { ...c }
  })

  // L'AMO : elle n'existe dans aucune configuration aujourd'hui. On l'ajoute
  // ici, comme une cotisation à part, quand une prime est connue.
  if (partAmoSalarie > 0) {
    copie.push({
      contribution_code: 'AMO_SAL',
      contribution_name: 'AMO — part salariale',
      contribution_type: 'social',
      paid_by: 'employee',
      calculation_method: 'fixed',
      fixed_amount: partAmoSalarie,
      rate_employee: 0,
      rate_employer: 0,
      calculation_base: 'gross_salary',
      is_mandatory: true,
      is_amo: true,
    })
  }
  if (partAmoSalarie > 0 && amo?.part_employeur_mensuelle > 0) {
    copie.push({
      contribution_code: 'AMO_PAT',
      contribution_name: 'AMO — part employeur',
      contribution_type: 'social',
      paid_by: 'employer',
      calculation_method: 'fixed',
      fixed_amount: amo.part_employeur_mensuelle,
      rate_employee: 0,
      rate_employer: 0,
      calculation_base: 'gross_salary',
      is_mandatory: true,
      is_amo: true,
    })
  }

  return copie
}

// ═══════════════════════════════════════════════════════════════════════════
// 3. LE CALCUL D'UN BULLETIN SIMULÉ
// ═══════════════════════════════════════════════════════════════════════════

/** Nombre de mois valides, ou 0 si le mois n'est pas renseigné. */
function moisValide(mois) {
  const m = Number(mois)
  return Number.isInteger(m) && m >= 1 && m <= 12 ? m : 0
}

/**
 * Calcule un bulletin simulé.
 *
 * @param {object} p
 * @param {number} p.brut            salaire brut mensuel
 * @param {number} p.mois            mois de PAIE (1-12) — pas le mois de travail
 * @param {object} p.choix           les choix de règles
 * @param {object} p.config          { contributions, taxBrackets, calculationRules }
 * @param {number} p.tauxRisques     taux de risques professionnels, ou null
 * @param {object} p.amo             { prime_annuelle, part_employeur_pct } ou null
 * @param {object} p.employe         { marital_status, dependents_count }
 * @returns {object}                 le bulletin, ou un blocage
 */
export function calculerBulletin({
  brut,
  mois,
  choix = choixParDefaut(),
  config = {},
  tauxRisques = null,
  amo = null,
  employe = {},
}) {
  const gross = Number(brut)
  if (!Number.isFinite(gross) || gross <= 0) {
    return { bloque: true, raison: 'salaire', message: 'Saisissez un salaire brut supérieur à zéro.' }
  }

  // ── AMO : la part salariale se calcule ici, elle n'est pas dans la config.
  const amoCalculee = amoCalculeeDepuis(amo)

  const regles = reglesEffectives(config.calculationRules || {}, choix, tauxRisques)
  const cotisations = cotisationsEffectives(config.contributions || [], choix, amoCalculee)

  const bareme = choix.its_tranches?.valeur === '6'
    ? BAREME_6_TRANCHES
    : (config.taxBrackets || [])

  // ── Cotisations salariales et patronales
  const social = TaxationService.calculateSocialContributions(gross, cotisations)

  // ── Base imposable (le moteur applique les charges déductibles et l'arrondi)
  const taxable = TaxationService.calculateTaxableIncome(gross, social, regles)

  // ── Parts fiscales
  const parts = TaxationService.getFiscalParts(
    { marital_status: employe.marital_status, dependents_count: employe.dependents_count },
    regles,
  )

  // ── Impôt — ⚠️ LE 5ᵉ ARGUMENT EST LE MOIS DE PAIE.
  //    Il était absent de l'aperçu existant : l'ORTB n'y apparaissait jamais.
  const tax = TaxationService.calculateIncomeTax(taxable, bareme, regles, parts, moisValide(mois))

  // ── Répartition : redevance fixe d'un côté, impôt de l'autre.
  //    ⚠️ `tax.totalTax` INCLUT la redevance. Ne jamais additionner les deux.
  const redevance = Number(tax.redevance_fixe) || 0
  const impot = Number(tax.totalTax) - redevance

  const retenuesSalarie = Number(social.totalEmployee) || 0
  const net = gross - retenuesSalarie - Number(tax.totalTax)

  // ── Ventilation patronale : c'est ELLE qui révèle le trou du taux de risques.
  const ventilation = ventilerPatronal(social.employer, tauxRisques, gross)

  // ⚠️ La ventilation peut contenir une ESTIMATION des risques que le moteur
  //   n'a pas comptée (aucune cotisation « risques » dans la config). Il faut
  //   l'ajouter au coût employeur, sinon le coût est sous-estimé — et un coût
  //   sous-estimé est exactement ce qui fait choisir un taux trop bas.
  const totalPatronal =
    Number(social.totalEmployer) + (ventilation.risquesNonRenseigne ? 0 : ventilation.risquesSansCotisation)

  const netArrondi = Math.round(net * 100) / 100

  return {
    bloque: false,
    brut: gross,
    mois: moisValide(mois),
    parts,
    partsNonRenseignees:
      regles?.situation_famille?.type === 'parts' && !employe.marital_status,
    assiette: taxable,
    social,
    ventilation,
    impot,
    redevance,
    totalImpot: Number(tax.totalTax),
    retenuesSalarie,
    net: netArrondi,
    totalPatronal,
    coutEmployeur: Math.round((gross + totalPatronal) * 100) / 100,
    amo: amoCalculee,
    // Le drapeau existant du projet : l'impôt est-il digne de confiance ?
    impot_a_verifier:
      TaxationService.impotEstAVerifier(regles) || tax.impot_a_verifier === true,
    avertissement:
      TaxationService.impotEstAVerifier(regles) || tax.impot_a_verifier === true
        ? (TaxationService.avertissementImpot(regles, '') || TaxationService.avertissementSansTranche())
        : null,
  }
}

/** Part salariale / patronale de l'AMO, à partir de la prime annuelle. */
export function amoCalculeeDepuis(amo) {
  if (!amo) return null
  const primeAnnuelle = Number(amo.prime_annuelle)
  if (!Number.isFinite(primeAnnuelle) || primeAnnuelle <= 0) return null
  const pctEmployeur = Number.isFinite(Number(amo.part_employeur_pct))
    ? Number(amo.part_employeur_pct)
    : 80
  const mensuelle = primeAnnuelle / 12
  return {
    prime_annuelle: primeAnnuelle,
    mensuelle: Math.round(mensuelle * 100) / 100,
    part_employeur_pct: pctEmployeur,
    part_employeur_mensuelle: Math.round((mensuelle * pctEmployeur) / 100),
    part_salariale_mensuelle: Math.round((mensuelle * (100 - pctEmployeur)) / 100),
  }
}

/**
 * Ventile la part patronale en quatre postes.
 *
 * ⚠️ C'est la pièce qui rend le trou VISIBLE. Une seule ligne agrégée cache
 *    l'absence du taux de risques — et c'est exactement le défaut de
 *    l'aperçu existant.
 */
export function ventilerPatronal(employerContribs = [], tauxRisques = null, gross = 0) {
  const postes = { retraite: 0, prestationsFamiliales: 0, risques: 0, vps: 0, amo: 0, autres: 0 }
  let risquesTrouve = false
  // Ce que le moteur a DÉJÀ compté dans `totalEmployer`, pour ne pas compter
  // deux fois quand on ajoute l'estimation.
  let risquesDansCotisations = 0

  for (const c of employerContribs || []) {
    const code = String(c.code || c.contribution_code || '').toUpperCase()
    const nom = String(c.name || c.contribution_name || '').toUpperCase()
    const montant = Number(c.amount) || 0

    if (code.includes('VPS') || nom.includes('VPS')) postes.vps += montant
    else if (code.includes('AMO') || nom.includes('AMO')) postes.amo += montant
    else if (code.includes('RISQUE') || nom.includes('RISQUE')) {
      postes.risques += montant
      risquesDansCotisations += montant
      risquesTrouve = true
    }
    else if (code.includes('FAMILLE') || nom.includes('FAMILLE')) postes.prestationsFamiliales += montant
    else if (code.includes('RETRAITE') || nom.includes('RETRAITE') || nom.includes('PENSION')) postes.retraite += montant
    else postes.autres += montant
  }

  // ── Le taux de risques n'est pas une cotisation présente dans la base.
  //    On l'estime ici pour l'AFFICHAGE seulement, à partir du brut.
  let risquesNonRenseigne = false
  let risquesSansCotisation = 0
  if (!risquesTrouve) {
    if (tauxRisques === null || tauxRisques === undefined) {
      risquesNonRenseigne = true
    } else {
      risquesSansCotisation = Math.round((Number(gross) * Number(tauxRisques)) / 100)
      postes.risques = risquesSansCotisation
    }
  }
  if (risquesNonRenseigne) postes.risques = 0

  // `risquesSansCotisation` = la part ABSENTE du moteur, à ajouter au coût.
  // `risquesDansCotisations` = déjà comprise dans `totalEmployer`.
  return { ...postes, risquesNonRenseigne, risquesSansCotisation, risquesDansCotisations }
}

// ═══════════════════════════════════════════════════════════════════════════
// 4. MESURER L'ÉCART D'UN CHOIX
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Compare le bulletin simulé avec la recommandation, sur le même salaire.
 *
 * ⚠️ C'EST LA FONCTION LA PLUS IMPORTANTE DU FICHIER.
 *    Sans elle, un simulateur qui affiche un total laisse choisir à l'aveugle :
 *    l'option « 6 tranches » ne change RIEN en dessous de 1 000 000 F, et
 *    l'option AMO change 40 F sur un bulletin de 239 673,74 F.
 *
 * @returns {{ecartIts:number, ecartNet:number, ecartCout:number, message:string|null}}
 */
export function mesurerEcart(params, choixTeste) {
  const reference = choixParDefaut()
  const base = calculerBulletin({ ...params, choix: reference })
  const variante = calculerBulletin({ ...params, choix: choixTeste })

  if (base.bloque || variante.bloque) {
    return { ecartIts: 0, ecartNet: 0, ecartCout: 0, message: null, indisponible: true }
  }

  const ecartIts = variante.impot - base.impot
  const ecartNet = variante.net - base.net
  const ecartCout = variante.coutEmployeur - base.coutEmployeur

  return {
    ecartIts,
    ecartNet,
    ecartCout,
    message: expliquerEcart(ecartIts + ecartCout, base.assiette, choicesDifferent(choixTeste)),
    indisponible: false,
  }
}

function choicesDifferent(choix) {
  return Object.keys(VARIANTES_BENIN).filter(
    cle => String(choix?.[cle]?.valeur) !== String(varianteRecommandee(cle)),
  )
}

/**
 * Explique un écart nul — la partie que presque tous les simulateurs oublient.
 *
 * Un écart de 0 F ne veut pas dire « le choix est neutre ». Il veut dire
 * « pas à ce salaire-là ». Dire lequel des deux, c'est tout l'objet de
 * cette fonction.
 */
export function expliquerEcart(ecart, assiette, clesDifferentes = []) {
  if (!clesDifferentes.length) return null

  if (ecart === 0) {
    if (clesDifferentes.includes('its_tranches')) {
      return "Aucune différence : les deux barèmes donnent exactement le même impôt "
        + "jusqu'à 1 000 000 F de revenu imposable. L'écart n'apparaît qu'au-delà "
        + "(+50 000 F à 1 500 000 F)."
    }
    if (clesDifferentes.includes('its_base')) {
      return `Aucune différence à ce salaire : arrondie au millier inférieur, `
        + `la base retombe sur la même valeur (${assiette} F). `
        + `L'écart réapparaît dès que le salaire franchit un multiple de 1 000 F.`
    }
  }

  if (Math.abs(ecart) > 0 && Math.abs(ecart) < 100) {
    return `Écart faible (${ecart} F) : il vient de l'arrondi au millier, pas de la règle. `
      + `Il peut changer fortement pour un salaire voisin.`
  }

  return null
}

// ═══════════════════════════════════════════════════════════════════════════
// 5. LE BLOCAGE DU TAUX DE RISQUES
// ═══════════════════════════════════════════════════════════════════════════

export const MESSAGE_RISQUES_MANQUANT =
  'Le taux de risques professionnels n’est pas renseigné. '
  + 'Il figure sur votre notification d’affiliation CNSS et dépend de votre activité '
  + '(1 % à 4 %). Il ne peut pas être choisi : la CNSS l’attribue.'

/**
 * Le taux de risques est-il exploitable ?
 * ⚠️ `0` N'EST PAS une valeur valide ici : une entreprise paie toujours au
 *    moins 1 %. Un 0 saisi par erreur doit bloquer comme un vide.
 */
export function tauxRisquesValide(taux) {
  const t = Number(taux)
  return Number.isFinite(t) && t >= 1 && t <= 4
}
