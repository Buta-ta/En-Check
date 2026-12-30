// src/lib/socleVersionne.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ LE SOCLE VERSIONNÉ — ce que la fiche pays dit, ce que la base enregistre
//
// LA QUESTION À LAQUELLE CE MODULE RÉPOND
//
//   Le fondateur a demandé : « mettre à jour le socle quand la loi évolue, en
//   superadmin, SANS toucher au code » (round 189). C'est fait — mais un socle
//   modifiable pose une question nouvelle, et c'est celle-ci :
//
//     quand `bj.js` dit 40 h et que la base dit 39 h, QUI A RAISON ?
//
//   Ni l'un ni l'autre, tant que personne ne le dit. Et le pire serait de
//   trancher en silence dans un sens ou dans l'autre : dans un cas on ignore
//   la loi mise à jour, dans l'autre on écrase le raisonnement qui la
//   justifie.
//
// ⚠️ LA POSITION RETENUE, ET ELLE NE CHANGERA PAS SANS DÉCISION
//
//   Le CODE reste la RÉFÉRENCE DE RAISONNEMENT :
//     `src/data/pays/bj.js` porte l'article, la preuve, ce que le texte NE dit
//     pas, les renvois (« art. 9 renvoie à la convention »). Cette matière ne
//     se met pas dans une colonne : c'est une phrase, une nuance, un aveu.
//
//   La BASE porte les VALEURS DATÉES et leur source :
//     c'est ce qui rend une modification possible sans redéploiement, et c'est
//     la seule forme sous laquelle « depuis le 1er janvier 2027, 39 h » a un
//     sens.
//
//   Ce module mesure l'ÉCART entre les deux, et ne le corrige jamais. Un écart
//   est une information : « la base a bougé, le code n'a pas suivi » — ou
//   l'inverse. C'est l'écran qui le dit, et c'est un humain qui tranche.
//
// ⚠️ CE QUE CE MODULE N'EST PAS
//   · il ne calcule aucune obligation : il LISTE ce qui a une valeur numérique ;
//   · il ne lit pas la base : ses entrées sont fournies par l'appelant, pour
//     qu'il soit testable sans Supabase ;
//   · il ne dit jamais qu'un écart est une erreur : il dit de quel côté il va.
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Toutes les règles NUMÉRIQUES d'une fiche pays, aplaties.
 *
 * ⚠️ POURQUOI SEULEMENT LES NOMBRES.
 *    « verbal_ou_ecrit », « hebdomadaire », une liste de mentions obligatoires :
 *    ces valeurs n'ont pas d'unité et ne se comparent pas par ordre. Les mettre
 *    dans une colonne `numeric` les dénaturerait — elles restent dans la fiche,
 *    où elles sont lisibles. Le socle versionné ne prétend pas tout porter.
 *
 * @param {Array} obligations  les obligations d'une fiche pays
 * @returns {Array<{domaine, cle, libelle, valeur, unite, article, sourceId, sourcesRegle, applicabilite}>}
 */
