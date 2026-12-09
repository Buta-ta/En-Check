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
 * ⚠️ LE VERROU NE S'APPLIQUE QUE SI LE PAYS FOURNIT LA RÈGLE.
 *    Mesuré le 9/12/2026 : 10 pays sur 22 n'ont AUCUNE tranche au modèle
 *    (CF, CV, FR, GN, GQ, ML, NE, NG, TD, TG). Un verrou inconditionnel y
 *    interdisait toute saisie de barème — donc rendait la paie impossible.
 *    La règle juste est celle du 136 lui-même : on ne verrouille pas une
 *    décision que la loi n'a pas prise. Si le pays ne fournit pas de barème,
 *    l'entreprise doit pouvoir saisir le sien (et elle en répond).
 *
 * @param {{regle:string, modifiable:boolean}|null} entree catalogue
 * @param {string} acteur  'entreprise' | 'admin'
 * @param {{paysFournit?:boolean}} [contexte]
 *        `paysFournit: false` → le pays n'a pas cette règle, donc il n'y a
 *        rien à protéger : l'écriture passe.
 * @returns {{message:string}|null}  null si l'écriture passe
 */
export function refusVerrou(entree, acteur = 'entreprise', { paysFournit = true } = {}) {
  if (!entree) return null
  if (entree.modifiable !== false) return null
  //  ⚠️ Rien à protéger : le pays ne dit rien sur cette règle.
  if (paysFournit === false) return null

  const qui = acteur === 'entreprise' ? 'L’entreprise ne peut pas' : 'Vous ne pouvez pas'
  return {
    message:
      `La règle « ${entree.libelle || entree.regle} » ne se modifie pas : elle est `
      + `fixée par la loi du pays (${entree.motif || 'règle légale'}). ${qui} `
      + 'en décider à la place du législateur. Si vous pensez que ce taux est faux, '
      + 'signalez-le : c’est la configuration du PAYS qu’il faut corriger, pas celle de l’entreprise.',
  }
}

/*  ═══════════════════════════════════════════════════════════════════════════
    LE CATALOGUE DU VERROU — ce que l'entreprise n'a pas le droit de décider
    ═══════════════════════════════════════════════════════════════════════════

    ⚠️ POURQUOI CERTAINES RÈGLES SONT VERROUILLÉES.

       Un taux d'impôt n'est pas un réglage : c'est une loi. Si l'entreprise
       peut le changer librement, elle peut décider de ne pas payer d'impôt —
       et le logiciel devient complice, en silence. Ce n'est pas de la
       souplesse, c'est un défaut de conception.

       Mais tout n'est pas verrouillé : un abattement conventionnel, une
       prime, un arrondi interne sont des décisions légitimes de l'employeur.
       Le verrou doit donc être EXPLICITE, règle par règle.

    ⚠️ LE MODÈLE VIENT DU DROIT FRANÇAIS, ET IL EST PLUS FIN QUE « TOUT OU RIEN ».
       Le Code du travail distingue trois blocs (art. L.2253-1 à L.2253-3) :
         · bloc 1 : la branche gagne, l'entreprise ne peut pas déroger ;
         · bloc 2 : la branche PEUT verrouiller, si elle l'a écrit ;
         · bloc 3 : l'entreprise gagne, même en moins favorable.
       Nous gardons l'idée, pas la matière : ici c'est le PAYS qui joue le
       rôle de la branche.

    ⚠️ L'ABSENCE D'ENTRÉE N'EST PAS UN VERROU (testé dans origineRegle.test.js).
       Les 22 pays n'ont pas encore de catalogue : présumer verrouillé
       bloquerait toute personnalisation du jour au lendemain.
    ═══════════════════════════════════════════════════════════════════════════ */
