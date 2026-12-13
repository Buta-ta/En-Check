/**
 * LE MOTEUR D'OBLIGATIONS — ce qui consomme une fiche pays
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ CE FICHIER NE CONNAÎT AUCUN PAYS.
 *
 *   Il ne contient aucun code pays, aucun numéro de loi, aucun nom d'organisme.
 *   Il reçoit
 *   une fiche pays et applique les règles du socle. C'est ce qui permet à un
 *   pays d'avoir « sa propre forme » sans toucher au moteur.
 *
 *   Le test `architecturePays.test.js` vérifie cette absence par lecture du
 *   source : un code pays dans ce fichier ferait échouer la suite.
 *
 * ⚠️ CE QU'IL FAIT, ET CE QU'IL REFUSE DE FAIRE
 *
 *   Il sait :
 *     · dire si une obligation d'un pays est utilisable, et sinon pourquoi ;
 *     · construire un gabarit de déclaration À PARTIR DE LA FORME DÉCLARÉE
 *       PAR LE PAYS — pas à partir d'un format supposé ;
 *     · calculer une échéance à partir du délai et de son déclencheur ;
 *     · produire un état de couverture honnête pour un pays.
 *
 *   Il ne sait pas :
 *     · inventer une forme quand le pays n'en déclare pas ;
 *     · calculer un délai quand le pays n'en déclare pas ;
 *     · rendre une obligation opposable quand aucun texte n'a été lu.
 */

import {
  PREUVE, NATURE, ETAT_PAYS, FORME_DECLARATION,
  delaiEnHeures, sourceFondeRegle, obligationOpposable,
  validerFichePays, domainesManquants, DOMAINES_OBLIGATION,
  DECLENCHEUR, TYPES_CHAMP,
} from './socleJuridique'

// ═══════════════════════════════════════════════════════════════════════════
// 1. L'ÉTAT D'UNE OBLIGATION
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Peut-on contrôler cette obligation ? Et si non, que dire à l'utilisateur ?
 *
 * ⚠️ Le message n'est jamais « non disponible ». Il nomme la raison exacte,
 *    parce qu'un refus muet ressemble à un bug.
 */
