import { normaliserPays } from './paysCodes'
import { fichePays } from '../data/pays'

/** Rattachement à la fiche existante, sans confondre absence de fiche et pays vide. */
export function contextePays(enterprise) {
  const normalized = normaliserPays(enterprise?.country_code)
  const code = /^[A-Z]{2}$/.test(normalized || '') ? normalized : null
  const fiche = fichePays(code)
  return { code, fiche, calendrier: fiche?.joursFeries || null }
}

/** Dates civiles en UTC : ne pas laisser le fuseau déplacer un jour férié. */
export function dateAnnuelle(holiday, year) {
  const source = String(holiday.date || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(source)) return null
  const date = holiday.is_recurring ? `${year}-${source.slice(5)}` : source
  if (Number(date.slice(0, 4)) !== year) return null
  const parsed = new Date(`${date}T12:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return null
  return date
}

export function lignesRegistre(register, year) {
  if (!register) return []
  const country = normaliserPays(register.enterprise?.country_code)
  const overrides = new Map(register.overrides.map(ov => [ov.holiday_id, ov]))
  return [
    ...register.globals.filter(h => h.enterprise_id === null && country && normaliserPays(h.country_code) === country)
      .map(h => {
        const ov = overrides.get(h.id)
        return { ...h, origine: 'Pays', enabled: ov?.is_enabled !== false,
          name: ov?.custom_name || h.name,
          is_worked: ov?.custom_is_worked ?? h.is_worked,
          overtime_rate: ov?.custom_overtime_rate ?? h.overtime_rate }
      }),
    ...register.own.filter(h => h.enterprise_id === register.enterprise.id)
      .map(h => ({ ...h, origine: 'Entreprise', enabled: true })),
  ].map(h => ({ ...h, date: dateAnnuelle(h, year), originalDate: h.date }))
    .filter(h => h.date)
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, 'fr'))
}

export function chercherFeries(rows, origin, search) {
  const normalize = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const text = normalize(search.trim())
  return rows.filter(row => (origin === 'Tous' || row.origine === origin)
    && normalize(`${row.name} ${row.date} ${new Date(`${row.date}T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', timeZone: 'UTC' })}`).includes(text))
}

export function groupesParMois(rows) {
  return Object.entries(rows.reduce((groups, row) => {
    const month = row.date.slice(0, 7)
    ;(groups[month] ||= []).push(row)
    return groups
  }, {}))
}