export function reglesNumeriques(obligations = []) {
  const sortie = []
  for (const obligation of Array.isArray(obligations) ? obligations : []) {
    const regles = obligation?.forme?.regles
    if (!Array.isArray(regles)) continue
    for (const regle of regles) {
      if (typeof regle?.valeur !== 'number' || !Number.isFinite(regle.valeur)) continue
      sortie.push({
        domaine: obligation.domaine,
        cle: regle.cle,
        libelle: regle.libelle || regle.cle,
        valeur: regle.valeur,
        unite: regle.unite ?? null,
        //  L'article tel qu'il est écrit dans la fiche (« art. 147 »). C'est
        //  lui qui sera confronté au socle, pas un numéro reconstitué.
        article: regle.article ?? null,
        // Les rattachements au niveau de la règle priment; les sources parentes
        // restent disponibles pour compatibilité, mais ne sont pas une preuve
        // automatique du fondement de chaque ligne.
        sourcesRegle: Array.isArray(regle.sourcesRegle) ? regle.sourcesRegle : [],
        applicabilite: regle.applicabilite ?? 'non_renseignee',
        noteRattachement: regle.noteRattachement ?? null,
        // Indicateur documentaire explicite, jamais un état juridique.
        statutAttribution: regle.statutAttribution ?? null,
        // Compatibilité uniquement : identifiant historique de la première
        // source parente. Ne pas l'interpréter comme fondement lorsque sourcesRegle
        // est vide; les nouveaux consommateurs doivent lire sourcesRegle.
        sourceId: Array.isArray(obligation.sources) ? (obligation.sources[0] ?? null) : null,
        //  Les sources de l'obligation entières, pour que l'écran puisse dire
        //  « cette valeur vient de tel texte » sans relire la fiche.
        sources: Array.isArray(obligation.sources) ? obligation.sources : [],
      })
    }
  }
  return sortie
}

/** Deux valeurs numériques sont-elles la même ? (tolérance : les flottants). */
function memeNombre(a, b) {
  const x = Number(a)
  const y = Number(b)
  if (!Number.isFinite(x) && !Number.isFinite(y)) return true
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false
  return Math.abs(x - y) < 1e-9
}

/**
 * L'écart entre ce que dit le code et ce que dit la base.
 *
 * Cinq états, et aucun ne se déguise en un autre :
 *   · `identique`  — même valeur : rien à signaler, et on le dit quand même ;
 *   · `code_seul`  — le code a la règle, la base ne l'a pas encore : à reprendre
 *                    en base (c'est le cas au premier jour d'un nouveau pays) ;
 *   · `base_seule` — la base a une valeur que la fiche ne connaît pas : soit une
 *                    règle a été AJOUTÉE en base, soit elle a été supprimée du
 *                    code. Le produit ne devine pas laquelle des deux ;
 *   · `divergent`  — même clé, valeurs différentes : quelqu'un doit trancher ;
 *   · `unite_differente` — même valeur, unités différentes : ce n'est pas un
 *                    écart de chiffre, c'est un écart de SENS. Le signaler
 *                    comme « identique » ferait passer 40 heures par semaine
 *                    pour 40 heures par mois.
 *
 * @param {object} options
 * @param {Array} options.duCode   sortie de `reglesNumeriques()`
 * @param {Array} options.deLaBase lignes de `encheck_socle_lignes` (ou équivalent)
 * @returns {{lignes: Array, resume: object}}
 */
