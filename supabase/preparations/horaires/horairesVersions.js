// Adaptateur préparatoire pour les futurs lecteurs. Il ne retombe jamais sur
// employee_schedules : une journée inconnue reste inconnue et une erreur de
// RPC reste une erreur. Cette fonction n'active ni écriture ni migration.
const DATE = /^\d{4}-\d{2}-\d{2}$/
const HEURE = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?$/
function datesEntre(debut, fin) {
  if (!DATE.test(debut || '') || !DATE.test(fin || '')) throw new Error('Période indisponible')
  const debutMs = Date.parse(`${debut}T00:00:00Z`)
  const finMs = Date.parse(`${fin}T00:00:00Z`)
  if (!Number.isFinite(debutMs) || !Number.isFinite(finMs) ||
      new Date(debutMs).toISOString().slice(0, 10) !== debut ||
      new Date(finMs).toISOString().slice(0, 10) !== fin ||
      finMs < debutMs || finMs - debutMs > 365 * 86400000) throw new Error('Période indisponible')
  const jours = []
  for (let t = debutMs; t <= finMs; t += 86400000) jours.push(new Date(t).toISOString().slice(0, 10))
  return jours
}
function lireJour(horaire) {
  if (!horaire || !['inconnu', 'aucun', 'connu'].includes(horaire.etat)) throw new Error('Horaire indisponible')
  if (horaire.etat !== 'connu') return { etat: horaire.etat, mode: horaire.mode || null }
  if (!['general', 'modele', 'personnel'].includes(horaire.mode) ||
      !HEURE.test(horaire.debut || '') || !HEURE.test(horaire.fin || '') || horaire.debut.slice(0, 5) === horaire.fin.slice(0, 5) ||
      !Array.isArray(horaire.jours) || horaire.jours.length === 0 ||
      !horaire.jours.every(j => Number.isInteger(j) && j >= 1 && j <= 7) ||
      typeof horaire.pause !== 'boolean' ||
      (horaire.bascule != null && !HEURE.test(horaire.bascule)) ||
      (horaire.tolerance_minutes != null && (!Number.isInteger(horaire.tolerance_minutes) || horaire.tolerance_minutes < 0)) ||
      (horaire.pause && (!HEURE.test(horaire.pause_debut || '') || !HEURE.test(horaire.pause_fin || '') || horaire.pause_debut.slice(0, 5) === horaire.pause_fin.slice(0, 5)))) {
    throw new Error('Horaire incomplet')
  }
  return { etat: 'connu', mode: horaire.mode, plan: {
    start_time: horaire.debut, end_time: horaire.fin, work_days: horaire.jours,
    has_break: horaire.pause, break_start: horaire.pause_debut || null,
    break_end: horaire.pause_fin || null, bascule: horaire.bascule
      ? Number(horaire.bascule.slice(0, 2)) * 60 + Number(horaire.bascule.slice(3, 5)) : 0,
    late_tolerance_minutes: horaire.tolerance_minutes ?? null,
    grilleId: horaire.modele_id || null, grilleNom: horaire.nom || null,
    sourcePlanning: horaire.mode === 'general' ? 'defaut' : horaire.mode === 'modele' ? 'affecte' : 'personnalise',
  } }
}
// Toutes les interfaces partagent le même contrôle de complétude : même en cas
// de réponse partielle, pas de repli implicite sur les horaires actuels.
function lirePeriode(data, jours) {
  if (data?.ok === false) throw new Error('Planning indisponible')
  if (data?.etat === 'desactive') return { etat: 'desactive', jours: {} }
  if (data?.etat !== 'disponible' || !Array.isArray(data.jours) || data.jours.length !== jours.length) throw new Error('Planning incomplet')
  const parJour = {}
  for (let i = 0; i < jours.length; i++) {
    if (data.jours[i]?.jour !== jours[i]) throw new Error('Planning incomplet')
    parJour[jours[i]] = lireJour(data.jours[i].horaire)
  }
  return { etat: 'disponible', jours: parJour }
}
export async function chargerHorairesVersions(client, { enterpriseId, employeeId, debut, fin }) {
  const jours = datesEntre(debut, fin)
  if (!enterpriseId || !employeeId) throw new Error('Planning indisponible')
  const { data, error } = await client.rpc('encheck_horaire_versions_lire_periode', {
    p_enterprise: enterpriseId, p_employee: employeeId, p_debut: debut, p_fin: fin,
  })
  if (error) throw error
  return lirePeriode(data, jours)
}

// Dans le parcours salarié, seul le serveur détermine l'identité du titulaire.
export async function chargerHorairesSession(client, { jeton, debut, fin }) {
  const jours = datesEntre(debut, fin)
  if (typeof jeton !== 'string' || !jeton.trim() || jeton.length > 1024) throw new Error('Session indisponible')
  let reponse
  try {
    reponse = await client.rpc('encheck_horaires_versions_ma_session', {
      p_jeton: jeton, p_debut: debut, p_fin: fin,
    })
  } catch { throw new Error('Planning indisponible') }
  // Les erreurs des fournisseurs peuvent contenir la requête, donc le jeton.
  const { data, error } = reponse || {}
  if (error) throw new Error('Planning indisponible')
  if (data?.ok !== true) throw new Error('Session indisponible')
  return lirePeriode(data, jours)
}

// Une borne enrôlée peut demander une personne, mais le serveur vérifie son
// appartenance à l'entreprise associée au jeton à chaque requête.
export async function chargerHorairesBorne(client, { jeton, employeeId, debut, fin }) {
  const jours = datesEntre(debut, fin)
  if (typeof jeton !== 'string' || !jeton.trim() || jeton.length > 1024 || !employeeId) throw new Error('Borne indisponible')
  let reponse
  try {
    reponse = await client.rpc('encheck_horaires_versions_ma_borne', {
      p_jeton_borne: jeton, p_employee: employeeId, p_debut: debut, p_fin: fin,
    })
  } catch { throw new Error('Planning indisponible') }
  const { data, error } = reponse || {}
  if (error) throw new Error('Planning indisponible')
  if (data?.ok !== true) throw new Error('Borne indisponible')
  return lirePeriode(data, jours)
}
