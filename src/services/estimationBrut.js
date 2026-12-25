// ═══════════════════════════════════════════════════════════
// ESTIMATION DE BRUT EN DIRECT — calcul partagé
//
// Utilisé par la page Pointages (fiche employé en direct) et par
// l'accueil (carte « Pointés aujourd’hui »). Une seule formule :
//   taux horaire = salaire de base ÷ heures de référence
//   brut estimé  = taux horaire × temps travaillé (en heures)
// Ce module ne lit rien : l'appelant fournit les données.
// ═══════════════════════════════════════════════════════════

export const DIVISEUR_HORAIRE_PAR_DEFAUT = 173.33

/** Au-delà de ce délai sans sortie, la session ouverte n'est plus « en direct ». */
const SESSION_OUVERTE_MAX_SECONDES = 18 * 3600

/**
 * Taux horaire, ou null si l'estimation n'est pas fiable.
 * `lectureOk` = false quand les paramètres de paie n'ont pas pu être lus :
 * on ne devine pas un taux à partir d'un réglage absent.
 */
export function tauxHoraireDepuisSalaire({ salaireBase, hourlyDivisor, devise, lectureOk = true }) {
  const diviseur = Number(hourlyDivisor) || DIVISEUR_HORAIRE_PAR_DEFAUT
  const salaire = Number(salaireBase)
  if (!lectureOk || !(salaire > 0) || !(diviseur > 0) || !devise) return null
  return salaire / diviseur
}

/** Brut estimé pour une durée en secondes, ou null sans taux valable. */
export function brutEstime(tauxHoraire, secondesTravaillees) {
  const taux = Number(tauxHoraire)
  if (!Number.isFinite(taux) || taux <= 0) return null
  return taux * Math.max(0, Number(secondesTravaillees) || 0) / 3600
}

/**
 * Temps travaillé en direct : temps déjà clos + session ouverte en cours,
 * moins les pauses réelles prises pendant cette session.
 */
export function secondesTravaillees({ cumuleSecondes = 0, debutSessionMs = null, maintenantMs, pauseSecondes = 0 }) {
  const cumule = Math.max(0, Number(cumuleSecondes) || 0)
  if (!Number.isFinite(debutSessionMs)) return cumule
  const ecoulees = Math.max(0, Math.floor((maintenantMs - debutSessionMs) / 1000))
  return cumule + Math.max(0, ecoulees - Math.max(0, Number(pauseSecondes) || 0))
}

/**
 * Découpe les pointages d'une journée (un employé) en sessions entrée / sortie.
 * Retourne le cumul des sessions fermées, le début de la session ouverte
 * (si la dernière entrée n'a pas de sortie) et la première entrée.
 */
export function sessionsDuJour(pointages = []) {
  const triés = [...pointages]
    .filter((p) => p?.check_time && ['in', 'out'].includes(String(p.check_type).toLowerCase()))
    .sort((a, b) => new Date(a.check_time) - new Date(b.check_time))
  let cumuleSecondes = 0
  let debutSessionMs = null
  let premiereEntreeMs = null
  for (const p of triés) {
    const t = new Date(p.check_time).getTime()
    if (!Number.isFinite(t)) continue
    const type = String(p.check_type).toLowerCase()
    if (type === 'in') {
      if (premiereEntreeMs == null) premiereEntreeMs = t
      if (debutSessionMs == null) debutSessionMs = t
    } else if (debutSessionMs != null) {
      if (t > debutSessionMs) cumuleSecondes += Math.floor((t - debutSessionMs) / 1000)
      debutSessionMs = null
    }
  }
  return { cumuleSecondes, debutSessionMs, premiereEntreeMs }
}

/** La session ouverte est-elle encore « en direct » (et non une sortie oubliée) ? */
export function sessionEnDirect(debutSessionMs, maintenantMs) {
  return Number.isFinite(debutSessionMs) && (maintenantMs - debutSessionMs) / 1000 <= SESSION_OUVERTE_MAX_SECONDES
}