export function comparerSocle({ duCode = [], deLaBase = [] } = {}) {
  const baseParCle = new Map()
  for (const ligne of Array.isArray(deLaBase) ? deLaBase : []) {
    //  Une ligne de base sans domaine ni clé ne désigne rien : on l'ignore
    //  plutôt que de la ranger sous une clé vide, où elle écraserait la vraie.
    if (!ligne?.domaine || !ligne?.cle) continue
    baseParCle.set(`${ligne.domaine}::${ligne.cle}`, ligne)
  }

  const lignes = []
  const vues = new Set()

  for (const regle of Array.isArray(duCode) ? duCode : []) {
    const id = `${regle.domaine}::${regle.cle}`
    if (vues.has(id)) continue
    vues.add(id)
    const enBase = baseParCle.get(id)

    if (!enBase) {
      lignes.push({ ...regle, etat: 'code_seul', valeurBase: null, uniteBase: null, sourceBase: null, joursDepuisLecture: null })
      continue
    }

    const uniteBase = enBase.unite ?? null
    const memeUnite = (regle.unite ?? null) === uniteBase
    const memeValeur = memeNombre(regle.valeur, enBase.valeur)

    let etat = 'identique'
    if (!memeUnite) etat = 'unite_differente'
    else if (!memeValeur) etat = 'divergent'

    lignes.push({
      ...regle,
      etat,
      valeurBase: enBase.valeur === null || enBase.valeur === undefined ? null : Number(enBase.valeur),
      uniteBase,
      sourceBase: enBase.source_reference ?? enBase.reference ?? null,
      regleIdBase: enBase.regleId ?? enBase.regle_id ?? null,
      sourcesRegleBase: Array.isArray(enBase.sources) ? enBase.sources : [],
      articleBase: enBase.article_cite ?? null,
      dateEffetBase: enBase.date_effet ?? null,
      joursDepuisLecture: Number.isInteger(enBase.jours_depuis_lecture) ? enBase.jours_depuis_lecture : null,
      versions: Number.isInteger(enBase.versions) ? enBase.versions : null,
    })
  }

  for (const [id, ligne] of baseParCle) {
    if (vues.has(id)) continue
    lignes.push({
      domaine: ligne.domaine,
      cle: ligne.cle,
      libelle: ligne.libelle || ligne.cle,
      valeur: null,
      unite: null,
      article: null,
      sourceId: null,
      regleIdBase: ligne.regleId ?? ligne.regle_id ?? null,
      sourcesRegleBase: Array.isArray(ligne.sources) ? ligne.sources : [],
      sources: [],
      etat: 'base_seule',
      valeurBase: ligne.valeur === null || ligne.valeur === undefined ? null : Number(ligne.valeur),
      uniteBase: ligne.unite ?? null,
      sourceBase: ligne.source_reference ?? null,
      articleBase: ligne.article_cite ?? null,
      dateEffetBase: ligne.date_effet ?? null,
      joursDepuisLecture: Number.isInteger(ligne.jours_depuis_lecture) ? ligne.jours_depuis_lecture : null,
      versions: Number.isInteger(ligne.versions) ? ligne.versions : null,
    })
  }

  //  Ordre stable : par domaine puis par clé. L'écran ne trie pas à sa manière,
  //  sinon deux écrans montreraient deux ordres pour la même donnée.
  lignes.sort((a, b) => (
    String(a.domaine).localeCompare(String(b.domaine))
    || String(a.cle).localeCompare(String(b.cle))
  ))

  const resume = { identique: 0, code_seul: 0, base_seule: 0, divergent: 0, unite_differente: 0 }
  for (const ligne of lignes) resume[ligne.etat] += 1
  resume.total = lignes.length
  //  « à reprendre » = tout ce qui n'est pas identique. C'est le seul chiffre
  //  qui doive alerter, et il ne confond pas un retard d'enregistrement avec
  //  une contradiction.
  resume.aReprendre = resume.total - resume.identique

  return { lignes, resume }
}

/** Les états, en mots. Jamais une couleur seule (C7). */
export const LIBELLE_ETAT = Object.freeze({
  identique: 'identique',
  code_seul: 'absente de la base',
  base_seule: 'absente de la fiche',
  divergent: 'valeurs différentes',
  unite_differente: 'unités différentes',
})

/**
 * L'âge de la preuve, en mots.
 *
 * ⚠️ AU-DELÀ DE DOUZE MOIS, ON LE DIT. Ce n'est pas une règle de droit : c'est
 *    la durée au-delà de laquelle une relecture annuelle n'a pas eu lieu. Aucun
 *    concurrent n'affiche ce chiffre ; nous pouvons le calculer, donc nous le
 *    devons — c'est plus honnête que de laisser croire qu'une règle est fraîche.
 *
 * @param {number|null} jours
 * @returns {{texte: string, ton: 'ok'|'attention'|'inconnu'}}
 */
