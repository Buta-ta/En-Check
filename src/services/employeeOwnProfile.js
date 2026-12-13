import { db } from '../lib/db'

/** Lit la fiche du salarié connecté; le RPC déduit l'identité de auth.uid(). */
export async function monDossierEmploye() {
  const { data, error } = await db().rpc('encheck_employee_own_profile')
  if (error) {
    if (error.code === '42501') {
      throw new Error('Cette fiche n’est pas disponible pour cette session employé.')
    }
    throw new Error('Impossible de charger les informations de votre fiche.')
  }

  const profile = Array.isArray(data) ? data[0] : data
  if (!profile) throw new Error('Aucune fiche employé n’est rattachée à cette session.')
  return profile
}
