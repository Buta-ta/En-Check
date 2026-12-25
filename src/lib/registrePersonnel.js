/**
 * LE REGISTRE DU PERSONNEL — ce qu'il contient, et ce qu'il refuse de taire
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CE FICHIER EXISTE
 * --------------------------
 * Le produit affiche des salariés partout ; il ne produisait aucun document
 * qui les recense. Un registre du personnel est la pièce qu'un inspecteur du
 * travail demande en premier : qui est employé, sous quel contrat, depuis
 * quand, sous quel numéro social.
 *
 * ⚠️ CE QUE CE MODULE REFUSE DE FAIRE — et c'est tout son intérêt
 *
 *   1. PRODUIRE UN REGISTRE SILENCIEUSEMENT INCOMPLET. Mesuré sur la base
 *      réelle : sur 6 salariés actifs d'EN-NOUS, 5 n'ont pas de numéro CNPS
 *      et 3 n'ont pas de type de contrat. Un registre imprimé sans le dire
 *      aurait l'air complet, et un contrôle manquerait justement ce qu'il
 *      cherche. Chaque manque est compté, nommé, et porté sur le document.
 *
 *   2. CONFONDRE UN TROU ET UNE VALEUR. Un numéro social absent n'est pas
 *      « aucun numéro » : c'est une donnée non saisie. Le registre écrit
 *      « non renseigné », jamais un tiret qui laisserait croire à un néant.
 *
 *   3. MASQUER LE CONTRAT LE PLUS COURANT. Les salariés sans type de contrat
 *      ne sont pas exclus : ils sortent, groupés dans « contrat non précisé ».
 *      Les exclure ferait un registre plus propre et plus faux.
 *
 * ⚠️ L'ORDRE N'EST PAS ALPHABÉTIQUE PAR CONFORT
 *    Un registre se tient par ancienneté : la première embauche ouvre le
 *    registre, la dernière le ferme. Les salariés sans date d'embauche sont
 *    placés en fin, et signalés — on ne devine pas une ancienneté.
 */

/** Le libellé d'un champ absent. Jamais un tiret : « non renseigné ». */
export const ABSENT = 'non renseigné'

/** Les colonnes du registre, dans l'ordre où elles s'impriment. */
export const COLONNES = Object.freeze([
  { cle: 'numero', titre: 'N°', largeur: 8 },
  { cle: 'nom', titre: 'Nom et prénom', largeur: 42 },
  { cle: 'matricule', titre: 'Matricule', largeur: 22 },
  { cle: 'emploi', titre: 'Emploi', largeur: 34 },
  { cle: 'contrat', titre: 'Contrat', largeur: 20 },
  { cle: 'embauche', titre: 'Embauche', largeur: 20 },
  { cle: 'fin_contrat', titre: 'Fin', largeur: 20 },
  { cle: 'cnps', titre: 'N° CNPS', largeur: 28 },
])

/** Une date AAAA-MM-JJ vers JJ/MM/AAAA, sans conversion de fuseau. */
export function dateLisible(valeur) {
  if (!valeur) return ABSENT
  const t = String(valeur).slice(0, 10)
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return ABSENT
  return `${m[3]}/${m[2]}/${m[1]}`
}

/**
 * Construit le registre.
 *
 * @param {Array<object>} salaries  Les lignes `employees`.
 * @param {{entreprise?:string, edite_le?:string, inclureInactifs?:boolean}} options
 * @returns {object}
 */