export const CATALOGUE_VERROU = Object.freeze({
  /*  ⚠️ LES TRANCHES DU BARÈME SONT VERROUILLÉES.
      Un barème progressif est le cœur de la loi fiscale. Autoriser
      l'entreprise à le modifier, c'est autoriser un impôt sur mesure.
      Ce qu'elle PEUT faire : choisir son pays, et signaler une erreur. */
  bareme_its: Object.freeze({
    regle: 'bareme_its',
    libelle: 'Barème de l’impôt sur les traitements et salaires',
    modifiable: false,
    motif: 'fixé par la loi de finances',
  }),

  /*  ⚠️ LES TAUX DE COTISATION SOCIALE SONT VERROUILLÉS EUX AUSSI.
      Ce sont des taux légaux, pas des taux commerciaux. Une entreprise peut
      négocier une mutuelle complémentaire — elle ne négocie pas la CNSS. */
  taux_cotisations_legales: Object.freeze({
    regle: 'taux_cotisations_legales',
    libelle: 'Taux des cotisations sociales légales',
    modifiable: false,
    motif: 'fixés par la loi et les caisses sociales',
  }),

  /*  ⚠️ CE QUI RESTE MODIFIABLE, ET C'EST VOLONTAIRE.
      L'abattement conventionnel, les arrondis internes, les primes : ce sont
      des décisions de l'employeur. Les verrouiller ferait de la paie un
      logiciel inutilisable. On les liste quand même pour que le catalogue
      dise les DEUX côtés, et pour qu'aucun développeur n'ait à deviner. */
  abattement: Object.freeze({
    regle: 'abattement',
    libelle: 'Abattement sur la base imposable',
    modifiable: true,
    motif: 'peut relever d’un accord d’entreprise',
  }),
  arrondis: Object.freeze({
    regle: 'arrondis',
    libelle: 'Arrondis de calcul',
    modifiable: true,
    motif: 'convention interne, sans incidence sur le droit',
  }),
})

/*  ⚠️ QU'EST-CE QU'UNE COTISATION LÉGALE ?
    C'est une cotisation obligatoire, assise sur le salaire, due à une caisse
    ou à l'État. Le critère n'est pas le nom : c'est le RATTACHEMENT.

    On reconnaît les codes réels des caisses de la zone (relevé du 9/12/2026) :
      · sécurité sociale : CNSS, CNPS, CSS, PVID, cnps_employee, css_employee…
      · santé obligatoire : AMO, CAMU
      · impôts et redevances assis sur le salaire : ITS, IRPP, IPM, PVID, FNE,
        CRTV, TOL, VPS (versement patronal sur salaires)
    ⚠️ Ce n'est PAS une liste d'exceptions « tout sauf » : une cotisation
    inconnue reste libre. Le verrou ne doit surprendre que sur ce qu'il
    protège vraiment — surprendre ailleurs ferait contourner le logiciel.
*/
const MOTIF_LEGAL = /^(CNSS|CNPS|CSS|PVID|CAMU|AMO|ITS|IRPP|IPM|VFN|FNE|CRTV|TOL|VPS|CNAM|INPS|CNRPS)([_-]|$)/i

/**
 * La cotisation est-elle légale (donc verrouillée), ou propre à l'employeur ?
 *
 * @param {string} code  le code de la cotisation
 * @param {object=} ligne la ligne complète, si `is_mandatory` est renseigné
 * @returns {boolean}
 */
export function estCotisationLegale(code, ligne = null) {
  //  ⚠️ `is_mandatory` fait foi quand il est POSÉ : c'est la donnée qui dit
  //     « cette cotisation est obligatoire ». Le nom du code n'est qu'un
  //     filet quand la donnée manque.
  if (ligne && typeof ligne.is_mandatory === 'boolean') {
    if (ligne.is_mandatory === true) return true
  }
  if (!code) return false
  return MOTIF_LEGAL.test(String(code).trim())
}

/** Cherche l'entrée du catalogue, ou null si la règle n'y figure pas. */
export function entreeCatalogue(regle) {
  const trouvee = Object.values(CATALOGUE_VERROU).find(e => e.regle === regle)
  return trouvee || null
}

export default {
  ORIGINES,
  CATALOGUE_VERROU,
  entreeCatalogue,
  estCotisationLegale,
  ORIGINES_EN_BASE,
  aChangeParRapportAuPays,
  origineDEcriture,
  surchargeDepuisLePays,
  ecartEnClair,
  refusVerrou,
}

