import { preparerCorrectionTemps } from './variablesPaieTemps'

/**
 * Convertit la réponse de lecture sécurisée en paramètres du moteur, sans
 * écriture ni repli silencieux. Le raccordement à une RPC n'est pas activé.
 */
export function adapterCorrectionsTemps(lignes, { enterpriseId, periodStart, periodEnd, employees }) {
  if (!Array.isArray(lignes) || lignes.length > 2000 || !enterpriseId || !periodStart || !periodEnd || periodStart > periodEnd || !Array.isArray(employees)) throw new Error('Lecture des corrections de temps invalide.')
  const idsEmployes = new Set(employees.map(e => e?.id))
  if (idsEmployes.has(undefined) || idsEmployes.has(null) || idsEmployes.size !== employees.length) throw new Error('Périmètre des salariés incohérent.')
  const resultat = new Map(), ids = new Set(), cles = new Set()
  for (const l of lignes) {
    if (!l || typeof l !== 'object' || typeof l.id !== 'string' || !l.id || ids.has(l.id) || l.enterprise_id !== enterpriseId || l.period_start !== periodStart || l.period_end !== periodEnd || !idsEmployes.has(l.employee_id)) throw new Error('Correction de temps hors périmètre ou répétée.')
    if (typeof l.lot_id !== 'string' || !l.lot_id || typeof l.created_by !== 'string' || !l.created_by || typeof l.source !== 'string' || !l.source.trim()) throw new Error('Provenance des corrections indisponible.')
    const provenance = { id: l.id, lotId: l.lot_id, auteur: l.created_by, source: l.source }
    ids.add(l.id)
    if (!['absence', 'heures_supplementaires'].includes(l.nature) || !['remplacement', 'ajustement'].includes(l.action) || typeof l.base !== 'number' || typeof l.quantite !== 'number' || typeof l.motif !== 'string') throw new Error('Correction de temps illisible.')
    const cle = JSON.stringify([l.employee_id, l.nature, l.lundi ?? null, l.palier ?? null])
    if (cles.has(cle)) throw new Error('Correction de temps répétée.')
    cles.add(cle)
    const corrections = resultat.get(l.employee_id) || []
    if (l.nature === 'absence') {
      if (l.lundi != null || l.palier != null || corrections.some(c => c.type === 'absence')) throw new Error('Correction d’absence ambiguë.')
      preparerCorrectionTemps({ type: 'absence', action: l.action, base: l.base, quantite: l.quantite, motif: l.motif })
      corrections.push({ type: 'absence', action: l.action, base: l.base, quantite: l.quantite, motif: l.motif, provenance })
    } else {
      if (typeof l.lundi !== 'string' || !['palier1', 'palier2'].includes(l.palier)) throw new Error('Correction d’heures incomplète.')
      preparerCorrectionTemps({ type: 'heures_supplementaires', action: l.action, base: l.base, quantite: l.quantite, qualification: l.palier, motif: l.motif })
      let correction = corrections.find(c => c.type === 'heures_supplementaires')
      if (!correction) { correction = { type: 'heures_supplementaires', lignes: [] }; corrections.push(correction) }
      correction.lignes.push({ lundi: l.lundi, palier: l.palier, action: l.action, base: l.base, minutes: l.quantite, motif: l.motif, provenance })
    }
    resultat.set(l.employee_id, corrections)
  }
  return resultat
}
