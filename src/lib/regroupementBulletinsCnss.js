import { montantsEgauxCnss, sommeDecimaleCnss } from './decimalCnss'

// Calcul préparatoire uniquement : la confirmation et les validations doivent
// provenir d'un historique serveur fiable. Ne sauvegarde et n'exporte rien.
const dateValide = s => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const date = new Date(`${s}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === s
}
const texte = s => typeof s === 'string' && s.trim().length > 0
const colonnes = ['brut', 'rappel', 'retraite', 'licenciement', 'autres']
const somme = valeurs => {
  const n = sommeDecimaleCnss(valeurs)
  if (n === null || n < 0) throw new Error('Montant ou quantité invalide pour le regroupement.')
  return n
}

/** Regroupe des bulletins distincts déjà qualifiés, sans modifier leurs données. */
export function regrouperBulletinsPartielsCnss({ enterpriseId, employeeId, debut, fin, bulletins, confirmation }) {
  if (!texte(enterpriseId) || !texte(employeeId) || !dateValide(debut) || !dateValide(fin) || debut > fin ||
      debut.slice(0, 7) !== fin.slice(0, 7) || debut.slice(8) !== '01' ||
      new Date(`${fin}T00:00:00Z`).getUTCDate() !== new Date(Date.UTC(Number(fin.slice(0, 4)), Number(fin.slice(5, 7)), 0)).getUTCDate() ||
      !Array.isArray(bulletins) || bulletins.length < 2) {
    throw new Error('Salarié, mois ou bulletins du regroupement invalides.')
  }
  if (!confirmation || confirmation.confirmationEmployeur !== true || !texte(confirmation.source) ||
      !texte(confirmation.auteurId) || !Number.isFinite(Date.parse(confirmation.date)) || !Array.isArray(confirmation.bulletinIds)) {
    throw new Error('Confirmation employeur tracée requise pour le regroupement.')
  }
  const ordonnes = [...bulletins].sort((a, b) => String(a?.period_start).localeCompare(String(b?.period_start)))
  const ids = new Set(ordonnes.map(b => b?.id))
  const confirmes = new Set(confirmation.bulletinIds)
  if (ids.size !== bulletins.length || confirmes.size !== bulletins.length || confirmation.bulletinIds.length !== bulletins.length ||
      [...ids].some(id => !texte(id) || !confirmes.has(id))) throw new Error('Bulletins confirmés différents ou en double.')
  const type = ordonnes[0]?.typeConfirme
  if (!['monthly', 'hourly', 'daily'].includes(type)) throw new Error('Type de paie non vérifié.')
  let finPrecedente = null
  for (const b of ordonnes) {
    if (b.enterprise_id !== enterpriseId || b.employee_id !== employeeId || b.is_deleted !== false || b.est_vivant !== true ||
        b.is_rectification !== false || b.status !== 'sent' || !Number.isFinite(Date.parse(b.sent_at)) ||
        !Number.isInteger(b.version) || b.version < 1 || !dateValide(b.period_start) || !dateValide(b.period_end) ||
        b.period_start < debut || b.period_end > fin || b.period_start > b.period_end ||
        (finPrecedente !== null && b.period_start <= finPrecedente)) {
      throw new Error('Bulletin non remis, ambigu, hors mois ou périodes chevauchantes.')
    }
    finPrecedente = b.period_end
    if (b.typeConfirme !== type || !texte(b.sourceProfil) || !b.quantiteConfirmee || !texte(b.quantiteConfirmee.source)) {
      throw new Error('Type ou quantité des bulletins non vérifiés.')
    }
    somme([b.quantiteConfirmee.valeur])
    const v = b.ventilation
    if (!v || colonnes.some(k => sommeDecimaleCnss([v[k]]) === null || Number(v[k]) < 0) ||
        !montantsEgauxCnss(somme(colonnes.map(k => v[k])), b.gross_salary) ||
        (Number(v.rappel) > 0 && !texte(v.periodeRappel))) {
      throw new Error('Ventilation du bulletin incomplète ou différente de la paie.')
    }
  }
  const ventilation = Object.fromEntries(colonnes.map(k => [k, somme(ordonnes.map(b => b.ventilation[k]))]))
  ventilation.periodeRappel = ordonnes.map(b => b.ventilation.periodeRappel).filter(texte).join(' et ')
  return {
    employeeId, type, bulletinIds: ordonnes.map(b => b.id),
    quantite: somme(ordonnes.map(b => b.quantiteConfirmee.valeur)),
    totalPaie: somme(ordonnes.map(b => b.gross_salary)), ventilation,
    confirmation: { source: confirmation.source.trim(), auteurId: confirmation.auteurId, date: confirmation.date, confirmationEmployeur: true },
  }
}

// Les données navigateur restent indicatives : un événement périmé ou ambigu
// ne doit jamais être remplacé silencieusement par une ancienne confirmation.
function canonique(v) {
  if (Array.isArray(v)) return `[${v.map(canonique).join(',')}]`
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canonique(v[k])}`).join(',')}}`
  return JSON.stringify(v)
}
function nombreEgal(a, b) { return a == null || b == null ? a == null && b == null : montantsEgauxCnss(a, b) }

export function lireConfirmationRegroupementCnss({ regroupements, bulletins, enterpriseId, employeeId, debut, fin }) {
  if (!Array.isArray(regroupements)) return null
  let dernier = null, ordre = 0n, ambigu = false
  for (const r of regroupements) {
    if (r?.enterprise_id !== enterpriseId || r.employee_id !== employeeId || r.periode_debut !== debut || r.periode_fin !== fin) continue
    if ((typeof r.numero_ordre === 'number' && !Number.isSafeInteger(r.numero_ordre)) || !/^[1-9][0-9]*$/.test(String(r.numero_ordre ?? ''))) return null
    const n = BigInt(r.numero_ordre)
    if (n > ordre) { dernier = r; ordre = n; ambigu = false } else if (n === ordre) ambigu = true
  }
  if (!dernier || ambigu || dernier.confirmation_employeur !== true || !texte(dernier.source) || !texte(dernier.auteur_id) ||
      !Number.isFinite(Date.parse(dernier.cree_le)) || !Array.isArray(dernier.bulletins) || dernier.bulletins.length < 2) return null
  const courants = bulletins.filter(b => b.employee_id === employeeId && b.enterprise_id === enterpriseId && b.is_deleted !== true &&
    b.period_start && b.period_end && b.period_start <= fin && b.period_end >= debut && (b.est_vivant === true || b.is_rectification === true))
  if (courants.some(b => b.is_rectification === true) || courants.length !== dernier.bulletins.length) return null
  const parId = new Map(courants.map(b => [b.id, b]))
  if (parId.size !== courants.length || new Set(dernier.bulletins.map(b => b.id)).size !== dernier.bulletins.length) return null
  for (const r of dernier.bulletins) {
    const b = parId.get(r.id)
    if (!b || b.is_deleted !== false || b.est_vivant !== true || b.is_rectification !== false || b.status !== 'sent' ||
        b.period_start !== r.period_start || b.period_end !== r.period_end || b.version !== r.version ||
        !Number.isFinite(Date.parse(b.sent_at)) || Date.parse(b.sent_at) !== Date.parse(r.sent_at) ||
        !nombreEgal(b.gross_salary, r.gross_salary) || !nombreEgal(b.worked_days, r.worked_days) || !nombreEgal(b.worked_hours, r.worked_hours) ||
        (b.details?.profile?.salary_type ?? null) !== (r.salary_type ?? null) || canonique(b.details?.earnings ?? null) !== canonique(r.earnings ?? null)) return null
  }
  return { source: dernier.source, auteurId: dernier.auteur_id, date: dernier.cree_le,
    confirmationEmployeur: true, bulletinIds: dernier.bulletins.map(b => b.id) }
}