/*  ═══════════════════════════════════════════════════════════════════════════
    L'ÉCART, EN FRANÇAIS — ce que l'écran doit dire
    ═══════════════════════════════════════════════════════════════════════════

    ⚠️ POURQUOI CETTE FONCTION EXISTE, MESURÉ LE 10/12/2026

       Le bulletin d'avril d'EN-NOUS (Hippo BIYOKILA) a été calculé avec UNE
       seule tranche — 50 % de 200 000 à 300 000 — alors que le Cameroun
       appliquait 10/15/25/35 % par tranches. Impôt retenu : 16 806 F.
       Impôt au barème légal : 27 008 F. Écart : 10 202 F sur un bulletin,
       122 424 F sur douze mois pour un seul salarié.

       Le calcul était COHÉRENT avec le barème saisi. Rien n'a mal calculé :
       c'est le barème qui n'était pas celui du pays, et AUCUN ÉCRAN NE LE
       DISAIT. L'entreprise ne pouvait pas voir qu'elle s'écartait de la loi.

    ⚠️ CETTE FONCTION N'INTERDIT RIEN. Elle rend une phrase lisible.
       Décider reste à l'entreprise ; voir ce qu'elle décide est le minimum.
       Le verrou, lui, est ailleurs (`refusVerrou`) et ne s'applique qu'aux
       règles que le pays fournit RÉELLEMENT.
*/

/** Un nombre lisible : 50 reste 50, 3.6 reste 3.6, 166666.67 devient 166 666,67. */
function formaterNombre(valeur, decimales = 2) {
  if (valeur === null || valeur === undefined || valeur === '') return null
  const n = Number(valeur)
  if (!Number.isFinite(n)) return String(valeur)
  return n.toLocaleString('fr-FR', { maximumFractionDigits: decimales })
}

/**
 * Décrit, en une phrase, l'écart entre une ligne et celle du pays.
 *
 * @param {object} ligne   la règle telle que l'entreprise l'applique
 * @param {object|null} pays  la règle du pays, ou null si inconnue
 * @param {{unite?:string}} [options]  'pourcent' pour un taux, 'montant' sinon
 * @returns {{niveau:'ecart'|'conforme'|'inconnu', titre:string, detail:string}}
 */
export function ecartEnClair(ligne, pays, { unite = 'montant' } = {}) {
  //  ⚠️ SANS RÉFÉRENCE, ON NE COMPARE PAS — et on ne fait pas semblant.
  //     Dire « conforme » quand le pays est inconnu serait un mensonge
  //     rassurant ; dire « écart » alarmerait pour rien. On dit qu'on ne sait
  //     pas, et quoi faire pour le savoir.
  if (!pays) {
    return {
      niveau: 'inconnu',
      titre: 'Origine inconnue',
      detail: 'Cette règle ne figure pas dans le modèle du pays : elle vient de '
        + 'l’entreprise. Elle survivra au changement de pays.',
    }
  }

  if (!aChangeParRapportAuPays(ligne, pays)) {
    return {
      niveau: 'conforme',
      titre: 'Conforme au pays',
      detail: 'Cette règle est identique à celle du modèle pays : elle sera '
        + 'remplacée si le pays change.',
    }
  }

  //  Ce qui a changé, et de combien. On prend les champs que l'écran montre.
  const ecarts = []
  const pousser = (libelle, cle, suffixe = '') => {
    const avant = formaterNombre(pays[cle])
    const apres = formaterNombre(ligne[cle])
    if (avant === null && apres === null) return
    if (normaliser(ligne[cle]) === normaliser(pays[cle])) return
    ecarts.push(`${libelle} : ${apres ?? '—'}${suffixe} au lieu de ${avant ?? '—'}${suffixe}`)
  }

  if (unite === 'pourcent') {
    pousser('Taux salarial', 'rate_employee', ' %')
    pousser('Taux patronal', 'rate_employer', ' %')
    pousser('Taux', 'tax_rate', ' %')
  } else {
    pousser('Montant', 'fixed_amount')
  }
  pousser('Assiette minimale', 'min_base')
  pousser('Assiette maximale', 'max_base')
  pousser('Déduction fixe', 'fixed_deduction')
  pousser('Nom', 'contribution_name')
  pousser('Nom', 'bracket_name')

  return {
    niveau: 'ecart',
    titre: 'S’écarte du pays',
    //  ⚠️ On dit aussi CE QUI SE PASSE ENSUITE : une surcharge survit au
    //     changement de pays, et c'est un choix, pas un oubli.
    detail: (ecarts.length ? `${ecarts.join(' · ')}. ` : '')
      + 'Cette règle vous appartient : elle restera si le pays change.',
  }
}

