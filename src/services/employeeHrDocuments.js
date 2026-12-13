import { db } from '../lib/db'

export const HR_DOCUMENT_BUCKET = 'employee-hr-documents'
export const HR_DOCUMENT_CATEGORIES = Object.freeze([
  { value: 'identity', label: 'Identité' },
  { value: 'contract', label: 'Contrat' },
  { value: 'certificate', label: 'Attestation' },
  { value: 'medical', label: 'Médical' },
  { value: 'other', label: 'Autre' },
])

const TYPES_ACCEPTES = new Set([
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
])
const MAX_BYTES = 10 * 1024 * 1024

function nomSecurise(name = 'document') {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]/g, '_').slice(-180) || 'document'
}

export async function listerDocumentsRh(employeeId) {
  const { data, error } = await db()
    .from('employee_hr_documents')
    .select('id, enterprise_id, employee_id, category, file_name, file_path, mime_type, size_bytes, expires_on, employee_visible, uploaded_by, created_at')
    .eq('employee_id', employeeId)
    .order('created_at', { ascending: false })
  if (error) throw new Error('Impossible de charger les documents RH.')
  return data || []
}

export function validerFichierRh(file) {
  if (!file) throw new Error('Choisissez un fichier.')
  if (file.size > MAX_BYTES) throw new Error('Le fichier dépasse la limite de 10 Mo.')
  if (!TYPES_ACCEPTES.has(file.type)) throw new Error('Format non accepté. Utilisez PDF, JPG, PNG, WebP ou DOCX.')
}

/** RLS vérifie les droits d'administration ; jamais de lecture hors entreprise. */
export async function listerDocumentsEntreprise(enterpriseId) {
  if (!enterpriseId) throw new Error('Choisissez une entreprise.')
  const documents = []
  // PostgREST limite les réponses : parcourir toutes les pages, pas seulement
  // les mille premiers documents d'une entreprise.
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await db().from('employee_hr_documents')
      .select('*').eq('enterprise_id', enterpriseId)
      .order('created_at', { ascending: false }).order('id')
      .range(offset, offset + 499)
    if (error) throw new Error('Impossible de charger le coffre de l’entreprise.')
    documents.push(...(data || []))
    if (!data || data.length < 500) return documents
  }
}

export async function ajouterDocumentRh({ file, enterpriseId, employeeId, uploadedBy, category, expiresOn, employeeVisible, folderName }) {
  validerFichierRh(file)
  if (!HR_DOCUMENT_CATEGORIES.some((item) => item.value === category)) throw new Error('Choisissez une catégorie valide.')
  if (!enterpriseId || !employeeId || !uploadedBy) throw new Error('Les informations du dossier sont incomplètes.')

  if (folderName && folderName.trim().length > 80) throw new Error('Le nom du dossier est limité à 80 caractères.')
  const id = crypto.randomUUID()
  const filePath = `hr-documents/${enterpriseId}/${employeeId}/${id}/${nomSecurise(file.name)}`
  const row = {
    id,
    enterprise_id: enterpriseId,
    employee_id: employeeId,
    category,
    file_name: file.name.slice(0, 255),
    file_path: filePath,
    mime_type: file.type,
    size_bytes: file.size,
    expires_on: expiresOn || null,
    employee_visible: Boolean(employeeVisible),
    uploaded_by: uploadedBy,
  }

  if (folderName?.trim()) row.folder_name = folderName.trim()

  const { error: uploadError } = await db().storage.from(HR_DOCUMENT_BUCKET).upload(filePath, file, {
    contentType: file.type,
    cacheControl: '300',
    upsert: false,
  })
  if (uploadError) throw new Error('Le dépôt privé du document a échoué. Réessayez.')

  const { error: rowError } = await db().from('employee_hr_documents').insert(row)
  if (rowError) {
    await db().storage.from(HR_DOCUMENT_BUCKET).remove([filePath])
    throw new Error('Vous n’avez pas l’autorisation d’ajouter un document à ce dossier.')
  }
  return row
}

export async function supprimerDocumentRh(document) {
  const { error: storageError } = await db().storage.from(HR_DOCUMENT_BUCKET).remove([document.file_path])
  if (storageError) throw new Error('Le document n’a pas pu être supprimé du coffre.')
  const { error } = await db().from('employee_hr_documents').delete().eq('id', document.id)
  if (error) throw new Error('Le fichier est supprimé, mais sa fiche n’a pas pu être retirée. Actualisez la liste.')
}
