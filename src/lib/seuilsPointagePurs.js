// Primitives de paie partagées, sans accès à la base.

export const SEUILS_PAR_DEFAUT = {
  oubliSortieHeures: 12,
  plafondInventionHeures: 12,
  dureeMinimaleSessionMinutes: 30,
  margeApresSortieEstimeeMinutes: 30,
  appariementHeures: 16,
  //  Règle « garde de nuit » (arbitrage n°2, cas Hippo 15→16/10) : une sortie
  //  réelle pointée avant 06:00 le lendemain appartient à la garde ouverte la
  //  veille, même au-delà de la tolérance d'appariement, dans la limite de ce
  //  plafond. Deux VRAIS badges ne doivent pas se perdre parce qu'un chef est
  //  resté 16 h 19 au bureau. Le plafond empêche de coller deux journées
  //  différentes (au-delà de 22 h, ce n'est plus une garde, c'est un oubli).
  gardeMaxHeures: 22,
  seuilRebondSecondes: 60,
  clusterFenetreMinutes: 90,
  clusterFenetreJours: 28,
  clusterNbMin: 5,
  clusterIqrMaxMinutes: 45,
  nudgeApresMinutes: 20,
  delaiContestationHeures: 48,
  //  🌙 Repos entre deux journées. `null` = NON CONFIGURÉ : le moteur ne
  //  mesure alors rien et le dit, plutôt que d'appliquer une valeur choisie
  //  par un développeur. Une valeur légale demande une source (D5).
  reposQuotidienHeures: null,
  //  📊 Bornes de lecture du taux de charge mensuel (affichage, PAS de la paie).
  //  Elles étaient écrites en dur (110 / 70) au milieu du calcul : impossible de
  //  les ajuster sans toucher au code, et invisibles pour qui configure.
  surchargePourcent: 110,
  sousUtilisationPourcent: 70,
  modeEstimation: 'ombre',
  //  Seuils de PAUSE — réglés depuis Configuration pointeuse → Temps de travail.
  //  Le plafond était déjà lu par le moteur (`20261016000004:581`, défaut 120)
  //  sans être semé ni réglable ; la tolérance est née de la décision du
  //  17/11/2026 (« 15 minutes de tolérance pour le seuil de dépassement »).
  //  ⚠ Ce n'est PAS `late_tolerance_minutes` (retard d'arrivée, grille horaire) :
  //  deux grandeurs différentes, deux écrans différents.
  pauseToleranceMinutes: 15,
  pauseDureeMaxMinutes: 120,
}

export function estEstimationNonValidee(att) {
  if (!att) return false
  if (att.is_auto_closed !== true && att.is_auto_closed !== 'true') return false
  if (att.estimation_remplacee_le) return true   // périmée : jamais payable
  return !att.estimation_validee_le
}

export function estRebondNeutralise(att) {
  return !!att && att.anomalie === 'rebond_qr'
}

export const BORNE_APPLICATION_ESTIMATION = '2026-10-16'

export function filtrerPointagesPayables(attendances) {
  return (attendances || []).filter((a) => {
    if (estRebondNeutralise(a)) return false
    if (estEstimationNonValidee(a)) {
      //  B1 — NON-RÉTROACTIVITÉ : avant la mise en service du cadre
      //  (16/10/2026 EXCLUS), comportement historique, ces heures ont été
      //  payées de bonne foi : comptées. Une ligne SANS date n'est pas
      //  « avant la borne » : inconnue = stricte (jamais payée).
      return Boolean(a.check_time) && String(a.check_time) < BORNE_APPLICATION_ESTIMATION
    }
    return true
  })
}

