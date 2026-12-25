import { CalendarClock } from 'lucide-react'
import './RetirementAlertBadge.css'

export default function RetirementAlertBadge({ employee, active = false }) {
  if (!active) return null
  const name = [employee?.first_name, employee?.last_name].filter(Boolean).join(' ') || 'Employé'
  return <span className="retirement-alert-badge" role="img" aria-label={`Rappel retraite préparatoire pour ${name}`} title="Rappel retraite préparatoire à vérifier">
    <CalendarClock size={16} aria-hidden="true" />
  </span>
}
