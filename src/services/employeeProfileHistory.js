import { db } from '../lib/db'

export async function monHistoriqueDossier(limit = 50) {
  const { data, error } = await db().rpc('encheck_employee_own_change_history', {
    p_limit: limit,
  })
  if (error) {
    if (/aucune fiche employé/i.test(error.message || '')) {
      throw new Error('Ce compte n’est pas rattaché à une fiche employé.')
    }
    if (/accès à l’espace employé est désactivé/i.test(error.message || '')) {
      throw new Error('L’accès à l’espace employé est désactivé.')
    }
    throw new Error('Impossible de charger l’historique de votre dossier. Réessayez.')
  }
  return Array.isArray(data) ? data : []
}

export const LIBELLES_CHAMPS_DOSSIER = Object.freeze({
  first_name: 'Prénom',
  last_name: 'Nom',
  email: 'Adresse e-mail',
  phone: 'Téléphone',
  address: 'Adresse',
  city: 'Ville',
  department: 'Service',
  position: 'Poste',
  employment_type: 'Type de contrat',
  hire_date: 'Date d’embauche',
  contract_start_date: 'Début du contrat',
  contract_end_date: 'Fin du contrat',
  matricule: 'Matricule',
})