export function etatObligation(obligation, sourcesResolues = []) {
  if (!obligation) {
    return {
      utilisable: false,
      motif: "Aucune obligation déclarée pour ce domaine dans ce pays.",
    }
  }

  const verdict = obligationOpposable({ ...obligation, sources: sourcesResolues })
  if (verdict.ok) {
    return {
      utilisable: true,
      etat: obligation.etat,
      sources: verdict.sources_utilisables,
    }
  }

  return {
    utilisable: false,
    etat: obligation.etat || ETAT_PAYS.INCONNU,
    motif: verdict.motif,
    /** Ce qu'il faut faire pour que ça le devienne — actionnable. */
    a_faire: sourcesResolues.length === 0
      ? ['Trouver le texte applicable et le LIRE.']
      : sourcesResolues.map(s => `Lire « ${s.reference} » (niveau actuel : ${s.preuve}).`),
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 2. LE GABARIT DE DÉCLARATION — construit À PARTIR DE LA FORME DU PAYS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Le gabarit d'une déclaration périodique, tel que LE PAYS le déclare.
 *
 * ⚠️ FONCTION CENTRALE DE L'ARCHITECTURE.
 *
 *   L'ancienne version (`declarationNominativeCnss.js`) avait les 5 + 13
 *   colonnes écrites dans le code. C'était un moule béninois déguisé en moteur.
 *
 *   Ici, le moteur ne sait pas combien il y a de colonnes. Il lit `forme.entete`
 *   et `forme.lignes`, et les rend. Si le pays déclare un FORMULAIRE de 8 champs
 *   nommés, cette fonction les rend aussi. Si le pays n'a pas de forme, elle le
 *   DIT au lieu d'inventer.
 *
 * @returns {{ok:boolean, gabarit?:object, motif?:string, a_faire?:string[]}}
 */
export function gabaritDeclaration(obligation, sourcesResolues = []) {
  const etat = etatObligation(obligation, sourcesResolues)
  if (!etat.utilisable) {
    return {
      ok: false,
      motif: etat.motif,
      a_faire: etat.a_faire,
    }
  }

  const forme = obligation.forme
  if (!forme) {
    return {
      ok: false,
      motif:
        `Le pays déclare « ${obligation.libelle} » mais n'en déclare PAS LA FORME. `
        + 'Aucun gabarit ne peut être produit : le format est une donnée du pays, '
        + 'et il n\'a pas été établi.',
      a_faire: ['Établir la forme de la déclaration : colonnes, champs, ordre, support.'],
    }
  }
  if (!Object.values(FORME_DECLARATION).includes(forme.type)) {
    return { ok: false, motif: `Forme de type inconnu : « ${forme.type} ».` }
  }

  // Un document libre n'a pas de gabarit de colonnes : on rend sa structure.
  if (forme.type === FORME_DECLARATION.DOCUMENT_LIBRE) {
    return {
      ok: true,
      gabarit: {
        type: FORME_DECLARATION.DOCUMENT_LIBRE,
        champs: forme.champs || [],
        mentions: forme.mentions || [],
        fascicules: forme.fascicules || [],
        officiel_non_lu: forme.officiel_non_lu === true,
      },
    }
  }

  // Un fichier tabulaire : deux blocs de colonnes, tels que déclarés.
  if (forme.type === FORME_DECLARATION.FICHIER_TABULAIRE) {
    const entete = Array.isArray(forme.entete) ? forme.entete : []
    const lignes = Array.isArray(forme.lignes) ? forme.lignes : []
    if (entete.length === 0 || lignes.length === 0) {
      return {
        ok: false,
        motif: 'La forme déclare un fichier tabulaire sans colonnes d\'en-tête ou sans colonnes de ligne.',
      }
    }
    return {
      ok: true,
      gabarit: {
        type: FORME_DECLARATION.FICHIER_TABULAIRE,
        separateur: forme.separateur || ';',
        entete,
        lignes,
        variantes: forme.variantes || [],
        /** ⚠️ Le nombre de colonnes est une CONSÉQUENCE, jamais une constante. */
        nombre_colonnes_entete: entete.length,
        nombre_colonnes_ligne: lignes.length,
      },
    }
  }

  // Un formulaire : des champs nommés.
  return {
    ok: true,
    gabarit: {
      type: FORME_DECLARATION.FORMULAIRE,
      champs: forme.champs || [],
    },
  }
}

/**
 * Le nombre de colonnes d'une déclaration, pour N'IMPORTE QUEL pays.
 *
 * ⚠️ Cette fonction remplace le « 5 + 13 » codé en dur du round 152. Elle ne
 *    sait pas combien de colonnes a un pays : elle le lit.
 */
export function dimensionsDeclaration(obligation, sourcesResolues = []) {
  const g = gabaritDeclaration(obligation, sourcesResolues)
  if (!g.ok) return { ok: false, motif: g.motif }
  if (g.gabarit.type !== FORME_DECLARATION.FICHIER_TABULAIRE) {
    return { ok: true, type: g.gabarit.type, champs: (g.gabarit.champs || []).length }
  }
  return {
    ok: true,
    type: FORME_DECLARATION.FICHIER_TABULAIRE,
    entete: g.gabarit.nombre_colonnes_entete,
    lignes: g.gabarit.nombre_colonnes_ligne,
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 3. L'ÉCHÉANCE — à partir du délai ET de son déclencheur
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Calcule une échéance.
 *
 * ⚠️ TROIS REFUS EXPLICITES, et chacun correspond à une erreur réelle :
 *
 *   1. Pas de délai déclaré → on ne calcule pas. Recopier le délai d'un autre
 *      pays est l'erreur la plus tentante et la plus grave.
 *   2. Pas de déclencheur → on ne calcule pas. « 48 heures » sans dire à
 *      partir de quoi ne veut rien dire.
 *   3. Un délai en mois → on ne le convertit pas en heures. Un mois calendaire
 *      n'est pas 30 jours, et les confondre décale une échéance.
 *
 * @param {object} obligation
 * @param {string} instantDeclencheur  l'instant ISO du déclencheur (ex. information de l'employeur)
 * @returns {object}
 */
export function calculerEcheance(obligation, instantDeclencheur) {
  const delai = obligation?.delai
  if (!delai) {
    return {
      calculable: false,
      motif:
        'Aucun délai n\'est déclaré pour ce pays. Ce n\'est pas un oubli : un délai '
        + 'recopié d\'un autre pays aurait l\'air d\'une règle sans en être une.',
    }
  }
  if (!delai.depuis || delai.depuis === DECLENCHEUR.SANS_OBJET) {
    return {
      calculable: false,
      motif: 'Le délai n\'a pas de déclencheur : « combien de temps » à partir de quoi ?',
    }
  }
  if (!instantDeclencheur) {
    return {
      calculable: false,
      motif: `Le déclencheur (${delai.depuis}) n'est pas renseigné : aucun délai ne peut être établi.`,
    }
  }

  const depart = instant(instantDeclencheur)
  if (depart === null) {
    return { calculable: false, motif: `Date de déclenchement illisible : « ${instantDeclencheur} ».` }
  }

  const heures = delaiEnHeures(delai)
  if (heures !== null) {
    return {
      calculable: true,
      unite: 'heures',
      valeur: heures,
      echeance: new Date(depart + heures * 3600000).toISOString(),
      depuis: delai.depuis,
      urgent: true,
    }
  }

  // Mois / années : on ne convertit pas. On avance le calendrier, ce qui est
  // exact contrairement à une multiplication par 30.
  if (delai.unite === 'mois' || delai.unite === 'annees') {
    const d = new Date(depart)
    const n = delai.valeur * (delai.unite === 'annees' ? 12 : 1)
    d.setMonth(d.getMonth() + n)
    return {
      calculable: true,
      unite: delai.unite,
      valeur: delai.valeur,
      echeance: d.toISOString(),
      depuis: delai.depuis,
      urgent: false,
    }
  }

  return { calculable: false, motif: `Unité de délai non gérée : « ${delai.unite} ».` }
}

/** Date/heure ISO → millisecondes locales, sans conversion de fuseau. */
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

// ═══════════════════════════════════════════════════════════════════════════
// 4. L'ÉTAT DE COUVERTURE D'UN PAYS — le tableau de bord honnête
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Ce que le produit peut faire, et ne peut pas faire, pour un pays.
 *
 * ⚠️ C'est la fonction qui répond à « où en est le Congo ? » sans flatterie.
 *    Elle ne dit pas « 4 domaines sur 10 ». Elle dit, pour chacun, ce qui
 *    manque et pourquoi.
 */
export function couverturePays(fiche, resolveurSources) {
  if (!fiche) {
    return {
      pays: null,
      utilisable: false,
      motif: 'Aucune fiche pour ce pays : on ignore même quelles règles y existent.',
    }
  }

  const validation = validerFichePays(fiche)
  const obligations = fiche.obligations || []

  const detail = obligations.map(o => {
    const sources = (o.sources || [])
      .map(c => resolveurSources(fiche.pays, c))
      .filter(Boolean)
    const etat = etatObligation(o, sources)
    return {
      domaine: o.domaine,
      libelle: o.libelle,
      etat: o.etat || ETAT_PAYS.INCONNU,
      utilisable: etat.utilisable,
      sources_lues: sources.filter(s => sourceFondeRegle(s).ok).length,
      sources_total: sources.length,
      motif: etat.utilisable ? null : etat.motif,
      forme_declaree: Boolean(o.forme),
    }
  })

  const utilisables = detail.filter(d => d.utilisable)
  const avecForme = detail.filter(d => d.forme_declaree)

  return {
    pays: fiche.pays,
    nom: fiche.nom,
    devise: fiche.devise,
    fiche_valide: validation.ok,
    defauts_fiche: validation.manques,
    domaines_manquants: domainesManquants(fiche),
    total_domaines: DOMAINES_OBLIGATION.length,
    detail,
    totaux: {
      obligations: detail.length,
      utilisables: utilisables.length,
      avec_forme: avecForme.length,
      sans_texte_lu: detail.filter(d => d.sources_lues === 0).length,
    },
    /**
     * ⚠️ Le verdict est franc. Un pays sans obligation utilisable ne doit pas
     *    pouvoir être présenté comme « configuré ».
     */
    verdict:
      utilisables.length === 0
        ? 'INUTILISABLE — aucun texte lu. Aucun contrôle, aucun calcul, aucune déclaration.'
        : `${utilisables.length} obligation(s) sur ${detail.length} applicable(s).`,
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 5. LE DIFFÉRENTIEL ENTRE DEUX PAYS — ce que l'architecture doit révéler
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Ce que deux pays ont en commun, et ce qui les distingue.
 *
 * ⚠️ C'est la fonction qui prouve que l'architecture tient : elle doit pouvoir
 *    dire « ces deux pays n'ont RIEN en commun » sans que rien ne casse. Si un
 *    jour elle rend « mêmes champs » pour deux pays que tout oppose, c'est le
 *    signe qu'un moule s'est réintroduit quelque part.
 */
export function comparerPays(ficheA, ficheB) {
  if (!ficheA || !ficheB) return null

  const parDomaine = {}
  for (const d of DOMAINES_OBLIGATION) {
    const a = (ficheA.obligations || []).find(o => o.domaine === d) || null
    const b = (ficheB.obligations || []).find(o => o.domaine === d) || null
    if (!a && !b) continue
    parDomaine[d] = {
      [ficheA.pays]: a ? { libelle: a.libelle, etat: a.etat, a_une_forme: Boolean(a.forme) } : null,
      [ficheB.pays]: b ? { libelle: b.libelle, etat: b.etat, a_une_forme: Boolean(b.forme) } : null,
      /**
       * ⚠️ « Même forme » se juge sur le NOMBRE de champs déclarés, pas sur
       *    leur identité. Deux pays peuvent tous deux avoir 8 champs et rien
       *    en commun ; le dire est plus utile que de comparer des noms.
       */
      meme_forme: Boolean(
        a?.forme && b?.forme
        && dimensionForme(a.forme) === dimensionForme(b.forme)
        && dimensionForme(a.forme) !== null,
      ),
    }
  }

  return {
    [ficheA.pays]: ficheA.nom,
    [ficheB.pays]: ficheB.nom,
    par_domaine: parDomaine,
    domaines_communs: Object.values(parDomaine).filter(x => x[ficheA.pays] && x[ficheB.pays]).length,
    formes_semblables: Object.values(parDomaine).filter(x => x.meme_forme).length,
  }
}

/** Le nombre de champs d'une forme, quel que soit son type. */
function dimensionForme(forme) {
  if (!forme) return null
  if (Array.isArray(forme.lignes) && forme.lignes.length > 0) return forme.lignes.length
  if (Array.isArray(forme.champs) && forme.champs.length > 0) return forme.champs.length
  if (Array.isArray(forme.mentions) && forme.mentions.length > 0) return forme.mentions.length
  if (Array.isArray(forme.fascicules) && forme.fascicules.length > 0) return forme.fascicules.length
  return null
}

// ═══════════════════════════════════════════════════════════════════════════
// 6. LE CATALOGUE DES TYPES — pour construire un formulaire sans connaître le pays
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Les types de champ qu'un formulaire de déclaration peut demander.
 *
 * ⚠️ L'interface peut ainsi dessiner N'IMPORTE QUELLE déclaration de N'IMPORTE
 *    QUEL pays sans une seule ligne spécifique : elle itère sur les champs
 *    déclarés et lit leur `type`.
 */
export const RENDU_PAR_TYPE = Object.freeze({
  [TYPES_CHAMP.TEXTE]: 'champ-texte',
  [TYPES_CHAMP.NOMBRE]: 'champ-nombre',
  [TYPES_CHAMP.MONTANT]: 'champ-montant',
  [TYPES_CHAMP.DATE]: 'champ-date',
  [TYPES_CHAMP.DATE_HEURE]: 'champ-date-heure',
  [TYPES_CHAMP.CHOIX]: 'champ-liste',
  [TYPES_CHAMP.BOOLEEN]: 'champ-case',
})

/** Vrai si un champ doit être signalé comme manquant quand il est vide. */
export function champObligatoire(champ) {
  return champ?.requis === true
}

/** Les champs d'une forme qui ne sont pas `requis` — donc à ne PAS signaler. */
export function champsFacultatifs(forme) {
  const listes = [forme?.champs, forme?.lignes, forme?.entete].filter(Array.isArray)
  return listes.flat().filter(c => c?.requis === false)
}

/**
 * Les natures de source qu'un pays peut invoquer, avec leur portée.
 * Réexporté pour que l'interface n'ait pas à importer le socle directement.
 */
export const NATURES_SOURCE = NATURE
export const PREUVES = PREUVE

// ═══════════════════════════════════════════════════════════════════════════
// 7. CONSTRUIRE UNE DÉCLARATION — sans connaître le pays
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Les sources de données auxquelles une colonne peut renvoyer.
 *
 * ⚠️ CE SONT DES ADRESSES GÉNÉRIQUES, PAS DES COLONNES BÉNINOISES. Une fiche
 *    écrit `source: 'salarie.cnps_number'` ; elle pourrait écrire
 *    `'salarie.numero_affiliation'` dans un autre pays. Le moteur ne fait que
 *    résoudre l'un ou l'autre contre l'objet qu'on lui passe.
 *
 *    `null` signifie « le pays déclare cette colonne mais En-Check n'a pas la
 *    donnée » — et c'est une information utile, pas une erreur : elle dit à
 *    l'utilisateur qu'il devra remplir à la main.
 */
export const SOURCES_DONNEES = Object.freeze([
  'employeur.cnss_employer_number',
  'employeur.nom',
  'periode.mois',
  'periode.annee',
  'calcule.nombre_lignes',
  'calcule.somme_brut',
  'calcule.ordre',
  'variante.quantite',
  'salarie.cnps_number',
  'salarie.matricule',
  'salarie.last_name',
  'salarie.first_name',
  'salarie.hire_date',
  'salarie.contract_end_date',
  'salarie.position',
  'salarie.professional_category',
  'bulletin.gross_salary',
  'bulletin.bonuses_total',
  'bulletin.worked_days',
  'bulletin.worked_hours',
  'bulletin.rappel_salaire',
])

const lireChemin = (objet, chemin) => {
  if (!objet || !chemin) return undefined
  return chemin.split('.').reduce((acc, k) => (acc == null ? undefined : acc[k]), objet)
}

/**
 * Construit une déclaration périodique à partir de la FORME DÉCLARÉE PAR LE PAYS.
 *
 * ⚠️ L'ANCIENNE FONCTION (`construireDeclarationCnss`) avait les 5 + 13 colonnes
 *    écrites dans le code. Elle ne pouvait produire qu'un fichier béninois.
 *    Celle-ci ne sait pas combien il y a de colonnes : elle itère.
 *
 * ⚠️ TROIS RÈGLES QUI NE DÉPENDENT PAS DU PAYS, et qui sont la raison d'être
 *    de cette fonction :
 *
 *      1. UNE VALEUR ABSENTE RESTE VIDE. Jamais zéro. Un zéro est une
 *         déclaration ; un vide dit « je ne sais pas ».
 *      2. UNE COLONNE REQUISE VIDE REND LE FICHIER NON DÉPOSABLE. Elle est
 *         nommée. Déposer un fichier incomplet, c'est le faire rejeter — ou
 *         pire, le faire accepter avec de fausses données.
 *      3. UNE MASSE SALARIALE PARTIELLE EST MARQUÉE PARTIELLE. Un total
 *         incomplet qui a l'air complet est le pire des deux.
 *
 * @param {object} fiche        la fiche pays (pour ses variantes et destinataires)
 * @param {object} obligation   l'obligation de domaine `declaration_sociale`
 * @param {object} donnees      { employeur, periode, salaries, bulletins, cotisations, variante }
 * @param {Array}  sourcesResolues
 */
export function construireDeclaration(fiche, obligation, donnees = {}, sourcesResolues = []) {
  const g = gabaritDeclaration(obligation, sourcesResolues)
  if (!g.ok) {
    return { ok: false, motif: g.motif, a_faire: g.a_faire }
  }
  if (g.gabarit.type !== FORME_DECLARATION.FICHIER_TABULAIRE) {
    return {
      ok: false,
      motif:
        `La forme déclarée par le pays est « ${g.gabarit.type} ». `
        + 'Ce moteur ne construit que les fichiers tabulaires : les autres formes '
        + 'se remplissent à l\'écran, pas par export.',
    }
  }

  const {
    employeur = {}, periode = {}, salaries = [], bulletins = [],
    cotisations = [], variante = null,
  } = donnees

  // La variante : si le pays en déclare, elle détermine la source de la quantité.
  const variantes = g.gabarit.variantes || []
  const varianteChoisie = variante
    ? variantes.find(v => v.cle === variante) || null
    : (variantes[0] || null)

  if (variantes.length > 0 && !varianteChoisie) {
    return {
      ok: false,
      motif:
        `Le pays déclare ${variantes.length} variantes de déclaration `
        + `(${variantes.map(v => v.cle).join(', ')}) : il faut en choisir une.`,
    }
  }

  const parId = new Map((salaries || []).map(s => [s.id, s]))
  const manques = []
  let masse = 0
  let masseIncomplete = false

  const lignes = []
  for (const b of bulletins || []) {
    if (b?.is_deleted) continue
    const salarie = parId.get(b.employee_id) || {}

    const contexte = {
      employeur,
      periode,
      salarie,
      bulletin: b,
      variante: {
        quantite: varianteChoisie
          ? lireChemin({ bulletin: b }, varianteChoisie.source_quantite)
          : undefined,
      },
      calcule: {
        nombre_lignes: 0, // rempli après la boucle
        somme_brut: 0,
        ordre: lignes.length + 1,
      },
    }

    const ligne = {}
    for (const colonne of g.gabarit.lignes) {
      ligne[colonne.cle] = valeurColonne(colonne, contexte)

      // Règle 2 : une colonne REQUISE vide est un manque nommé.
      if (colonne.requis && estVide(ligne[colonne.cle])) {
        manques.push({
          colonne: colonne.colonne,
          cle: colonne.cle,
          libelle: colonne.libelle,
          salarie: `${salarie.last_name || ''} ${salarie.first_name || ''}`.trim()
            || b.employee_id,
        })
      }
    }

    // Règle 3 : le brut participe à la masse — ou la rend incomplète.
    const brutBrut = b.gross_salary
    if (brutBrut === null || brutBrut === undefined || brutBrut === '') {
      masseIncomplete = true
    } else {
      masse += Number(brutBrut)
    }

    lignes.push(ligne)
  }

  // L'en-tête, colonne par colonne, avec les valeurs calculées maintenant connues.
  const contexteEntete = {
    employeur,
    periode,
    calcule: {
      nombre_lignes: lignes.length,
      somme_brut: masse,
    },
  }
  const entete = {}
  const manquesEntete = []
  for (const colonne of g.gabarit.entete) {
    entete[colonne.cle] = valeurColonne(colonne, contexteEntete)
    if (colonne.requis && estVide(entete[colonne.cle])) {
      manquesEntete.push({ colonne: colonne.colonne, cle: colonne.cle, libelle: colonne.libelle })
    }
  }

  // ⚠️ Les destinataires viennent de la fiche, pas du moteur.
  const destinataires = obligation.destinataires || []

  const alertes = []
  for (const m of manquesEntete) {
    alertes.push({
      gravite: 'bloquant',
      texte: `Colonne ${m.colonne} (« ${m.libelle} ») vide : le fichier ne peut pas être déposé.`,
    })
  }
  if (manques.length > 0) {
    const noms = [...new Set(manques.map(m => m.salarie))]
    alertes.push({
      gravite: 'bloquant',
      texte:
        `${manques.length} valeur(s) requise(s) manquante(s) sur ${noms.length} salarié(s) : `
        + `${noms.join(', ')}. Les cellules restent VIDES — un zéro serait une fausse déclaration.`,
      manques,
    })
  }
  if (masseIncomplete) {
    alertes.push({
      gravite: 'bloquant',
      texte:
        'Au moins un bulletin n\'a pas de salaire brut : la masse déclarée serait '
        + 'inférieure à la réalité. Le total est marqué INCOMPLET.',
    })
  }

  return {
    ok: true,
    pays: fiche?.pays || null,
    source_libelle: obligation.libelle,
    variante: varianteChoisie?.cle || null,
    devise: fiche?.devise || null,
    entete,
    lignes,
    destinataires,
    /** Les colonnes telles qu'elles ont servi — pour que l'export les connaisse. */
    colonnes: {
      entete: g.gabarit.entete,
      lignes: g.gabarit.lignes,
      separateur: g.gabarit.separateur,
    },
    totaux: {
      travailleurs: lignes.length,
      manques: manques.length,
      masse_declaree: masse,
      masse_incomplete: masseIncomplete,
    },
    /**
     * ⚠️ `deposable` est faux dès qu'un manque REQUIS existe. Ce n'est pas une
     *    politesse : un fichier incomplet est rejeté par l'organisme, ou accepté
     *    avec de fausses données. Les deux sont pires qu'un refus d'exporter.
     */
    deposable: alertes.every(a => a.gravite !== 'bloquant'),
    alertes,
    /** Contrôle d'écart de taux — générique, la fiche fournit les branches. */
    ecart_taux: ecartBranches(obligation, cotisations),
  }
}

/** La valeur d'une colonne, résolue par son adresse déclarée. */
function valeurColonne(colonne, contexte) {
  if (colonne.source === null) return ''
  const brut = lireChemin(contexte, colonne.source)
  if (brut === undefined || brut === null) return ''

  switch (colonne.type) {
    case TYPES_CHAMP.MONTANT:
      return Number.isFinite(Number(brut)) ? Number(brut).toFixed(2) : ''
    case TYPES_CHAMP.DATE:
      return formatDate(brut)
    case TYPES_CHAMP.DATE_HEURE:
      return String(brut)
    case TYPES_CHAMP.NOMBRE:
      return Number.isFinite(Number(brut)) ? String(Number(brut)) : ''
    case TYPES_CHAMP.BOOLEEN:
      return brut === true ? 'oui' : 'non'
    default:
      return String(brut)
  }
}

const estVide = (v) => v === '' || v === null || v === undefined

/** AAAA-MM-JJ → JJ/MM/AAAA, sans conversion de fuseau. Le format se lit dans la fiche. */
function formatDate(valeur) {
  const t = String(valeur ?? '').slice(0, 10)
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ''
}

/**
 * Le contrôle d'écart de taux, à partir des BRANCHES DÉCLARÉES PAR LE PAYS.
 *
 * ⚠️ L'ancienne version comparait à `16,4 – 19,4 %` : une fourchette béninoise
 *    écrite en dur. Ici la fourchette est calculée depuis les branches de la
 *    fiche. Un pays sans branches ne produit aucun contrôle — et le dit.
 */
export function ecartBranches(obligation, cotisations = []) {
  const branches = obligation?.branches || []
  if (branches.length === 0) {
    return {
      saisi: false,
      motif:
        "Ce pays ne déclare aucune branche de cotisation : l'écart de taux ne peut "
        + "pas être calculé. Ce n'est pas une conformité, c'est une ignorance.",
    }
  }

  const actives = (cotisations || []).filter(c => c?.is_active !== false)
  if (actives.length === 0) {
    return {
      saisi: false,
      motif:
        "Aucune cotisation active dans l'entreprise : elle ne peut pas justifier "
        + 'ses versements.',
    }
  }

  const totalSalarie = actives.reduce((s, c) => s + Number(c.rate_employee || 0), 0)
  const totalEmployeur = actives.reduce((s, c) => s + Number(c.rate_employer || 0), 0)

  const attenduSalarie = branches.reduce((s, b) => s + Number(b.taux_salarie ?? 0), 0)
  const minEmployeur = branches.reduce(
    (s, b) => s + Number(b.taux_employeur ?? b.taux_employeur_min ?? 0), 0,
  )
  const maxEmployeur = branches.reduce(
    (s, b) => s + Number(b.taux_employeur ?? b.taux_employeur_max ?? 0), 0,
  )

  // ⚠️ Toutes les branches ne sont pas forcément constatées : si l'une d'elles
  //    n'a pas de preuve lue, le contrôle est présenté comme INDICATIF.
  const toutesProuvees = branches.every(b => PREUVE.LU === b.preuve || PREUVE.LU_PARTIELLEMENT === b.preuve)

  const dansFourchette = totalEmployeur >= minEmployeur - 0.01
    && totalEmployeur <= maxEmployeur + 0.01

  return {
    saisi: true,
    taux_salarie: Number(totalSalarie.toFixed(2)),
    taux_employeur: Number(totalEmployeur.toFixed(2)),
    fourchette_employeur: { min: Number(minEmployeur.toFixed(2)), max: Number(maxEmployeur.toFixed(2)) },
    taux_salarie_attendu: Number(attenduSalarie.toFixed(2)),
    employeur_dans_fourchette: dansFourchette,
    salarie_conforme: Math.abs(totalSalarie - attenduSalarie) < 0.01,
    indicatif: !toutesProuvees,
    branches,
    message: dansFourchette
      ? `Taux employeur ${totalEmployeur.toFixed(2)} % : dans la fourchette `
        + `(${minEmployeur.toFixed(2)} à ${maxEmployeur.toFixed(2)} %).`
        + (toutesProuvees ? '' : ' Contrôle INDICATIF : les taux ne sont pas adossés à un texte lu.')
      : `Taux employeur ${totalEmployeur.toFixed(2)} % : hors de la fourchette `
        + `(${minEmployeur.toFixed(2)} à ${maxEmployeur.toFixed(2)} %). `
        + "Ce n'est pas la preuve d'une erreur — le taux de certains risques dépend "
        + "de l'activité — mais l'assiette déclarée et le montant versé ne se "
        + 'correspondront pas.'
        //  ⚠️ L'avertissement doit dire lui aussi que la base n'est pas prouvée.
        //  Ne le mettre que sur le message rassurant serait le pire des deux.
        + (toutesProuvees ? '' : ' Contrôle INDICATIF : aucun décret fixant ces taux n\'a été lu.'),
  }
}

/**
 * Exporte une déclaration construite en CSV.
 *
 * ⚠️ Les en-têtes de colonnes sont ceux de la FICHE. Cette fonction ne connaît
 *    ni « Numéro de l'employeur » ni « Salaire brut du mois » : elle les lit.
 */
export function declarationVersCsv(declaration) {
  if (!declaration?.ok) return ''
  /*  ⚠️ UNE DÉCLARATION INCOMPLÈTE NE S'EXPORTE PAS — et le refus est ICI,
      pas dans l'écran.

      Le 24/10, l'écran refusait l'export d'une déclaration `deposable: false`,
      mais le moteur, lui, produisait quand même un CSV parfaitement formé.
      C'est la pire des configurations : la seule chose qui empêchait un
      fichier faux de partir était un `if` dans un composant React. Le premier
      appelant qui n'a pas ce `if` — un script, un test, un futur export PDF —
      dépose une déclaration incomplète, et l'organisme l'accepte.

      Le refus est donc au niveau du moteur : il rend une chaîne vide, et
      `motifExport` dit pourquoi. Un export vide est visible ; un export
      silencieusement faux ne l'est pas. */
  if (declaration.deposable === false) return ''
  const sep = declaration.colonnes?.separateur || ';'
  const echapper = (v) => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[;\n\r"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }

  const out = []
  out.push(declaration.colonnes.entete.map(c => echapper(c.libelle)).join(sep))
  out.push(declaration.colonnes.entete.map(c => echapper(declaration.entete[c.cle])).join(sep))
  out.push('')
  out.push(declaration.colonnes.lignes.map(c => echapper(c.libelle)).join(sep))
  for (const l of declaration.lignes) {
    out.push(declaration.colonnes.lignes.map(c => echapper(l[c.cle])).join(sep))
  }
  return out.join('\n')
}

/**
 * Pourquoi une déclaration ne peut pas être exportée — ou `null` si elle peut.
 *
 * ⚠️ L'écran affiche CE texte. Il ne le rédige pas : deux formulations
 *    différentes du même refus finissent toujours par diverger, et c'est la
 *    plus rassurante qui reste.
 */
export function motifExport(declaration) {
  if (!declaration?.ok) return declaration?.motif || 'Déclaration non construite.'
  if (declaration.deposable !== false) return null
  const bloquants = (declaration.alertes || []).filter(a => a.gravite === 'bloquant')
  return `${bloquants.length} point(s) bloquant(s) : un fichier partiel serait rejeté `
    + "par l'organisme, ou accepté avec de fausses données. "
    + 'Les cellules manquantes restent vides — un zéro serait une fausse déclaration.'
}
