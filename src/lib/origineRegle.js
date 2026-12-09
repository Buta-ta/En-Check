/**
 * L'ORIGINE D'UNE RÈGLE DE PAIE — pays, surcharge, personnalisation
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * LE PROBLÈME, EN UNE PHRASE
 * --------------------------
 * Une règle de paie peut venir de trois endroits différents, et le logiciel
 * ne savait pas les distinguer. Résultat : au changement de pays, on ne
 * pouvait pas effacer l'ancien modèle sans risquer d'effacer aussi ce que
 * l'entreprise avait décidé elle-même.
 *
 * LES TROIS ORIGINES
 * ------------------
 *   PAYS        la règle vient du pays, telle quelle. **Effaçable** au
 *               changement de pays : elle n'appartient pas à l'entreprise.
 *   SURCHARGE   la règle vient du pays, mais l'entreprise en a changé une
 *               valeur. Elle **survit** au changement de pays, et garde la
 *               valeur du pays pour pouvoir afficher l'écart.
 *   PERSONNALISEE  la règle n'existe pas dans le pays : l'entreprise l'a créée.
 *               Elle **survit** toujours.
 *
 * ⚠️ CE QUE LE CODE FAISAIT, MESURÉ LE 9/12/2026
 *    `enterprise_payroll_contributions.origine` a pour défaut `'pays'`, et
 *    l'écran d'ajout ne l'écrivait JAMAIS. Une cotisation maison naissait donc
 *    marquée « pays » — et `encheck_remplacer_par_modele_pays` la supprimait
 *    au déménagement suivant. L'entreprise ne pouvait pas exercer le droit
 *    que la base lui donnait.
 *
 * ⚠️ CE MODULE NE DÉCIDE RIEN DU DROIT. Il dit d'où vient une valeur et si
 *    elle a changé. Le choix « quelle règle s'applique » reste dans les
 *    services de paie.
 */

/** Les trois origines, en un seul endroit pour ne pas les réécrire à la main. */
export const ORIGINES = Object.freeze({
  PAYS: 'pays',
  SURCHARGE: 'surcharge',
  PERSONNALISEE: 'personnalisee',
})

/** Les codes acceptés par la contrainte CHECK de la base. */
export const ORIGINES_EN_BASE = Object.freeze(['pays', 'personnalisee'])

/*  ⚠️ LA BASE N'ACCEPTE QUE DEUX VALEURS AUJOURD'HUI, PAS TROIS.
    Ajouter 'surcharge' demande une migration de contrainte. En attendant,
    une surcharge est stockée comme `personnalisee` — ce qui est juste sur le
    fond : elle survit au changement de pays. Ce qu'elle perd, c'est la
    mémoire de la valeur du pays, gardée dans `valeur_pays`.
    👉 Le jour où la contrainte accepte 'surcharge', seule cette table change. */
function origineEnBase(origine) {
  return origine === ORIGINES.SURCHARGE ? ORIGINES.PERSONNALISEE : origine
}

/** Les champs d'une ligne qu'on compare pour savoir si elle a changé. */
const CHAMPS_COMPARES = Object.freeze([
  'contribution_name', 'paid_by', 'calculation_method', 'rate_employee',
  'rate_employer', 'fixed_amount', 'calculation_base', 'min_base', 'max_base',
  'is_mandatory', 'is_active', 'bracket_name', 'min_amount', 'max_amount',
  'tax_rate', 'fixed_deduction', 'tax_type', 'bracket_order',
])

/*  ⚠️ UN NOMBRE VENU DE POSTGREST EST SOUVENT UNE CHAÎNE.
    « 3.60 » et 3.6 sont la même valeur mais pas le même objet : comparer
    naïvement ferait apparaître une « personnalisation » à chaque aller-retour
    en base, et le logiciel croirait que l'entreprise a décidé quelque chose
    alors qu'elle n'a rien touché. */
function normaliser(valeur) {
  if (valeur === null || valeur === undefined || valeur === '') return null
  if (typeof valeur === 'boolean') return valeur
  if (typeof valeur === 'number') return valeur
  const nombre = Number(valeur)
  if (valeur !== '' && Number.isFinite(nombre)) return nombre
  return valeur
}

/**
 * La ligne a-t-elle changé par rapport à ce que dit le pays ?
 *
 * @param {object} ligne      la ligne telle qu'elle sera enregistrée
 * @param {object|null} pays  la ligne correspondante du pays, ou null si inconnue
 * @returns {boolean}  `true` si l'on ne peut pas prouver qu'elle est identique
 */
