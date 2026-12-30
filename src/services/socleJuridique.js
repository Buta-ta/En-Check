// src/services/socleJuridique.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ LE SOCLE JURIDIQUE — la porte du super-administrateur vers la loi versionnée
//
// CE QUE CE SERVICE EST
//   Un traducteur mince au-dessus de quatre RPC :
//     · `encheck_socle_lignes`         → toutes les règles en vigueur, datées ;
//     · `encheck_socle_a_la_date`      → une règle, à une date ;
//     · `encheck_socle_historique`     → la suite des décisions d'une clé ;
//     · `encheck_socle_ecrire`         → une NOUVELLE version, jamais une réécriture ;
//     · `encheck_socle_source_ecrire`  → une source, et sa date de lecture.
//
// CE QU'IL N'EST PAS — ET NE DOIT PAS DEVENIR
//   Il ne calcule aucune règle et ne décide rien du droit. La validation de la
//   preuve vit dans Postgres : c'est le seul endroit où un navigateur ne peut
//   pas la contourner. Ce fichier formate, valide tôt (pour un message clair)
//   et traduit les erreurs.
//
// ⚠️ RÉSERVÉ AU SUPER-ADMINISTRATEUR. Chaque RPC le vérifie côté serveur ;
//    ce service n'ajoute aucune sécurité, il n'en retire aucune.
// ═══════════════════════════════════════════════════════════════════════════

import { db } from '../lib/db'

/**
 * Les messages d'erreur de la base, traduits.
 *
 * ⚠️ ON NE REMPLACE JAMAIS LE MESSAGE PAR UN TEXTE GÉNÉRIQUE. Un refus qui dit
 *    « une erreur est survenue » oblige à rouvrir la console pour comprendre.
 *    Les fonctions SQL écrivent déjà en français : on les laisse parler, et on
 *    ne rajoute une phrase que pour les codes réseau.
 */
export function traduireErreur(error) {
  const brut = error?.message || ''
  if (error?.code === '23505' || /duplicate key value violates unique constraint/i.test(brut)) {
    return new Error('Une source avec cette clé existe déjà dans ce périmètre. Choisissez une clé distincte pour préserver l’historique.')
  }
  if (/reserve a un super-administrateur/i.test(brut)) {
    return new Error('Le socle juridique est réservé à un super-administrateur. Votre compte n’a pas ce rôle.')
  }
  if (/motif du changement est obligatoire/i.test(brut)) {
    return new Error('Le motif du changement est obligatoire (10 caractères au moins).')
  }
  if (/sans source enregistree/i.test(brut)) {
    return new Error('Une règle légale sans source enregistrée ne peut pas être écrite.')
  }
  if (/jamais ete lue/i.test(brut)) {
    return new Error('Cette source déclare n’avoir jamais été lue : une règle ne se fonde pas dessus.')
  }
  if (/doit nommer un article/i.test(brut)) {
    return new Error('L’article doit nommer un article (par exemple « art. 147 »).')
  }
  if (/ne peut pas reculer/i.test(brut)) {
    return new Error('La date de lecture d’une source ne peut pas reculer.')
  }
  if (brut) return new Error(brut)
  return new Error('La base n’a pas répondu. Réessayez dans un instant.')
}

