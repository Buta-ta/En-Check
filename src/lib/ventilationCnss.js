import { montantsEgauxCnss, sommeDecimaleCnss } from './decimalCnss'

// Ventilation à partir des lignes de gains conservées dans le bulletin.
// Un libellé n'est pas une preuve : seules les qualifications explicites
// sont utilisées, et un écart de brut bloque la préparation.
const rubriques = new Set(['brut', 'rappel', 'retraite', 'licenciement', 'autres'])
const valeur = v => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v !== 'string' || !/^-?\d+(?:\.\d+)?$/.test(v.trim())) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
const dateValide = v => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(`${v}T00:00:00Z`)
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v
}

export function ventilerBulletinCnss(bulletin) {
  const gains = bulletin?.details?.earnings
  const brut = valeur(bulletin?.gross_salary)
  const anomalies = []
  const composants = { brut: [], rappel: [], retraite: [], licenciement: [], autres: [] }
  const periodes = []
  if (!Array.isArray(gains) || !gains.length || brut === null || brut < 0) {
    return { ok: false, anomalies: ['Détail des gains ou brut indisponible.'], ventilation: null }
  }
  for (const [index, ligne] of gains.entries()) {
    // Le serveur ne traite que des nombres JSON, jamais des chaînes de gain.
    const somme = typeof ligne?.amount === 'number' ? valeur(ligne.amount) : null
    if (somme === null || somme < 0) {
      anomalies.push(`Ligne ${index + 1} : montant absent ou négatif à traiter.`)
      continue
    }
    if (somme === 0) continue
    const categorie = ligne?.cnss_rubrique
    if (!rubriques.has(categorie)) {
      anomalies.push(`Ligne ${index + 1} : rubrique CNSS non qualifiée.`)
      continue
    }
    if (categorie === 'rappel') {
      const plages = ligne.cnss_periodes_rappel
      if (!Array.isArray(plages) || !plages.length || plages.some(p => !dateValide(p?.debut) || !dateValide(p?.fin) || p.debut > p.fin)) {
        anomalies.push(`Ligne ${index + 1} : période de rappel invalide ou absente.`)
        continue
      }
      periodes.push(...plages.map(p => ({ debut: p.debut, fin: p.fin })))
    }
    composants[categorie].push(somme)
  }
  const result = Object.fromEntries(Object.entries(composants).map(([cle, valeurs]) => [cle, sommeDecimaleCnss(valeurs)]))
  if (Object.values(result).some(v => v === null)) anomalies.push('Montant de gain trop précis ou hors limites pour la liste CNSS.')
  const total = sommeDecimaleCnss(Object.values(result))
  if (!anomalies.length && (total === null || !montantsEgauxCnss(total, bulletin.gross_salary))) anomalies.push('Les gains ventilés ne correspondent pas au brut enregistré.')
  if (anomalies.length) return { ok: false, anomalies, ventilation: null }
  const format = date => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`
  return { ok: true, anomalies: [], totalPaie: brut, ventilation: {
    ...result, periodeRappel: periodes.map(p => `Du ${format(p.debut)} au ${format(p.fin)}`).join(' et '),
  } }
}

// Ne qualifie automatiquement que les codes produits par le moteur de paie
// dont la nature est explicite. Les primes paramétrables et imports doivent
// porter leur propre qualification : on ne déduit jamais du libellé.
const salairesConnus = new Set(['base_salary', 'regular_hours', 'regular_days', 'holiday_days', 'guaranteed_minimum', 'overtime_normal', 'overtime_major', 'overtime_sunday', 'overtime_holiday', 'overtime_normal_hours', 'overtime_major_hours', 'sunday_hours', 'holiday_hours'])
const primesProfil = new Set(['transport_allowance', 'housing_allowance', 'fixed_bonus'])
export function qualifierGainsConnusCnss(gains, pays) {
  if (!Array.isArray(gains)) return gains
  if (pays !== 'BJ') return gains
  return gains.map(ligne => {
    if (!ligne || ligne.cnss_rubrique) return ligne
    if (ligne.source === 'profile' && ligne.code === 'base_salary') return { ...ligne, cnss_rubrique: 'brut' }
    if (ligne.source === 'profile' && primesProfil.has(ligne.code)) return { ...ligne, cnss_rubrique: 'autres' }
    if (ligne.source === 'encheck' && salairesConnus.has(ligne.code)) return { ...ligne, cnss_rubrique: 'brut' }
    return ligne
  })
}
