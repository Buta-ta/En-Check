import { db } from '../lib/db'
import { controlePeriodeConvention } from '../lib/conventionsSimulation'

const CONTEXTES = ['heures_supplementaires', 'classification', 'minima', 'primes', 'conges', 'autre']

/**
 * Lecture documentaire réservée aux droits de la base, sans repli vers un
 * inventaire statique. Un résultat vide ne démontre pas l'absence de règles.
 * Les examens ne sont pas interprétés comme une décision d'applicabilité.
 */
export async function lireReperesConventionPersistants({ versionId, contexte, debut, fin } = {}) {
  if (!versionId || !CONTEXTES.includes(contexte)) throw new Error('Choisissez une version et un contexte disponibles.')
  const client = db()
  const versionResult = await client.from('convention_versions')
    .select('id,texte_id,source_id,libelle,debut,fin,fin_statut,limites,convention_textes(pays_code,titre,champ),encheck_socle_sources(id,pays_code,nature,reference,url,preuve,lu,lu_le,ce_qui_manque)')
    .eq('id', versionId).maybeSingle()
  if (versionResult.error || !versionResult.data) throw new Error('Version indisponible ou accès refusé. Vérifiez vos droits.')
  const version = versionResult.data
  const unique = (v) => Array.isArray(v) ? (v.length === 1 ? v[0] : null) : v
  const texte = unique(version.convention_textes)
  const source = unique(version.encheck_socle_sources)
  if (!texte || !source || source.id !== version.source_id || source.pays_code !== texte.pays_code) {
    throw new Error('Source ou texte inaccessible ou incohérent : vérification documentaire nécessaire.')
  }
  const periode = controlePeriodeConvention({ debut, fin, effet: version.debut, finEffet: version.fin })
  if (version.fin_statut !== 'connue' && version.fin_statut !== 'inconnue') throw new Error('Statut de fin documentaire incohérent.')
  if ((version.fin_statut === 'inconnue' && version.fin != null) || (version.fin_statut === 'connue' && !version.fin)) throw new Error('Bornes documentaires incohérentes.')
  const reperes = []
  let curseur = null
  for (;;) {
    let query = client.from('convention_regles_documentaires')
      .select('id,version_id,contexte,articles,description,limites').eq('version_id', version.id).eq('contexte', contexte)
      .order('id', { ascending: true }).limit(500)
    if (curseur) query = query.gt('id', curseur)
    const result = await query
    if (result.error || !Array.isArray(result.data)) throw new Error('Impossible de lire les repères documentaires. Réessayez après contrôle des droits.')
    if (!result.data.length) break
    const dernier = result.data[result.data.length - 1]?.id
    if (!dernier || (curseur && dernier <= curseur)) throw new Error('Pagination documentaire incohérente.')
    reperes.push(...result.data)
    curseur = dernier
  }
  return {
    sansEffetPaie: true, contexte, periode,
    texte: { titre: texte.titre, pays: texte.pays_code, champ: texte.champ },
    version: { id: version.id, libelle: version.libelle, debut: version.debut, fin: version.fin, finStatut: version.fin_statut, limites: version.limites },
    source: { id: source.id, reference: source.reference, url: source.url, nature: source.nature, preuve: source.preuve, lecture: source.lu, luLe: source.lu_le, manque: source.ce_qui_manque },
    reperes: reperes.map(({ id, articles, description, limites }) => ({ id, articles, description, limites, etat: 'avis_non_interpretes' })),
    avertissement: 'Inventaire potentiellement incomplet : ni validation, ni applicabilité, ni montant ne sont établis.',
  }
}

/** Liste de travail, réservée par les politiques de la base au super-admin. */
export async function listerVersionsConventionPersistantes() {
  const versions = []
  const client = db()
  let curseur = null
  for (;;) {
    let query = client.from('convention_versions')
      .select('id,libelle,convention_textes(titre,pays_code)').order('id', { ascending: true }).limit(500)
    if (curseur) query = query.gt('id', curseur)
    const result = await query
    if (result.error || !Array.isArray(result.data)) throw new Error('Référentiel indisponible ou accès refusé.')
    if (!result.data.length) return versions
    const dernier = result.data[result.data.length - 1]?.id
    if (!dernier || (curseur && dernier <= curseur)) throw new Error('Pagination documentaire incohérente.')
    for (const item of result.data) {
      const texte = Array.isArray(item.convention_textes) ? (item.convention_textes.length === 1 ? item.convention_textes[0] : null) : item.convention_textes
      if (!texte) throw new Error('Texte associé inaccessible : vérification des droits nécessaire.')
      versions.push({ id: item.id, libelle: item.libelle, titre: texte.titre, pays: texte.pays_code })
    }
    curseur = dernier
  }
}