export function ageDeLaPreuve(jours) {
  if (!Number.isInteger(jours) || jours < 0) {
    return { texte: 'date de lecture inconnue', ton: 'inconnu' }
  }
  if (jours < 31) return { texte: `relue il y a ${jours} j`, ton: 'ok' }
  const mois = Math.floor(jours / 30.44)
  if (jours <= 365) return { texte: `relue il y a ${mois} mois`, ton: 'ok' }
  const annees = Math.floor(jours / 365.25)
  const reste = Math.floor((jours - annees * 365.25) / 30.44)
  const duree = reste > 0 ? `${annees} an${annees > 1 ? 's' : ''} et ${reste} mois` : `${annees} an${annees > 1 ? 's' : ''}`
  return { texte: `non revérifiée depuis ${duree}`, ton: 'attention' }
}

/**
 * Ce qui empêche d'écrire une règle, dit AVANT l'aller-retour.
 *
 * ⚠️ MIROIR DES CONTRÔLES DE `encheck_socle_ecrire`, ET RIEN DE PLUS.
 *    Ces contrôles existent pour prévenir ; ils ne remplacent pas le serveur.
 *    Un navigateur peut mentir, Postgres non. Mais un écran qui laisse saisir
 *    puis renvoie « refusé » a fait perdre son temps à quelqu'un.
 *
 * @returns {{ok: boolean, manques: Array<{champ: string, texte: string}>}}
 */
export function verifierEcriture({ valeur, article, sourceId, motif, dateEffet } = {}) {
  const manques = []

  if (valeur === null || valeur === undefined || valeur === '') {
    manques.push({ champ: 'valeur', texte: 'La valeur est obligatoire. Laisser vide n’efface pas une règle : la version vide la supprimerait pour tout le monde.' })
  } else if (!Number.isFinite(Number(valeur))) {
    manques.push({ champ: 'valeur', texte: 'La valeur doit être un nombre. Une règle non numérique reste dans la fiche pays, elle ne se versionne pas ici.' })
  } else if (Number(valeur) <= 0) {
    manques.push({ champ: 'valeur', texte: 'Une valeur nulle ou négative ne règle rien.' })
  }

  if (!article || !String(article).trim()) {
    manques.push({ champ: 'article', texte: 'L’article est obligatoire : une valeur sans article n’est pas opposable.' })
  } else if (!/(article|art\.?)\s*\d/i.test(String(article))) {
    manques.push({ champ: 'article', texte: 'L’article doit nommer un article (par exemple « art. 147 »). « Voir le code » n’est pas une citation.' })
  }

  if (!sourceId) {
    manques.push({ champ: 'source', texte: 'Une règle sans source enregistrée ne peut pas être écrite.' })
  }

  if (!motif || String(motif).trim().length < 10) {
    manques.push({ champ: 'motif', texte: 'Le motif du changement est obligatoire (10 caractères au moins) : sans lui, une correction est indistinguable d’une faute de frappe.' })
  }

  if (!dateEffet) {
    manques.push({ champ: 'dateEffet', texte: 'La date d’effet est obligatoire : une règle sans date ne dit pas depuis quand elle s’applique.' })
  }

  return { ok: manques.length === 0, manques }
}

/**
 * La phrase qui dit ce qu'une écriture VA changer, avant qu'elle ait lieu.
 * Aucun chiffre inventé : si l'on ne sait pas, on le dit.
 */
export function phraseImpact({ regle, valeur, dateEffet } = {}) {
  if (!regle) return 'Nouvelle règle : rien ne s’appliquait avant elle.'
  const ancienne = regle.etat === 'code_seul' ? regle.valeur : (regle.valeurBase ?? regle.valeur)
  if (ancienne === null || ancienne === undefined) {
    return `Aucune valeur enregistrée pour l’instant. À partir du ${dateEffet}, ${valeur} ${regle.unite || ''}`.trim()
  }
  const avant = Number(ancienne)
  const apres = Number(valeur)
  if (Number.isFinite(avant) && Number.isFinite(apres) && avant === apres) {
    return `La valeur ne change pas (${avant} ${regle.unite || ''}). Seule la date d’effet et la trace changent.`.trim()
  }
  return `La valeur passe de ${ancienne} à ${valeur} ${regle.unite || ''}, à partir du ${dateEffet}.`
}
