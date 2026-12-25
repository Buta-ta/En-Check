import { CalendarClock } from 'lucide-react'
import './RetirementAlertBadge.css'

export default function RetirementAlertBadge({ employee, alert = null }) {
  if (!alert) return null
  const name = [employee?.first_name, employee?.last_name].filter(Boolean).join(' ') || 'Employé'
  const label = `${name} — ${alert.message}`
  const shortText = alert.type === 'missing' ? 'Date à renseigner'
    : alert.type === 'year_only' ? `≈ ${alert.ageRange?.[1] ?? ''} ans · à vérifier`
      : alert.type === 'verify' ? 'Vérification RH'
        : null
  return <span className={`retirement-alert-badge retirement-alert-badge--${alert.type}`} role="img" aria-label={label} title={label}>
    <CalendarClock size={16} aria-hidden="true" />{shortText && <span aria-hidden="true">{shortText}</span>}
  </span>
}
