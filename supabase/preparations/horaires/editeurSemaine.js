// Contrat préparatoire pour la vraie modale. Les RPC restent privées et aucune
// utilisation dans Planning n'est activée tant que tous les clients ne sont
// pas migrés. Les identifiants bigint sont conservés comme chaînes.
import { preparerSemaine } from '../../../src/components/planning/preparation/semaine.js'

function dateValide(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const d = new Date(`${date}T00:00:00Z`)
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === date
}
function versionValide(id) { return typeof id === 'string' && /^[1-9]\d*$/.test(id) }
async function appel(client, nom, params) {
  let resultat
  try { resultat = await client.rpc(nom, params) } catch { throw new Error('Planning indisponible') }
  if (!resultat || resultat.error) throw new Error('Planning indisponible')
  return resultat.data
}

export async function chargerEditeurSemaine(client, { enterpriseId, employeeId = null }) {
  if (!enterpriseId || (employeeId !== null && !employeeId)) throw new Error('Planning indisponible')
  const data = await appel(client, 'encheck_semaine_prototype_editeur', { p_enterprise: enterpriseId, p_employee: employeeId })
  if (!data || !dateValide(data.date_minimale) || !Object.hasOwn(data, 'version')) throw new Error('Planning indisponible')
  if (data.version === null) return { dateMinimale: data.date_minimale, version: null }
  const v = data.version
  const modes = employeeId === null ? ['general'] : ['personnel', 'herite', 'modele']
  if (!versionValide(v.id) || !dateValide(v.effet_le) || !modes.includes(v.mode)) throw new Error('Planning indisponible')
  if ((v.mode === 'modele') !== (typeof v.modele_id === 'string' && v.modele_id.length > 0)) throw new Error('Planning indisponible')
  let jours = null
  if (v.mode === 'general' || v.mode === 'personnel') {
    const resultat = preparerSemaine(v.jours)
    if (resultat.erreurs.length) throw new Error('Planning indisponible')
    jours = resultat.jours
  } else if (v.jours !== null) throw new Error('Planning indisponible')
  return { dateMinimale: data.date_minimale, version: { id: v.id, effet: v.effet_le, mode: v.mode, jours, modeleId: v.modele_id } }
}

// L'exception est indépendante de l'affectation habituelle. Une annulation
// est une version elle aussi : son identifiant doit être envoyé à l'écriture
// suivante pour ne pas écraser une décision concurrente.
export async function chargerException(client, { enterpriseId, employeeId, jour }) {
  if (!enterpriseId || !employeeId || !dateValide(jour)) throw new Error('Planning indisponible')
  const data = await appel(client, 'encheck_exception_prototype_editeur', { p_enterprise: enterpriseId, p_employee: employeeId, p_jour: jour })
  if (!data || data.jour !== jour || !dateValide(data.date_minimale) || !Object.hasOwn(data, 'version')) throw new Error('Planning indisponible')
  if (data.version === null) return { jour, dateMinimale: data.date_minimale, version: null }
  const v = data.version
  if (!versionValide(v.id) || typeof v.supprime !== 'boolean') throw new Error('Planning indisponible')
  let jours = null
  if (v.supprime) {
    if (v.jours !== null) throw new Error('Planning indisponible')
  } else {
    const resultat = preparerSemaine(v.jours)
    if (resultat.erreurs.length) throw new Error('Planning indisponible')
    jours = resultat.jours
  }
  return { jour, dateMinimale: data.date_minimale, version: { id: v.id, supprime: v.supprime, jours } }
}

export async function enregistrerException(client, { enterpriseId, employeeId, jour, jours, version }) {
  if (!enterpriseId || !employeeId || !dateValide(jour) || (version !== null && !versionValide(version))) throw new Error('Planning indisponible')
  const resultat = preparerSemaine(jours)
  if (resultat.erreurs.length) throw new Error('Semaine invalide')
  const data = await appel(client, 'encheck_semaine_prototype_ecrire', {
    p_enterprise: enterpriseId, p_employee: employeeId, p_effet: jour, p_portee: 'jour', p_mode: 'personnel',
    p_jours: resultat.jours, p_attendu: version, p_modele: null,
  })
  if (data == null) throw new Error('Planning indisponible')
}

export async function annulerException(client, { enterpriseId, employeeId, jour, version }) {
  if (!enterpriseId || !employeeId || !dateValide(jour) || !versionValide(version)) throw new Error('Planning indisponible')
  const data = await appel(client, 'encheck_exception_prototype_annuler', {
    p_enterprise: enterpriseId, p_employee: employeeId, p_jour: jour, p_attendu: version,
  })
  if (data == null) throw new Error('Planning indisponible')
}

export async function utiliserSemaineGenerale(client, { enterpriseId, employeeId, effet, version }) {
  if (!enterpriseId || !employeeId || !dateValide(effet) || (version !== null && !versionValide(version))) throw new Error('Planning indisponible')
  const data = await appel(client, 'encheck_semaine_reprendre_general', {
    p_enterprise: enterpriseId, p_employee: employeeId, p_effet: effet, p_attendu: version,
  })
  if (data == null) throw new Error('Planning indisponible')
}

export async function enregistrerSemaine(client, { enterpriseId, employeeId = null, effet, jours, version }) {
  if (!enterpriseId || (employeeId !== null && !employeeId) || !dateValide(effet) || (version !== null && !versionValide(version))) throw new Error('Planning indisponible')
  const resultat = preparerSemaine(jours)
  if (resultat.erreurs.length) throw new Error('Semaine invalide')
  const data = await appel(client, 'encheck_semaine_prototype_ecrire', {
    p_enterprise: enterpriseId, p_employee: employeeId, p_effet: effet,
    p_portee: 'semaine', p_mode: employeeId === null ? 'general' : 'personnel',
    p_jours: resultat.jours, p_attendu: version, p_modele: null,
  })
  // Après succès, relire la version plutôt que de s'appuyer sur un bigint
  // arrondi par le transport JSON. En cas d'erreur, ne jamais simuler un succès.
  if (data == null) throw new Error('Planning indisponible')
}
