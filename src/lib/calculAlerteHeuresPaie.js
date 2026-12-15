// Calcul pur pour un futur traitement serveur. Ce module NE lit aucune base et
// n'authentifie pas ses entrées. Ne jamais exposer ses paramètres au navigateur
// comme preuve d'une dette : le service doit charger lui-même toutes les sources.
import { heuresComplementairesPourPaie, valorisationComplementairesPourPaie } from './heuresComplementairesPaie'
import { heuresEnAttente } from './detteEnAttente'

const echec = (motif) => ({ ok: false, motif, heuresEnAttente: null })
const positif = (valeur) => valeur !== null && valeur !== undefined && valeur !== '' && Number.isFinite(Number(valeur)) && Number(valeur) > 0
const jourValide = (valeur) => {
  if (typeof valeur !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valeur)) return false
  const date = new Date(`${valeur}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === valeur
}

/**
 * Calcule l’attente du bulletin mensuel à partir des journées déjà
 * préparées par la paie. Une entrée manquante est inconnue, pas un zéro.
 * La disponibilité/complétude des données, la période et les droits doivent
 * être vérifiés PAR LE SERVEUR AVANT cet appel : ce module n'en apporte pas la
 * preuve et ne dépose aucune notification.
 */
export function calculerAttenteCommePaie({
  joursPourLegal, baremePays, heuresContractuelles, profil, settings,
  historique, taux, devise = 'XOF',
} = {}) {
  if (!Array.isArray(joursPourLegal) || !Array.isArray(historique)) return echec('sources_incompletes')
  if (!baremePays || baremePays.source !== 'pays' || !positif(baremePays.seuilHebdo)) return echec('bareme_inconnu')
  if (!positif(heuresContractuelles)) return echec('contrat_inconnu')
  const mode = profil?.salary_type || 'monthly'
  if (!profil || !['monthly', 'hourly', 'daily'].includes(mode)) return echec('type_de_paie_non_couvert')
  const base = mode === 'monthly' ? profil.base_salary : mode === 'hourly' ? profil.hourly_rate : profil.daily_rate
  if (!positif(base)) return echec('salaire_inconnu')
  if (!settings || settings.include_overtime_in_payroll !== true) return echec('calcul_paie_non_active')
  if (settings.hourly_divisor != null && !positif(settings.hourly_divisor)) return echec('diviseur_invalide')
  if (taux !== null && taux !== undefined && (typeof taux !== 'object' || Array.isArray(taux))) return echec('taux_invalide')
  if (historique.some((t) => !t || typeof t !== 'object' || Array.isArray(t) || !jourValide(String(t.date_effet || t.dateEffet || '').slice(0, 10)))) return echec('historique_invalide')
  const dates = new Set()
  for (const j of joursPourLegal) {
    if (!j || !jourValide(j.dateStr) || j.totalSeconds == null || j.totalSeconds === '' || !Number.isFinite(Number(j.totalSeconds)) || Number(j.totalSeconds) < 0 || dates.has(j.dateStr)) return echec('journees_invalides')
    dates.add(j.dateStr)
  }

  const hc = heuresComplementairesPourPaie({
    decompteHebdoLegal: true, joursPourLegal, baremePays, heuresContractuelles,
    tauxHeuresComplementaires: taux || null,
  })
  // Le bulletin horaire/journalier paie déjà une base de travail, mais son
  // moteur actuel ne traite pas les heures complémentaires comme le mensuel.
  // Il est donc faux d'affirmer qu'elles sont impayées, ou qu'un taux
  // recevable suffit à prouver leur règlement : on les signale À VÉRIFIER,
  // sans calculer de somme ni modifier les montants de paie.
  if (mode !== 'monthly') return {
    ok: true, heuresEnAttente: null, heuresAVerifier: hc.heures,
    heuresComplementaires: hc.heures, motif: 'traitement_paie_a_verifier',
  }
  const valorisation = valorisationComplementairesPourPaie({
    hc, historique, tauxHoraire: Number(profil.base_salary) / Number(settings.hourly_divisor || 173.33),
    taux: taux || null, devise,
  })
  const attente = heuresEnAttente(valorisation)
  return { ok: true, heuresEnAttente: attente, heuresAVerifier: attente, heuresComplementaires: hc.heures }
}