export function aChangeParRapportAuPays(ligne, pays) {
  //  ⚠️ SANS RÉFÉRENCE, ON NE SAIT PAS — et « je ne sais pas » penche du côté
  //     sûr : on garde la ligne et on l'affiche comme un écart. La supprimer
  //     reviendrait à décider à la place de l'entreprise.
  if (!pays) return true

  return CHAMPS_COMPARES.some((champ) => {
    if (!(champ in ligne) && !(champ in pays)) return false
    return normaliser(ligne[champ]) !== normaliser(pays[champ])
  })
}

/**
 * Décide l'origine à écrire pour une ligne, et ce qu'on garde du pays.
 *
 * @param {object} ligne
 * @param {object} [contexte]
 * @param {object|null} [contexte.valeurPays]      la ligne du pays (référence)
 * @param {boolean}     [contexte.creeParEntreprise] la ligne n'existe pas dans le pays
 * @returns {{ origine: string, origine_base: string, valeur_pays: object|null }}
 */
export function origineDEcriture(ligne, { valeurPays = null, creeParEntreprise = false } = {}) {
  //  ① Pas de référence pays : la ligne n'existe que chez l'entreprise.
  //     Elle est PERSONNELLE, quoi que prétende l'appelant.
  const creee = creeParEntreprise || !valeurPays
  if (creee) {
    /*  ⚠️ ON IGNORE `ligne.origine`. Un client qui enverrait 'pays' sur une
        ligne qu'il crée la condamnerait à être supprimée au prochain
        changement de pays. L'origine se DÉDUIT, elle ne se déclare pas. */
    return {
      origine: ORIGINES.PERSONNALISEE,
      origine_base: ORIGINES.PERSONNALISEE,
      valeur_pays: null,
    }
  }

  //  ② La ligne du pays a été modifiée : surcharge, avec mémoire.
  if (aChangeParRapportAuPays(ligne, valeurPays)) {
    return {
      origine: ORIGINES.SURCHARGE,
      origine_base: origineEnBase(ORIGINES.SURCHARGE),
      valeur_pays: { ...valeurPays },
    }
  }

  //  ③ Identique au pays : elle reste une ligne du pays, effaçable sans perte.
  return {
    origine: ORIGINES.PAYS,
    origine_base: ORIGINES.PAYS,
    valeur_pays: null,
  }
}

/**
 * La même ligne, vue comme écart : ce qui s'applique, et ce que dit le pays.
 * Sert à l'écran — « vous appliquez 5 % là où la loi dit 3,6 % ».
 */
export function surchargeDepuisLePays(ligne, valeurPays) {
  return {
    applique: ligne,
    pays: valeurPays ? { ...valeurPays } : null,
    //  ⚠️ On DIT qu'on ne sait pas : afficher « pays : 0 % » quand la
    //     référence est absente serait un mensonge chiffré.
    inconnu: !valeurPays,
  }
}

/**
 * Le verrou : une règle que l'entreprise n'a pas le droit de modifier.
 *
 * ⚠️ L'ABSENCE DE DRAPEAU N'EST PAS UNE INTERDICTION.
 *    Présumer verrouillé par défaut bloquerait toute personnalisation sur les
 *    pays qui n'ont pas encore de catalogue — c'est-à-dire la quasi-totalité.
 *    Le verrou doit être EXPLICITE, comme le « bloc 1 » du droit français :
 *    il existe parce qu'on l'a écrit, pas parce qu'on l'a oublié.
 *
 * @param {{regle:string, modifiable:boolean}|null} entree catalogue
 * @param {string} acteur  'entreprise' | 'admin'
 * @returns {{message:string}|null}  null si l'écriture passe
 */
export function refusVerrou(entree, acteur = 'entreprise') {
  if (!entree) return null
  if (entree.modifiable !== false) return null

  return {
    message:
      `La règle « ${entree.regle} » ne se modifie pas : elle est fixée par la loi `
      + `du pays. ${acteur === 'entreprise' ? 'L’entreprise ne peut pas' : 'Vous ne pouvez pas'} `
      + 'en décider à la place du législateur. Si vous pensez que ce taux est faux, '
      + 'signalez-le : c’est la configuration du PAYS qu’il faut corriger, pas celle de l’entreprise.',
  }
}

export default {
  ORIGINES,
  ORIGINES_EN_BASE,
  aChangeParRapportAuPays,
  origineDEcriture,
  surchargeDepuisLePays,
  refusVerrou,
}
