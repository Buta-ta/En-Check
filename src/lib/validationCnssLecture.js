import { montantsEgauxCnss, sommeDecimaleCnss } from './decimalCnss'

// Lecture indicative uniquement. Elle ne prouve ni l'exhaustivité de la table
// ni la stabilité des données entre deux requêtes et n'autorise aucun export.
function canonique(v) {
  if (Array.isArray(v)) return `[${v.map(canonique).join(',')}]`
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canonique(v[k])}`).join(',')}}`
  return JSON.stringify(v)
}
function nombreEgal(a, b) {
  if (a == null || b == null) return a == null && b == null
  if ((typeof a !== 'number' && typeof a !== 'string') || (typeof b !== 'number' && typeof b !== 'string') || String(a).trim() === '' || String(b).trim() === '') return false
  const x = Number(a), y = Number(b)
  return Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= Number.MAX_SAFE_INTEGER && Math.abs(y) <= Number.MAX_SAFE_INTEGER && montantsEgauxCnss(a, b)
}

export function validationCorrespondAuBulletin(v, b, { enterpriseId, employeeId, debut, fin }) {
  const dateV = Date.parse(v?.bulletin_remise), dateB = Date.parse(b?.sent_at)
  return Boolean(v && b && v.id && v.auteur_id && typeof v.source === 'string' && v.source.trim().length >= 5 &&
    v.enterprise_id === enterpriseId && b.enterprise_id === enterpriseId && v.employee_id === employeeId && b.employee_id === employeeId &&
    v.bulletin_id === b.id && v.periode_debut === debut && v.periode_fin === fin && b.period_start === debut && b.period_end === fin &&
    b.is_deleted === false && b.status === 'sent' && Number.isFinite(dateV) && Number.isFinite(dateB) && dateV === dateB &&
    Number.isInteger(b.version) && b.version > 0 && nombreEgal(v.bulletin_version, b.version) &&
    nombreEgal(v.bulletin_brut, b.gross_salary) && nombreEgal(v.bulletin_jours, b.worked_days) && nombreEgal(v.bulletin_heures, b.worked_hours) &&
    (v.bulletin_type ?? null) === (b.details?.profile?.salary_type ?? null) &&
    canonique(v.bulletin_gains ?? null) === canonique(b.details?.earnings ?? null))
}

// Les validations sont ordonnées côté serveur par salarié, période et nature.
// Si la dernière ne correspond plus aux données lues, on ne revient pas à une
// décision plus ancienne : elle doit être revue explicitement.
function derniereValidation(validations, nature, { enterpriseId, employeeId, debut, fin }) {
  if (!Array.isArray(validations)) return null
  let derniere = null, numero = 0n, ambigu = false
  for (const v of validations) {
    if (v?.nature !== nature || v.enterprise_id !== enterpriseId || v.employee_id !== employeeId || v.periode_debut !== debut || v.periode_fin !== fin) continue
    if (typeof v.numero_ordre === 'number' && !Number.isSafeInteger(v.numero_ordre)) return null
    const texte = String(v.numero_ordre ?? '')
    if (!/^[1-9][0-9]*$/.test(texte)) return null
    const courant = BigInt(texte)
    if (courant > numero) { derniere = v; numero = courant; ambigu = false }
    else if (courant === numero) ambigu = true
  }
  return ambigu ? null : derniere
}

