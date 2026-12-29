import { supabase } from '../lib/supabase'
import { adapterCorrectionsTemps } from '../lib/adapterCorrectionsTemps'

// Candidat local : les RPC correspondantes ne sont pas installées en production.
// Une erreur ou une réponse mal formée bloque le calcul ; elle ne vaut jamais [].
export async function lireCorrectionsTempsCandidat(enterpriseId, periodStart, periodEnd, employees) {
  if (!enterpriseId || !periodStart || !periodEnd || periodStart > periodEnd || !Array.isArray(employees)) throw new Error('Périmètre des corrections invalide.')
  if (!employees.length) return new Map()
  const { data, error } = await supabase.rpc('encheck_corrections_temps_lire_candidat', {
    p_entreprise: enterpriseId, p_debut: periodStart, p_fin: periodEnd, p_employes: employees.map(e => e.id),
  })
  if (error) throw error
  return adapterCorrectionsTemps(data, { enterpriseId, periodStart, periodEnd, employees })
}

// La clé et le contenu doivent rester identiques après un échec réseau.
export async function enregistrerCorrectionsTempsCandidat(operation) {
  const { data, error } = await supabase.rpc('encheck_corrections_temps_ajouter_candidat', {
    p_entreprise: operation.p_entreprise, p_debut: operation.p_debut, p_fin: operation.p_fin,
    p_requete: operation.p_requete, p_source: operation.p_source, p_lignes: operation.p_lignes,
  })
  if (error) throw error
  if (!data || data.id !== operation.p_requete || typeof data.rejeu !== 'boolean') throw new Error('Réponse de la base non confirmée.')
  return data
}