/** Une ligne de `encheck_socle_lignes` → objet lisible. Pure. */
export function normaliserLigne(ligne = {}) {
  const nombre = (v) => (v === null || v === undefined || v === '' ? null : Number(v))
  return {
    regleId: ligne.regle_id ?? null,
    // Aliases consumed by the provenance editor in SocleJuridique.jsx.
    regleIdBase: ligne.regle_id ?? null,
    domaine: ligne.domaine ?? null,
    cle: ligne.cle ?? null,
    libelle: ligne.libelle || ligne.cle || '',
    valeur: nombre(ligne.valeur),
    unite: ligne.unite ?? null,
    article: ligne.article_cite ?? null,
    portee: ligne.portee ?? null,
    dateEffet: ligne.date_effet ?? null,
    sourceId: ligne.source_id ?? null,
    sourceReference: ligne.source_reference ?? null,
    sourcePreuve: ligne.source_preuve ?? null,
    sourceLuLe: ligne.source_lu_le ?? null,
    // All rule-level provenance links, including role and applicability. An empty
    // array is an explicit lack of qualified links, never an inherited source.
    sources: Array.isArray(ligne.sources) ? ligne.sources : [],
    sourcesRegleBase: Array.isArray(ligne.sources) ? ligne.sources : [],
    //  ⚠️ `null` N'EST PAS `0`. Une règle sans source n'a pas « zéro jour »
    //  d'ancienneté : elle a une ancienneté INCONNUE. Les confondre ferait
    //  afficher « relue ce matin » sur une règle que personne n'a jamais lue.
    joursDepuisLecture: Number.isInteger(ligne.jours_depuis_lecture) ? ligne.jours_depuis_lecture : null,
    versions: Number.isInteger(ligne.versions) ? ligne.versions : null,
  }
}

/** Un tableau de lignes → objets lisibles, triés par domaine puis clé. */
export function normaliserLignes(lignes = []) {
  return (Array.isArray(lignes) ? lignes : [])
    .map(normaliserLigne)
    .filter((l) => l.domaine && l.cle)
    .sort((a, b) => a.domaine.localeCompare(b.domaine) || a.cle.localeCompare(b.cle))
}

/** Sources existantes du pays, avec leurs UUID réels pour les sélecteurs d'écriture. */
export async function sources({ pays }) {
  if (!pays) throw new Error('Le pays est obligatoire pour charger ses sources.')
  const [national, supra] = await Promise.all([
    db().from('encheck_socle_sources').select('id, pays_code, cle, nature, reference, preuve, url, editeur, lu, ce_qui_manque, lu_le').eq('pays_code', pays).order('cle'),
    db().from('encheck_socle_sources').select('id, pays_code, cle, nature, reference, preuve, url, editeur, lu, ce_qui_manque, lu_le').is('pays_code', null).order('cle'),
  ])
  if (national.error) throw traduireErreur(national.error)
  if (supra.error) throw traduireErreur(supra.error)
  return [...(Array.isArray(national.data) ? national.data : []), ...(Array.isArray(supra.data) ? supra.data.filter((s) => s.nature === 'SUPRANATIONAL') : [])]
    .filter((source) => typeof source?.id === 'string' && source.id.length > 0)
}

/** Résout une clé lisible vers l’unique UUID du catalogue du pays, sans deviner. */
export async function resoudreSourceUuid({ pays, sourceKey }) {
  if (!pays || !sourceKey) return { ok: false, code: 'entree_incomplete', sourceId: null }
  let catalogue
  try {
    const { data, error } = await db()
      .from('encheck_socle_sources')
      .select('id, pays_code, cle, nature, reference, preuve, url')
      .eq('cle', sourceKey)
    if (error) throw traduireErreur(error)
    catalogue = Array.isArray(data) ? data : []
  } catch (error) {
    return { ok: false, code: 'catalogue_indisponible', sourceId: null, motif: error.message }
  }
  const matches = catalogue.filter((s) => s.cle === sourceKey
    && (s.pays_code === pays || (s.pays_code == null && s.nature === 'SUPRANATIONAL')))
  if (matches.length === 0) return { ok: false, code: 'source_absente', sourceId: null }
  if (matches.length !== 1) return { ok: false, code: 'source_ambigue', sourceId: null }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(matches[0].id)) {
    return { ok: false, code: 'uuid_invalide', sourceId: null }
  }
  return { ok: true, code: null, sourceId: matches[0].id, source: matches[0] }
}

