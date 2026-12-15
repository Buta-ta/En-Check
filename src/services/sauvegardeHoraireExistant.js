// L'ancien éditeur modifie encore une ligne récurrente : il ne constitue pas
// une écriture historisée et ne doit pas être utilisé depuis la nouvelle fiche.
// Traiter les erreurs Supabase retournées et le cas RLS de zéro ligne modifiée.
export async function sauvegarderHoraireExistant(client, donnees) {
  const lecture = await client.from('employee_schedules').select('id')
    .eq('employee_id', donnees.employee_id).maybeSingle()
  if (lecture.error) throw lecture.error
  const table = client.from('employee_schedules')
  const operation = lecture.data
    ? table.update(donnees).eq('id', lecture.data.id).eq('employee_id', donnees.employee_id)
    : table.insert(donnees)
  const resultat = await operation.select('id').maybeSingle()
  if (resultat.error) throw resultat.error
  if (!resultat.data?.id) throw new Error('Aucun horaire enregistré')
  return resultat.data
}
