// L'identité est relue sous les droits RLS de la session, jamais depuis
// les données de navigation seules.
export function lireAccidentPourAbsence(client, id) {
  return client.from('work_accidents').select('id, employee_id, enterprise_id').eq('id', id).maybeSingle()
}
