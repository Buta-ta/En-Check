// Données stockées séparément de employees, accessibles uniquement au service RH autorisé.
export const CHAMPS_RH_PRIVES = Object.freeze([
  'handicap', 'non_resident', 'passport_number', 'visa_number', 'work_permit_number',
  'distance_travail', 'langues', 'raison_depart', 'competences', 'certifications',
  'formations', 'historique_pro', 'objectifs_annee', 'situations_professionnelles',
  'situation_professionnelle_autre', 'modalite_travail', 'modalite_travail_autre', 'contrat_autre_precision',
])
export const DEFAUT_RH = Object.freeze({
  handicap: '', non_resident: '', passport_number: '', visa_number: '', work_permit_number: '',
  distance_travail: '', langues: [], raison_depart: '', competences: [], certifications: [],
  formations: [], historique_pro: [], objectifs_annee: '', situations_professionnelles: [],
  situation_professionnelle_autre: '', modalite_travail: '', modalite_travail_autre: '', contrat_autre_precision: '',
})
export function profilRhDepuisFormulaire(form) {
  return Object.fromEntries(CHAMPS_RH_PRIVES.map(cle => [cle, form[cle] ?? DEFAUT_RH[cle]]))
}
export function normaliserProfilRh(profile) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return { ...DEFAUT_RH }
  return Object.fromEntries(CHAMPS_RH_PRIVES.map(cle => {
    const value = profile[cle]
    return [cle, Array.isArray(DEFAUT_RH[cle]) ? (Array.isArray(value) ? value : []) : (typeof value === 'string' ? value : '')]
  }))
}
