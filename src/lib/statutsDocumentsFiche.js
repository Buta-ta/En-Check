// Un dossier explicite est une preuve de classement, pas une vérification du contenu.
export const TYPES_DOCUMENTS_FICHE = [
  ['contract', 'Contrat de travail'],
  ['identity', 'Pièce d’identité (CNI / passeport)'],
  ['certificate', 'Diplômes & certificats'],
  ['visa', 'Visa'],
  ['work_permit', 'Permis de travail'],
  ['driving_licence', 'Permis de conduire'],
]
const normaliser = valeur => String(valeur || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
const dossiersSpecifiques = new Map([
  ['visa', 'visa'], ['permis de travail', 'work_permit'], ['permis de conduire', 'driving_licence'],
])
export function calculerStatutsDocuments(documents, dossiers, employeeId, enterpriseId) {
  const resultat = Object.fromEntries(TYPES_DOCUMENTS_FICHE.map(([type]) => [type, false]))
  const index = new Map(dossiers.filter(d => d.enterprise_id === enterpriseId).map(d => [d.id, d]))
  let classementInconnu = false
  for (const doc of documents) {
    if (doc.employee_id !== employeeId || doc.enterprise_id !== enterpriseId || doc.is_archived || !doc.file_path) continue
    let folder = index.get(doc.folder_id)
    let specifique = null
    let dossierInconnu = Boolean(doc.folder_id && !folder)
    const visites = new Set()
    while (folder && !visites.has(folder.id)) {
      visites.add(folder.id)
      specifique ||= dossiersSpecifiques.get(normaliser(folder.name))
      const parentId = folder.parent_id
      folder = index.get(parentId)
      if (parentId && !folder) dossierInconnu = true
    }
    if (specifique) resultat[specifique] = true
    else if (dossierInconnu) classementInconnu = true
    else if (['contract', 'identity', 'certificate'].includes(doc.category)) resultat[doc.category] = true
  }
  if (classementInconnu) for (const type of Object.keys(resultat)) if (!resultat[type]) resultat[type] = null
  return resultat
}
