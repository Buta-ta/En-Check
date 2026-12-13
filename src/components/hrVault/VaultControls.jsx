import { Search } from 'lucide-react'

export function Toggle({ checked, onChange, label, disabled = false }) {
  return <button type="button" role="switch" aria-checked={Boolean(checked)} aria-label={label} disabled={disabled} className="hrv-toggle" onClick={() => onChange(!checked)}><span /></button>
}

export function SearchField({ value, onChange, label, placeholder }) {
  return <label className="hrv-search"><Search size={18} aria-hidden="true" /><input type="search" value={value} onChange={(event) => onChange(event.target.value)} aria-label={label} placeholder={placeholder || label} /></label>
}

export function Avatar({ employee = {}, name = '' }) {
  const initials = employee.first_name || employee.last_name
    ? `${employee.first_name?.[0] || ''}${employee.last_name?.[0] || ''}`
    : name.split(' ').filter(Boolean).slice(0, 2).map((word) => word[0]).join('')
  return <span className="hrv-avatar" aria-hidden="true">{employee.photo_url ? <img src={employee.photo_url} alt="" /> : initials || '?'}</span>
}

