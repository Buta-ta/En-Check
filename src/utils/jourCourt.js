// src/utils/jourCourt.js
// « 2026-10-05 » → « 5 oct. » — sans passer par Date, donc sans dépendre du
// fuseau du navigateur : une clé locale ne doit jamais glisser d'un jour.

const MOIS_COURTS = [
  'janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin',
  'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.',
]

export function jourCourt(cle) {
  const [annee, mois, jour] = String(cle || '').split('-').map(Number)
  if (!annee || !mois || !jour) return String(cle || '')
  return `${jour} ${MOIS_COURTS[mois - 1] || ''}`.trim()
}

/**
 * « 2026-12-13 » → « 2026-12-14 » : le lendemain d'une clé de jour.
 *
 * Utile pour dire QUAND un verdict tombera : une semaine qui finit le 13 est
 * complète le 14. On passe par `Date.UTC` — jamais par l'heure locale — pour
 * qu'aucune heure d'été ne fasse glisser la date d'un jour.
 */
export function jourSuivant(cle) {
  const [annee, mois, jour] = String(cle || '').split('-').map(Number)
  if (!annee || !mois || !jour) return String(cle || '')
  const d = new Date(Date.UTC(annee, mois - 1, jour + 1))
  const deux = (n) => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}-${deux(d.getUTCMonth() + 1)}-${deux(d.getUTCDate())}`
}
