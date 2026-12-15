// Préparation déterministe des journées du bulletin à partir de sources déjà
// chargées par un serveur de confiance. Ce module n'effectue aucune lecture,
// n'authentifie personne et ne prouve pas que le chargement était complet.
import { minutesTravailleesParJour } from '../services/minuteJournee'
import { heuresHebdomadairesDepuisMensuel } from './contratTravail'
import { baremeHebdomadaire } from './decompteHebdomadaire'
import { DOMAINE_HS, reglesPays } from './conformiteTempsTravail'
import { calculerAttenteCommePaie } from './calculAlerteHeuresPaie'

const invalide = (motif) => ({ ok: false, motif, heuresEnAttente: null })
const jourValide = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s
}

/**
 * Calque la préparation de PayrollService.getEmployeeEnCheckData : journées
 * associées à la date de l'entrée, arrondi quotidien des minutes, dimanche et
 * jours fériés. Pointages et jours fériés doivent couvrir la MÊME période que
 * celle du bulletin. Ne jamais utiliser cette fonction comme API navigateur.
 */
export function preparerAlerteHeuresPaie({
  entrepriseId, employe, profil, settings, pointages, feries,
  seuils, countryCode, historique, taux, debut, fin,
} = {}) {
  if (!entrepriseId || !employe?.id || employe.enterprise_id !== entrepriseId || profil?.employee_id !== employe.id || profil?.enterprise_id !== entrepriseId) return invalide('perimetre_invalide')
  if (!jourValide(debut) || !jourValide(fin) || debut > fin) return invalide('periode_invalide')
  if (!Array.isArray(pointages) || !Array.isArray(feries) || !Array.isArray(historique)) return invalide('sources_incompletes')
  if (!seuils || !Number.isFinite(Number(seuils.appariementHeures)) || Number(seuils.appariementHeures) <= 0) return invalide('seuil_inconnu')
  if (typeof countryCode !== 'string' || !countryCode.trim()) return invalide('pays_inconnu')
  const ids = new Set()
  for (const p of pointages) {
    if (!p || !p.id || ids.has(p.id) || p.employee_id !== employe.id || p.enterprise_id !== entrepriseId || !['in', 'out'].includes(p.check_type)
      || !['is_auto_closed', 'anomalie', 'estimation_validee_le', 'estimation_remplacee_le'].every((cle) => Object.hasOwn(p, cle))
      || ![true, false, null].includes(p.is_auto_closed)
      || ![p.anomalie, p.estimation_validee_le, p.estimation_remplacee_le].every((v) => v === null || typeof v === 'string')
      || typeof p.check_time !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(p.check_time) || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(p.check_time) || !jourValide(p.check_time.slice(0, 10)) || !Number.isFinite(Date.parse(p.check_time))
      || p.check_time.slice(0, 10) < debut || p.check_time.slice(0, 10) > fin) return invalide('pointages_invalides')
    ids.add(p.id)
  }
  if (feries.some((f) => !f || !jourValide(f.date))) return invalide('feries_invalides')
  const joursFeries = new Set(feries.map((f) => f.date))
  const minutes = minutesTravailleesParJour({ attendances: pointages, employeeId: employe.id, seuils })
  const joursPourLegal = Object.entries(minutes).filter(([, n]) => n > 0).map(([dateStr, n]) => ({
    dateStr,
    totalSeconds: n * 60,
    estDimanche: new Date(`${dateStr}T12:00:00Z`).getUTCDay() === 0,
    estFerie: joursFeries.has(dateStr),
  }))
  const baremePays = baremeHebdomadaire(reglesPays(countryCode, DOMAINE_HS))
  const heuresContractuelles = heuresHebdomadairesDepuisMensuel(profil.contract_hours_per_month)
  return calculerAttenteCommePaie({
    joursPourLegal, baremePays, heuresContractuelles, profil, settings,
    historique, taux, devise: settings?.currency || 'XOF',
  })
}
