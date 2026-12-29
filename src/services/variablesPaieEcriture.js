import { supabase } from '../lib/supabase'

// Une clé et un contenu identiques doivent être conservés après une réponse
// réseau incertaine : seule la base peut confirmer que le lot a été appliqué.
export async function enregistrerVariablesPaie(operation) {
  const { data, error } = await supabase.rpc('encheck_variables_paie_ajouter', {
    p_entreprise: operation.p_entreprise,
    p_debut: operation.p_debut,
    p_fin: operation.p_fin,
    p_requete: operation.p_requete,
    p_source: operation.p_source,
    p_lignes: operation.p_lignes,
  })
  if (error) throw error
  if (!data || data.id !== operation.p_requete) throw new Error('Réponse de la base non confirmée')
  return data
}
