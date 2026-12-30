import { db } from '../lib/db'
import { HR_DOCUMENT_BUCKET, validerFichierRh } from './employeeHrDocuments'

const champs = 'id,enterprise_id,uploaded_by,document_type,title,effective_from,effective_to,file_name,file_path,mime_type,size_bytes,created_at'
const nomSecurise = (name) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]/g, '_').slice(-180) || 'document'

export async function listerConventionsEntreprise(enterpriseId) {
  const client = db()
  const rows = []
  let cursor = null
  for (;;) {
    let query = client.from('enterprise_convention_documents').select(`${champs},enterprise_convention_document_completions(completed_at),enterprise_convention_review_dates(review_on),enterprise_convention_review_decisions(decision,decided_at)`).eq('enterprise_id', enterpriseId).order('id', { ascending: true }).limit(500)
    if (cursor) query = query.gt('id', cursor)
    const result = await query
    if (result.error || !Array.isArray(result.data)) throw new Error('Impossible de charger les pièces conventionnelles. Vérifiez vos droits.')
    if (!result.data.length) return rows.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '') || a.id.localeCompare(b.id))
    const last = result.data[result.data.length - 1]?.id
    if (!last || (cursor && last <= cursor)) throw new Error('Pagination des pièces incohérente. Actualisez après contrôle des droits.')
    rows.push(...result.data.map((row) => ({ ...row, completed_at: (Array.isArray(row.enterprise_convention_document_completions) ? row.enterprise_convention_document_completions[0] : row.enterprise_convention_document_completions)?.completed_at || null, review_on: (Array.isArray(row.enterprise_convention_review_dates) ? row.enterprise_convention_review_dates[0] : row.enterprise_convention_review_dates)?.review_on || null, review_decision: (Array.isArray(row.enterprise_convention_review_decisions) ? row.enterprise_convention_review_decisions[0] : row.enterprise_convention_review_decisions) || null })))
    cursor = last
  }
}

// Une date de revue ne supprime ni ne bloque le document.
export async function definirRevueConvention(documentId, reviewOn) {
  if (!documentId || (reviewOn && !/^\d{4}-\d{2}-\d{2}$/.test(reviewOn))) throw new Error('Date de revue invalide.')
  const { error } = await db().rpc('encheck_set_convention_review', { p_document_id: documentId, p_review_on: reviewOn || null })
  if (error) throw new Error('Revue non enregistrée. Vérifiez vos droits et actualisez.')
}

// La fiche est enregistrée avant le fichier. En cas de résultat incertain, on
// conserve la même réservation et on ne supprime jamais l'objet côté client.
export async function reserverConvention({ file, enterpriseId, adminId, type, title, effectiveFrom, effectiveTo }) {
  validerFichierRh(file)
  if (file.name.length > 255) throw new Error('Le nom du fichier est limité à 255 caractères.')
  if (!file.size || !enterpriseId || !adminId || !['convention', 'avenant'].includes(type) || !title?.trim() || title.trim().length > 255) throw new Error('Renseignez les informations de la pièce.')
  if (effectiveFrom && effectiveTo && effectiveTo < effectiveFrom) throw new Error('La date de fin précède la date d’effet.')
  const id = crypto.randomUUID()
  const row = { id, enterprise_id: enterpriseId, uploaded_by: adminId, document_type: type, title: title.trim(), effective_from: effectiveFrom || null, effective_to: effectiveTo || null, file_name: file.name.slice(0, 255), file_path: `company-conventions/${enterpriseId}/${adminId}/${id}/${nomSecurise(file.name)}`, mime_type: file.type, size_bytes: file.size }
  const { error } = await db().from('enterprise_convention_documents').insert(row)
  if (error) throw new Error('Réservation non confirmée. Actualisez la liste avant de réessayer pour éviter un doublon.')
  return row
}

export async function reprendreConvention({ document, file, adminId }) {
  validerFichierRh(file)
  if (!document?.id || document.uploaded_by !== adminId || document.file_name !== file.name || document.mime_type !== file.type || Number(document.size_bytes) !== file.size) throw new Error('Seul le déposant peut reprendre avec un fichier de même nom, format et taille. Vérifiez que c’est le fichier initial.')
  const client = db()
  let prior
  try {
    prior = await client.from('enterprise_convention_document_completions').select('document_id').eq('document_id', document.id).maybeSingle()
  } catch {
    throw new Error('Impossible de vérifier l’état du dépôt. Actualisez avant de réessayer.')
  }
  if (prior.error) throw new Error('Impossible de vérifier l’état du dépôt. Actualisez avant de réessayer.')
  if (prior.data) return { complete: true }
  // Si la réponse de dépôt est perdue ou si un autre onglet a déjà envoyé le
  // même objet, la finalisation côté serveur vérifie son existence. Aucun upsert.
  await client.storage.from(HR_DOCUMENT_BUCKET).upload(document.file_path, file, { contentType: file.type, cacheControl: '300', upsert: false }).catch(() => null)
  // Une réponse de finalisation perdue est ambiguë : relire avant toute reprise.
  let completion
  try {
    completion = await client.from('enterprise_convention_document_completions').insert({ document_id: document.id })
  } catch {
    completion = null
  }
  if (completion && !completion.error) return { complete: true }
  try {
    const verification = await client.from('enterprise_convention_document_completions').select('document_id').eq('document_id', document.id).maybeSingle()
    if (!verification.error && verification.data) return { complete: true }
  } catch {
    // L'absence de réponse ne prouve pas l'échec de finalisation.
  }
  return { complete: false, message: 'Dépôt non confirmé. La réservation est conservée ; actualisez puis reprenez avec le fichier initial.' }
}

// Une décision est tracée mais ne lance aucune suppression.
export async function deciderRevueConvention(documentId, decision) {
  if (!documentId || !['conserver', 'reexaminer', 'envisager_suppression'].includes(decision)) throw new Error('Décision de revue invalide.')
  const { error } = await db().rpc('encheck_record_convention_review_decision', { p_document_id: documentId, p_decision: decision })
  if (error) throw new Error('Décision non confirmée. Actualisez avant de réessayer ; vérifiez vos droits.')
}
