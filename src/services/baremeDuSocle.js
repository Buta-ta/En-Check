// src/services/baremeDuSocle.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 191 — LE BARÈME QUI VIENT DU SOCLE, LU POUR DE VRAI
// ═══════════════════════════════════════════════════════════════════════════
//
// CE QUE CE SERVICE FAIT
//   Il lit `encheck_socle_lignes` (une RPC, une requête) et rend un barème
//   prêt à calculer, déjà confronté à la fiche pays par `baremeAvecSocle`.
//
// ⚠️ IL NE LÈVE JAMAIS. C'est une règle, pas une commodité.
//   Un calcul de paie ne doit pas s'arrêter parce qu'une RPC a répondu en
//   retard. Mais il ne doit pas non plus continuer en silence : le résultat
//   porte `lectureSocle: 'erreur'` et la phrase qui l'explique, et l'appelant
//   qui l'ignore le fait sciemment.
//
// ⚠️ ET LA LECTURE EST RÉSERVÉE AU SUPER-ADMINISTRATEUR.
//   `encheck_socle_lignes` lève `42501` pour tout autre rôle. Un
//   administrateur d'entreprise qui appellerait ce service recevrait donc un
//   échec systématique. Ce n'est pas un bug à contourner : c'est le socle qui
//   ne sait pas encore porter de règle d'entreprise (ni colonne
//   `entreprise_id`, ni politique de lecture). Le service le dit dans son
//   résultat au lieu de le masquer par un `try/catch` muet.
//
// ⚠️ LES SOURCES SONT CHARGÉES À PART, ET SANS ELLES RIEN NE SE FONDE.
//   `encheck_socle_lignes` rend `source_id` mais pas le détail de la source
//   (`preuve`, `abroge_par`). Sans ce détail, `sourceFondeRegle` refuserait
//   chaque valeur — ce qui est le comportement correct, mais rendrait le
//   branchement inutile. On lit donc les sources en une seconde requête.
//   Si CETTE lecture échoue, on ne suppose pas qu'elles sont bonnes : on
//   rend le barème de la fiche pays et on le dit.
// ═══════════════════════════════════════════════════════════════════════════

import { db } from '../lib/db'
import { baremeAvecSocle } from '../lib/baremeSocleBranche'
import { normaliserLignes } from './socleJuridique'

/**
 * Les sources du socle, par identifiant.
 *
 * On lit la table directement : la RLS `encheck_socle_sources_lecture` autorise
 * le super-administrateur, et son `grant select` existe (migration R1). Un
 * compte d'entreprise reçoit zéro ligne — ce qui rend `sourceFondeRegle`
 * négatif, et donc la valeur du socle inapplicable. C'est exactement le bon
 * comportement : on ne fonde pas une règle sur une source qu'on ne peut pas
 * lire.
 */
async function chargerSources() {
  const { data, error } = await db()
    .from('encheck_socle_sources')
    .select('id, cle, reference, preuve, lu_le')
  if (error) return { ok: false, motif: error.message || 'lecture des sources impossible', parId: new Map() }

  const parId = new Map()
  for (const s of data || []) {
    parId.set(s.id, {
      cle: s.cle,
      reference: s.reference,
      preuve: s.preuve,
      /*  ⚖️ ROUND 192 (R7) — LA DATE DE LECTURE EST GARDÉE, PAS JETÉE.
          ⚠️ Elle était lue (`lu_le` dans le select) puis abandonnée ici : le
             barème savait qu'une règle était fondée, jamais depuis quand sa
             source avait été vue pour la dernière fois. Un chiffre entré dans
             un calcul sans son âge est un chiffre qu'on croit frais.
          ⚠️ `null` quand la colonne est vide — et `null` n'est pas « zéro
             jour ». Une source sans date de lecture n'est pas une source
             relue ce matin : c'est une source dont on ignore l'âge. */
      lu_le: s.lu_le || null,
      //  ⚠️ Deux formes d'abrogation, et les deux comptent : un texte abrogé
      //     ne fonde rien (voir `sourceFondeRegle`).
      ...(s.abroge_par ? { abroge_par: s.abroge_par } : {}),
      ...(s.articles_remplaces ? { articles_remplaces: s.articles_remplaces } : {}),
    })
  }
  return { ok: true, parId }
}

/**
 * Le barème d'un pays, socle inclus.
 *
 * @param {object} options
 * @param {string} options.pays
 * @param {Array}  options.reglesPays      `reglesPays(pays, …)` déjà lu par l'appelant
 * @param {string} [options.date]          date d'effet (« YYYY-MM-DD »)
 * @returns {Promise<object>} le barème de `baremeAvecSocle`, jamais une levée
 */
export async function baremeDuSocle({ pays, reglesPays = [], date = null } = {}) {
  const repli = (motif) => baremeAvecSocle({
    pays,
    reglesPays,
    lectureSocle: 'erreur',
    motifLecture: motif,
  })

  if (!pays) return repli('aucun pays fourni')

  //  ── ① Les règles ───────────────────────────────────────────────────────
  let lignes = []
  try {
    const { data, error } = await db().rpc('encheck_socle_lignes_multi', {
      p_pays: pays,
      ...(date ? { p_date: date } : {}),
    })
    if (error) return repli(error.message || 'lecture du socle impossible')
    lignes = normaliserLignes(data)
  } catch (e) {
    return repli(e?.message || 'lecture du socle impossible')
  }

  //  ── ② Les sources ──────────────────────────────────────────────────────
  //  ⚠️ Un socle SANS source lue n'est pas un socle : c'est un brouillon.
  //     On ne peut donc pas se contenter de continuer sans elles.
  const sources = await chargerSources()
  if (!sources.ok) {
    return repli(`règles lues, mais ${sources.motif}`)
  }

  //  ── ③ La confrontation ─────────────────────────────────────────────────
  const socleParCle = {}
  const liensSourcesParCle = {}
  for (const ligne of lignes) {
    socleParCle[ligne.cle] = ligne
    // Links are emitted by the new RPC as JSON. Never reconstruct provenance
    // from the legacy single source_id field.
    liensSourcesParCle[ligne.cle] = (ligne.sources || []).map((link) => ({
      ...link,
      source: link.sourceId ? sources.parId.get(link.sourceId) || null : null,
    }))
  }

  const bareme = baremeAvecSocle({
    pays,
    reglesPays,
    socleParCle,
    liensSourcesParCle,
    lectureSocle: 'ok',
  })

  return {
    ...bareme,
    //  ⚠️ Le nombre de règles LUES n'est pas le nombre de règles UTILISÉES.
    //     Les deux chiffres ensemble disent si le socle est vide, muet, ou
    //     simplement en désaccord — trois situations différentes.
    reglesLues: lignes.length,
    sourcesLues: sources.parId.size,
    clePays: pays,
    date,
  }
}

export default baremeDuSocle