/** Toutes les règles légales d'un pays en vigueur à une date. */
export async function lignes({ pays, date = null }) {
  const { data, error } = await db().rpc('encheck_socle_lignes', {
    p_pays: pays,
    //  ⚠️ On n'envoie PAS `new Date()` quand l'appelant n'a rien donné : le
    //  défaut vit en base (`current_date`), et c'est la date du SERVEUR, pas
    //  celle du poste — un poste mal réglé décalerait les règles d'un jour.
    ...(date ? { p_date: date } : {}),
  })
  if (error) throw traduireErreur(error)
  return normaliserLignes(data)
}

/** Règles légales avec tous leurs liens qualifiés par règle. */
export async function lignesMulti({ pays, date = null }) {
  if (!pays) throw new Error('Le pays est obligatoire pour lire les règles multi-sources.')
  const { data, error } = await db().rpc('encheck_socle_lignes_multi', {
    p_pays: pays,
    ...(date ? { p_date: date } : {}),
  })
  if (error) throw traduireErreur(error)
  return normaliserLignes(data)
}

/** Une règle précise, à une date. Rend `origine: 'aucune'` s'il n'y en a pas. */
export async function aLaDate({ pays, domaine, cle, date = null }) {
  const { data, error } = await db().rpc('encheck_socle_a_la_date', {
    p_pays: pays,
    p_domaine: domaine,
    p_cle: cle,
    ...(date ? { p_date: date } : {}),
  })
  if (error) throw traduireErreur(error)
  const ligne = Array.isArray(data) ? data[0] : data
  if (!ligne) return { origine: 'aucune', valeur: null }
  return {
    ...normaliserLigne({ ...ligne, domaine, cle }),
    origine: ligne.origine || 'aucune',
  }
}

/** L'historique d'une clé, du plus récent au plus ancien. */
export async function historique({ pays, domaine, cle }) {
  const { data, error } = await db().rpc('encheck_socle_historique', {
    p_pays: pays,
    p_domaine: domaine,
    p_cle: cle,
  })
  if (error) throw traduireErreur(error)
  return (Array.isArray(data) ? data : []).map((l) => ({
    regleId: l.regle_id ?? null,
    valeur: l.valeur === null || l.valeur === undefined ? null : Number(l.valeur),
    unite: l.unite ?? null,
    article: l.article_cite ?? null,
    dateEffet: l.date_effet ?? null,
    motif: l.motif_maj ?? null,
    majLe: l.maj_le ?? null,
    majPar: l.maj_par ?? null,
    remplaceId: l.remplace_id ?? null,
    sourceReference: l.source_reference ?? null,
  }))
}

/**
 * Écrit une NOUVELLE VERSION d'une règle légale.
 *
 * ⚠️ CE N'EST PAS UN `update`. La version précédente reste, et
 *    `remplace_id` dit laquelle elle remplace. C'est ce qui permet de
 *    répondre, deux ans plus tard : « pourquoi la majoration était-elle de
 *    12 % en mars 2026 ? »
 */
export async function ecrireRegle({
  pays, domaine, cle, valeur, unite = null, article, sourceId, motif,
  dateEffet = null, libelle = null, portee = null,
}) {
  const { data, error } = await db().rpc('encheck_socle_ecrire', {
    p_pays: pays,
    p_domaine: domaine,
    p_cle: cle,
    p_valeur: valeur,
    p_unite: unite,
    p_article_cite: article,
    p_source_id: sourceId,
    p_motif_maj: motif,
    ...(dateEffet ? { p_date_effet: dateEffet } : {}),
    p_libelle: libelle,
    p_portee: portee,
  })
  if (error) throw traduireErreur(error)
  return data
}

/** Crée ou met à jour un lien règle-source par clé lisible; la DB résout l’UUID. */
export async function ecrireLienRegle({
  regleId, sourceKey, role, article, version, supportUrl = null, portee = null,
  applicabilite = 'unknown', baseApplicabilite = null, motif, provenance = {},
}) {
  const { data, error } = await db().rpc('encheck_socle_regle_source_ecrire', {
    p_regle_id: regleId,
    p_source_key: sourceKey,
    p_role: role,
    p_article_cite: article,
    p_version_reference: version,
    p_support_url: supportUrl,
    p_portee: portee,
    p_applicabilite: applicabilite,
    p_applicabilite_base: baseApplicabilite,
    p_motif: motif,
    p_provenance: provenance,
  })
  if (error) throw traduireErreur(error)
  return data
}

