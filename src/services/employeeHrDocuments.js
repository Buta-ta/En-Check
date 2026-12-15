import { db } from '../lib/db'
import { TYPES_DOCUMENTS_JURIDIQUES } from '../lib/qualificationJuridiqueDocument'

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
    .select('id, enterprise_id, employee_id, category, folder_id, legal_document_type, file_name, file_path, mime_type, size_bytes, expires_on, employee_visible, is_archived, uploaded_by, created_at')
    .eq('employee_id', employeeId)
    .order('created_at', { ascending: false })
  if (error) throw new Error('Impossible de charger les documents RH.')
  return data || []
}

// Chargement complet d'un salarié, sans pagination implicite de PostgREST.
export async function listerDocumentsPourStatut(employeeId, enterpriseId) {
  const documents = []
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await db().from('employee_hr_documents')
      .select('id, enterprise_id, employee_id, category, folder_id, file_path, is_archived')
      .eq('enterprise_id', enterpriseId).eq('employee_id', employeeId)
      .order('created_at', { ascending: false }).order('id').range(offset, offset + 499)
    if (error) throw new Error('Impossible de vérifier les documents du coffre RH.')
    documents.push(...(data || []))
    if (!data || data.length < 500) return documents
  }
}

export async function listerDocumentsRhEntreprise(enterpriseId) {
  const { data, error } = await db().rpc('encheck_admin_list_employee_hr_documents', {
    p_enterprise_id: enterpriseId,
    p_limit: 1000,
  })
  if (error) throw new Error('Impossible de charger le coffre RH de cette entreprise.')
  return Array.isArray(data) ? data : []
}

export async function listerEmployesEtPaysRh(enterpriseId) {
  if (!enterpriseId) return { employees: [], countryCode: null }
  const client = db()
  const [employeesResult, enterpriseResult] = await Promise.all([
    client.from('employees')
      .select('id, first_name, last_name, matricule, enterprise_id, is_active, photo_url')
      .eq('enterprise_id', enterpriseId)
      .order('last_name', { ascending: true })
      .order('first_name', { ascending: true }),
    client.from('enterprises')
      .select('id, country_code')
      .eq('id', enterpriseId)
      .maybeSingle(),
  ])
  if (employeesResult.error) throw new Error('Impossible de charger la liste des personnes de cette entreprise.')
  return {
    employees: Array.isArray(employeesResult.data) ? employeesResult.data : [],
    countryCode: enterpriseResult.error ? null : enterpriseResult.data?.country_code || null,
  }
}

export async function qualifierDocumentJuridiqueRh(documentId, typeDocument) {
  const type = typeDocument || null
  if (type && !TYPES_DOCUMENTS_JURIDIQUES.some((item) => item.value === type)) {
    throw new Error('Choisissez une qualification documentaire valide.')
  }
  if (!documentId) throw new Error('Document RH introuvable.')
  const { data, error } = await db()
    .from('employee_hr_documents')
    .update({ legal_document_type: type })
    .eq('id', documentId)
    .select('id, legal_document_type')
    .maybeSingle()
  if (error || !data) throw new Error('Impossible d’enregistrer la qualification. Vérifiez vos droits puis actualisez le coffre.')
  return data
}

export async function listerDossiersRh(enterpriseId) {
  const { data, error } = await db()
    .from('employee_hr_document_folders')
    .select('id, enterprise_id, parent_id, name, legacy_category, default_employee_visible, require_expiry, is_active')
    .eq('enterprise_id', enterpriseId)
    .order('name', { ascending: true })
  if (error) throw new Error('Impossible de charger les dossiers documentaires.')
  return data || []
}

export async function creerDossierRh({ enterpriseId, adminId, name, parentId, legacyCategory, defaultEmployeeVisible, requireExpiry }) {
  const cleanName = String(name || '').trim()
  if (!enterpriseId || !adminId || !cleanName || cleanName.length > 80) throw new Error('Renseignez un nom de dossier (1 à 80 caractères).')
  if (!HR_DOCUMENT_CATEGORIES.some((item) => item.value === legacyCategory)) throw new Error('Choisissez une famille documentaire valide.')
  const { data, error } = await db().from('employee_hr_document_folders').insert({
    enterprise_id: enterpriseId,
    created_by: adminId,
    name: cleanName,
    parent_id: parentId || null,
    legacy_category: legacyCategory,
    default_employee_visible: Boolean(defaultEmployeeVisible),
    require_expiry: Boolean(requireExpiry),
  }).select('id, enterprise_id, parent_id, name, legacy_category, default_employee_visible, require_expiry, is_active').single()
  if (error) throw new Error('Impossible de créer ce dossier. Vérifiez vos droits et le nom choisi.')
  return data
}

export async function definirDossierRhActif(folderId, isActive) {
  const { error } = await db().from('employee_hr_document_folders').update({ is_active: Boolean(isActive) }).eq('id', folderId)
  if (error) throw new Error('Impossible de modifier ce dossier.')
}

export async function mettreAJourDocumentsRh(documentIds, changes) {
  const { data, error } = await db().rpc('encheck_admin_bulk_update_employee_hr_documents', {
    p_document_ids: documentIds,
    p_changes: changes,
  })
  if (error) {
    if (/ne peut pas mélanger plusieurs entreprises/i.test(error.message || '')) throw new Error('Les documents doivent appartenir à la même entreprise pour une action groupée.')
    if (/exige une date d’échéance/i.test(error.message || '')) throw new Error('Le dossier choisi exige une date d’échéance.')
    throw new Error('L’action groupée a été refusée. Actualisez la liste et vérifiez vos droits.')
  }
  return data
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
      .select('*, employee:employees(first_name, last_name, matricule)').eq('enterprise_id', enterpriseId)
      .order('created_at', { ascending: false }).order('id')
      .range(offset, offset + 499)
    if (error) throw new Error('Impossible de charger le coffre de l’entreprise.')
    documents.push(...(data || []).map((document) => document.employee ? {
      ...document,
      employee_name: `${document.employee.first_name || ''} ${document.employee.last_name || ''}`.trim() || document.employee.matricule || 'Employé',
      matricule: document.employee.matricule,
    } : document))
    if (!data || data.length < 500) return documents
  }
}

export async function ajouterDocumentRh({ file, enterpriseId, employeeId, uploadedBy, category, folderId, legalDocumentType, expiresOn, employeeVisible, folderName }) {
  if (!file) throw new Error('Choisissez un fichier.')
  if (legalDocumentType && !TYPES_DOCUMENTS_JURIDIQUES.some((item) => item.value === legalDocumentType)) throw new Error('Choisissez une qualification documentaire valide.')
  if (file.size > MAX_BYTES) throw new Error('Le fichier dépasse la limite de 10 Mo.')
  if (!TYPES_ACCEPTES.has(file.type)) throw new Error('Format non accepté. Utilisez PDF, JPG, PNG, WebP ou DOCX.')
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
    folder_id: folderId || null,
    legal_document_type: legalDocumentType || null,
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