export function construireRegistre(salaries = [], options = {}) {
  const inclureInactifs = options.inclureInactifs === true

  const retenus = (salaries || []).filter(s => inclureInactifs || s?.is_active !== false)

  // ── Le tri : par embauche, la plus ancienne d'abord. ─────────────────────
  //    Une date absente n'est PAS placée en 1970 : elle va en fin, groupée.
  const avecDate = []
  const sansDate = []
  for (const s of retenus) {
    const d = s?.hire_date ? String(s.hire_date).slice(0, 10) : null
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) avecDate.push({ s, d })
    else sansDate.push(s)
  }
  avecDate.sort((a, b) => (a.d === b.d ? 0 : a.d < b.d ? -1 : 1))

  const ordonnes = [...avecDate.map(x => x.s), ...sansDate]

  // ── Les manques, comptés pendant la construction. ───────────────────────
  const manques = {
    cnps: [],
    contrat: [],
    embauche: [],
    emploi: [],
  }

  const lignes = ordonnes.map((s, i) => {
    const nom = [s.last_name, s.first_name].filter(Boolean).join(' ').trim() || ABSENT
    const contrat = s.contract_type ? String(s.contract_type) : null
    const cnps = s.cnps_number ? String(s.cnps_number) : null
    const embauche = s.hire_date ? String(s.hire_date).slice(0, 10) : null
    const emploi = s.position ? String(s.position) : null

    if (!cnps) manques.cnps.push(nom)
    if (!contrat) manques.contrat.push(nom)
    if (!embauche) manques.embauche.push(nom)
    if (!emploi) manques.emploi.push(nom)

    return {
      numero: i + 1,
      _id: s.id,
      nom,
      matricule: s.matricule || ABSENT,
      emploi: emploi || ABSENT,
      contrat: contrat || ABSENT,
      embauche: dateLisible(embauche),
      fin_contrat: s.contract_end_date ? dateLisible(s.contract_end_date) : '—',
      cnps: cnps || ABSENT,
      // De quoi vérifier sans relire la fiche :
      _manque_cnps: !cnps,
      _manque_contrat: !contrat,
      _manque_embauche: !embauche,
    }
  })

  // ── Répartition par contrat, sur TOUT l'effectif (trous compris). ───────
  const parContrat = {}
  for (const l of lignes) {
    const cle = l.contrat
    parContrat[cle] = (parContrat[cle] || 0) + 1
  }

  const total = lignes.length
  const complet = manques.cnps.length === 0
    && manques.contrat.length === 0
    && manques.embauche.length === 0

  return {
    entreprise: options.entreprise || null,
    edite_le: options.edite_le || null,
    inclureInactifs,
    lignes,
    parContrat,
    totaux: {
      effectif: total,
      // ⚠️ Ce ne sont pas des erreurs bloquantes : ce sont des saisies à faire.
      sans_cnps: manques.cnps.length,
      sans_contrat: manques.contrat.length,
      sans_embauche: manques.embauche.length,
      sans_emploi: manques.emploi.length,
    },
    manques,
    /** `complet` dit seulement « toutes les cases sont remplies ». */
    complet,
    /** Peut-on imprimer ? Oui — mais jamais sans les avertissements. */
    imprimable: total > 0,
  }
}

/**
 * Les avertissements portés SUR le document. Aucun n'est décoratif :
 * chacun nomme les personnes concernées, parce qu'un registre sert à agir.
 */
export function avertissementsRegistre(registre) {
  const liste = []
  const n = (x) => `${x.length} salarié(s)`

  if (registre.totaux.sans_cnps > 0) {
    liste.push({
      gravite: 'manquant',
      texte:
        `${n(registre.manques.cnps)} sans numéro de sécurité sociale (CNPS/CNSS) : `
        + `${registre.manques.cnps.join(', ')}. `
        + 'Un registre sans numéro social ne permet pas de vérifier l\'affiliation.',
    })
  }

  if (registre.totaux.sans_contrat > 0) {
    liste.push({
      gravite: 'manquant',
      texte:
        `${n(registre.manques.contrat)} sans type de contrat : `
        + `${registre.manques.contrat.join(', ')}. `
        + 'Le contrat est la première mention que contrôle un inspecteur du travail.',
    })
  }

  if (registre.totaux.sans_embauche > 0) {
    liste.push({
      gravite: 'manquant',
      texte:
        `${n(registre.manques.embauche)} sans date d'embauche : `
        + `${registre.manques.embauche.join(', ')}. `
        + 'Sans date, l\'ancienneté — donc l\'ordre du registre — n\'est pas établie.',
    })
  }

  if (!registre.imprimable) {
    liste.push({
      gravite: 'aucun',
      texte: 'Aucun salarié à recenser : il n\'y a pas de registre à imprimer.',
    })
  }

  return liste
}