/** Désactive un lien erroné sans le supprimer; la justification reste auditée. */
export async function desactiverLienRegle({ lienId, motif }) {
  const { data, error } = await db().rpc('encheck_socle_regle_source_desactiver', {
    p_lien_id: lienId,
    p_motif: motif,
  })
  if (error) throw traduireErreur(error)
  return data
}

/** Enregistre ou met à jour une source (et sa date de lecture). */
export async function ecrireSource({
  pays = null, cle, nature, reference, preuve, luLe,
  url = null, editeur = null, lu = null, ceQuiManque = null,
}) {
  const clePropre = typeof cle === 'string' ? cle.trim() : ''
  const referencePropre = typeof reference === 'string' ? reference.trim() : ''
  const luPropre = typeof lu === 'string' ? lu.trim() : ''
  const reservesPropres = typeof ceQuiManque === 'string' ? ceQuiManque.trim() : ''
  if (!clePropre || !referencePropre) {
    throw new Error('La clé et la référence exacte de la source sont obligatoires.')
  }
  if (!Object.hasOwn(NATURES, nature) || !Object.hasOwn(PREUVES, preuve)) {
    throw new Error('La nature juridique ou le niveau de lecture est invalide.')
  }
  if (preuve !== 'LU' && !reservesPropres) {
    throw new Error('Pour une source non lue intégralement, indiquez les réserves et les éléments restant à vérifier.')
  }
  if (preuve !== 'NON_LU' && (!luLe || !luPropre)) {
    throw new Error('Pour une source lue, indiquez la date et l’étendue réelle de lecture.')
  }
  const { data, error } = await db().rpc('encheck_socle_source_ecrire', {
    p_pays: nature === 'SUPRANATIONAL' ? null : pays,
    p_cle: clePropre,
    p_nature: nature,
    p_reference: referencePropre,
    p_preuve: preuve,
    p_lu_le: preuve === 'NON_LU' ? null : luLe,
    p_url: url,
    p_editeur: editeur,
    p_lu: preuve === 'NON_LU' ? null : luPropre,
    p_ce_qui_manque: reservesPropres || null,
  })
  if (error) throw traduireErreur(error)
  return data
}

/**
 * Les niveaux de preuve, en mots. Miroir de `PREUVE` du socle JS.
 *
 * ⚠️ « NON_LU » NE S'AFFICHE PAS « à jour ». Un texte que personne n'a ouvert
 *    n'est pas une preuve : c'est une référence. L'écran le dit.
 */
export const PREUVES = Object.freeze({
  LU: 'lu intégralement',
  LU_PARTIELLEMENT: 'lu partiellement',
  RESUME_SEULEMENT: 'résumé seulement',
  NON_LU: 'jamais lu',
})

/** Les natures de texte, en mots. Miroir de `NATURE` du socle JS. */
export const NATURES = Object.freeze({
  LOI: 'loi',
  DECRET: 'décret',
  ARRETE: 'arrêté',
  CONVENTION: 'convention collective',
  PRATIQUE_ORGANISME: 'pratique d’organisme',
  SUPRANATIONAL: 'texte supranational',
})

/**
 * Les pays qui ont une fiche dans le produit.
 *
 * ⚠️ LUE DEPUIS `src/data/pays`, PAS ÉCRITE ICI. Une liste recopiée dans
 *    l'écran finirait par diverger de la vraie — c'est la faute qu'on a déjà
 *    payée avec `DOMAINES_OBLIGATION` et `paiement_salaire`.
 */
export function libellePreuve(cle) {
  return PREUVES[cle] || 'niveau de preuve non déterminé'
}

export function libelleNature(cle) {
  return NATURES[cle] || 'nature non déterminée'
}
