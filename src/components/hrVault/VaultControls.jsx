import { Search } from 'lucide-react'
import EmployeeProfilePhoto from '../EmployeeProfilePhoto'

export function Toggle({ checked, onChange, label, disabled = false }) {
  return <button type="button" role="switch" aria-checked={Boolean(checked)} aria-label={label} disabled={disabled} className="hrv-toggle" onClick={() => onChange(!checked)}><span /></button>
}

export function SearchField({ value, onChange, label, placeholder }) {
  return <label className="hrv-search"><Search size={18} aria-hidden="true" /><input type="search" value={value} onChange={(event) => onChange(event.target.value)} aria-label={label} placeholder={placeholder || label} /></label>
}

export function Avatar({ employee = {}, name = '' }) {
  const person = employee || {}
  const [firstName, lastName] = name.trim().split(/\s+/)
  const profile = person.first_name || person.last_name
    ? person
    : { ...person, first_name: firstName, last_name: lastName }
  return <EmployeeProfilePhoto employee={profile} className="hrv-avatar" />
}
