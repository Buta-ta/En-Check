// Gestionnaire pur appelé uniquement par la fonction Edge privilégiée. Aucun
// identifiant, compteur ou calcul n'est accepté depuis le corps HTTP.
import { creerAdaptateurNotificationsHeures } from './chargementSourcesNotificationsHeures'
import { traiterAlerteHeures } from './traitementAlerteHeures'

function secretIdentique(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
  let difference = 0
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return difference === 0
}

export function creerHandlerNotificationsHeures({ client, secret, limite = 5 } = {}) {
  return async function handler(req) {
    if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
    if (typeof secret !== 'string' || secret.length < 32 || !secretIdentique(req.headers.get('x-notifications-secret') || '', secret)) return new Response('Unauthorized', { status: 401 })
    try {
      if (!Number.isInteger(limite) || limite < 1 || limite > 20) throw new Error('Configuration invalide')
      const planification = await client.rpc('encheck_heures_planifier')
      if (planification.error) throw new Error('Planification indisponible')
      const file = await client.rpc('encheck_heures_file_reclamer', { p_limite: limite })
      if (file.error || !Array.isArray(file.data) || file.data.length > limite) throw new Error('File indisponible')
      const adaptateur = creerAdaptateurNotificationsHeures(client)
      let echecs = 0
      for (const ligne of file.data) {
        const periode = typeof ligne.periode === 'string' && /^\d{4}-\d{2}-01$/.test(ligne.periode) ? ligne.periode.slice(0, 7) : null
        const resultat = await traiterAlerteHeures(adaptateur, {
          entrepriseId: ligne.enterprise_id, periode, revision: ligne.revision, bail: ligne.jeton,
        })
        if (!resultat.ok) echecs++
      }
      // Aucun identifiant d'entreprise, salarié, résultat de paie ou secret.
      return Response.json({ ok: echecs === 0, traites: file.data.length, echecs }, { status: echecs ? 503 : 200 })
    } catch {
      return Response.json({ ok: false, error: 'Traitement indisponible' }, { status: 503 })
    }
  }
}