/**
 * La mémoire de la surcharge, en une ligne.
 *
 * ⚠️ POURQUOI UN RÉSUMÉ, ALORS QUE CHAQUE CARTE DIT DÉJÀ SON ÉCART.
 *    Mesure du 10/12/2026 sur EN-NOUS : le bulletin d'avril avait un barème
 *    maison, signalé sur sa carte — mais il fallait dérouler la liste et lire
 *    onze messages pour le savoir. La conséquence chiffrée (10 202 F/mois,
 *    122 424 F/an par salarié) n'apparaissait nulle part.
 *    Un écran qui exige qu'on ouvre dix cartes pour comprendre un risque
 *    n'avertit pas : il documente.
 *
 * ⚠️ ON COMPTE LES TROIS ÉTATS SÉPARÉMENT, ON NE LES FOND PAS.
 *    « conforme » est une vérification faite ; « inconnu » est une
 *    vérification IMPOSSIBLE (aucune référence pays). Les additionner
 *    (« 9 règles vérifiées ») ferait passer une absence de contrôle pour un
 *    contrôle réussi — exactement le défaut qu'on corrige.
 *
 * @param {Array} lignes  les règles de l'entreprise
 * @param {Array} refPays les règles du modèle pays (peut être vide)
 * @param {{unite?:function}} [options] `unite(ligne)` → 'pourcent' | 'montant'
 * @returns {{total:number, conformes:number, ecarts:number, inconnus:number,
 *            aRegarder:boolean, phrase:string}}
 */
export function resumeEcarts(lignes = [], refPays = [], { unite = null } = {}) {
  const parCode = new Map()
  for (const r of refPays || []) {
    const cle = r?.contribution_code || r?.code || r?.bracket_order || r?.id
    if (cle !== undefined && cle !== null) parCode.set(String(cle), r)
  }

  let conformes = 0
  let ecarts = 0
  let inconnus = 0

  for (const ligne of lignes || []) {
    const cle = ligne?.contribution_code || ligne?.code || ligne?.bracket_order || ligne?.id
    const ref = parCode.get(String(cle)) || null
    const u = unite ? unite(ligne) : 'montant'
    const { niveau } = ecartEnClair(ligne, ref, { unite: u })
    if (niveau === 'conforme') conformes += 1
    else if (niveau === 'ecart') ecarts += 1
    else inconnus += 1
  }

  const total = conformes + ecarts + inconnus
  const morceaux = []
  if (ecarts > 0) morceaux.push(`${ecarts} règle${ecarts > 1 ? 's' : ''} s’écarte${ecarts > 1 ? 'nt' : ''} du pays`)
  if (inconnus > 0) morceaux.push(`${inconnus} sans référence pays`)
  if (conformes > 0) morceaux.push(`${conformes} conforme${conformes > 1 ? 's' : ''}`)

  return {
    total,
    conformes,
    ecarts,
    inconnus,
    //  ⚠️ `aRegarder` ne compte QUE les écarts : une règle sans référence
    //     pays n'est pas une faute de l'entreprise, c'est un manque du modèle.
    aRegarder: ecarts > 0,
    phrase: total === 0
      ? 'Aucune règle à comparer pour l’instant.'
      : (morceaux.length ? morceaux.join(' · ') + '.' : 'Aucune règle.'),
  }
}
