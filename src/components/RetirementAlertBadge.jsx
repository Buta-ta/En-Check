import { CalendarClock } from 'lucide-react'
import './RetirementAlertBadge.css'

export default function RetirementAlertBadge({ employee, alert = null }) {
  if (!alert) return null
  const name = [employee?.first_name, employee?.last_name].filter(Boolean).join(' ') || 'Employé'
  const label = `${name} — ${alert.message}`
  return <span className={`retirement-alert-badge retirement-alert-badge--${alert.type}`} role="img" aria-label={label} title={label}>
    <CalendarClock size={16} aria-hidden="true" />
  </span>
}
