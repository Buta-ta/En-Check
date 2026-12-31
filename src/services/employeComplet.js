// Charge la ligne complète d'un employé avant d'ouvrir sa fiche.
// Les jointures des listes (absences, retards…) ne portent qu'une partie des
// colonnes ; la fiche en a besoin entière.
import { supabase } from '../lib/supabase'

export async function chargerEmployeComplet(id) {
  if (!id) return null
  const { data, error } = await supabase
    .from('employees')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  return data || null
}