export function choisirRectificationCnss({ bulletins, validations, enterpriseId, employeeId, debut, fin }) {
  if (!Array.isArray(validations)) return { bulletin: null, raison: 'validations indisponibles' }
  const contexte = { enterpriseId, employeeId, debut, fin }
  const v = derniereValidation(validations, 'rectification', contexte)
  const b = v && bulletins.find(l => l.id === v.bulletin_id)
  if (!v || !validationCorrespondAuBulletin(v, b, contexte) || b.is_rectification !== true ||
      !b.original_payslip_id || v.original_id !== b.original_payslip_id) return { bulletin: null, raison: 'dernière validation absente, ambiguë ou périmée' }
  const original = bulletins.find(o => o.id === b.original_payslip_id)
  if (!original || original.is_rectification !== false || original.is_deleted !== false || original.enterprise_id !== enterpriseId ||
      original.employee_id !== employeeId || original.period_start !== debut || original.period_end !== fin) return { bulletin: null, raison: 'original inaccessible ou incohérent' }
  // Une rectification ne justifie pas d'ignorer un autre bulletin courant :
  // seul son original peut être remplacé sans double comptage.
  if (bulletins.some(o => o.id !== original.id && o.is_rectification !== true && o.is_deleted === false && o.est_vivant === true)) {
    return { bulletin: null, raison: 'autre bulletin courant non rattaché à la rectification' }
  }
  return { bulletin: b, raison: null }
}

export function quantiteConfirmeeCnss({ bulletin, validations, nature, enterpriseId, employeeId, debut, fin }) {
  if (!['jours', 'heures'].includes(nature)) return null
  const contexte = { enterpriseId, employeeId, debut, fin }
  const v = derniereValidation(validations, nature, contexte)
  if (!v || !validationCorrespondAuBulletin(v, bulletin, contexte) || v.valeur == null || String(v.valeur).trim() === '') return null
  const n = sommeDecimaleCnss([v.valeur])
  return n !== null && n >= 0 && n <= 1000 ? { valeur: n, source: v.source, auteurId: v.auteur_id } : null
}

// Une confirmation humaine complète le profil historique sans modifier le
// bulletin. Une confirmation plus récente périmée ne réactive pas l'ancienne.
export function profilConfirmeCnss({ bulletin, validations, enterpriseId, employeeId, debut, fin }) {
  if (!Array.isArray(validations)) return { etat: 'indisponible' }
  const contexte = { enterpriseId, employeeId, debut, fin }
  const existe = validations.some(v => v?.nature === 'profil' && v.enterprise_id === enterpriseId &&
    v.employee_id === employeeId && v.periode_debut === debut && v.periode_fin === fin)
  if (!existe) return { etat: 'absent' }
  const v = derniereValidation(validations, 'profil', contexte)
  if (!v || !validationCorrespondAuBulletin(v, bulletin, contexte) || !['monthly', 'hourly', 'daily'].includes(v.valeur_texte)) return { etat: 'invalide' }
  return { etat: 'confirme', type: v.valeur_texte, source: v.source, auteurId: v.auteur_id }
}

// Le dernier classement confirmé s'applique à la liste CNSS uniquement. Les
// montants et le bulletin conservés ne sont jamais remplacés.
export function gainsConfirmesCnss({ bulletin, validations, enterpriseId, employeeId, debut, fin }) {
  if (!Array.isArray(validations)) return { etat: 'indisponible' }
  const contexte = { enterpriseId, employeeId, debut, fin }
  const existe = validations.some(v => v?.nature === 'gains' && v.enterprise_id === enterpriseId && v.employee_id === employeeId && v.periode_debut === debut && v.periode_fin === fin)
  if (!existe) return { etat: 'absent' }
  const v = derniereValidation(validations, 'gains', contexte)
  const gains = bulletin?.details?.earnings
  if (!v || !validationCorrespondAuBulletin(v, bulletin, contexte) || v.confirmation_employeur !== true || !Array.isArray(gains) || !Array.isArray(v.valeur_gains) || gains.length !== v.valeur_gains.length || !gains.length) return { etat: 'invalide' }
  const rubriques = ['brut', 'rappel', 'retraite', 'licenciement', 'autres']
  if (v.valeur_gains.some(c => !c || !rubriques.includes(c.rubrique) || (c.rubrique === 'rappel' && (!Array.isArray(c.periodes) || !c.periodes.length)))) return { etat: 'invalide' }
  return { etat: 'confirme', gains: gains.map((g, i) => ({ ...g, cnss_rubrique: v.valeur_gains[i].rubrique, cnss_periodes_rappel: v.valeur_gains[i].rubrique === 'rappel' ? v.valeur_gains[i].periodes : null })), source: v.source, auteurId: v.auteur_id }
}
