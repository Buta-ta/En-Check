export const personName = (employee) => `${employee.first_name || ''} ${employee.last_name || ''}`.trim() || employee.matricule || 'Employé'
export const normalized = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr')
export function dateLabel(value, withTime = false) {
  if (!value) return withTime ? 'Date inconnue' : 'Sans échéance'
  const date = new Date(withTime ? value : `${value.slice(0, 10)}T12:00:00`)
  return Number.isNaN(date.getTime()) ? 'Date inconnue' : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', ...(withTime ? { timeStyle: 'short' } : {}) }).format(date)
}
