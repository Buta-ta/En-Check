import { Lock, ShieldCheck } from 'lucide-react'
import { presenterProtectionPlanning } from '../services/protectionsPlanningPaie'
import './PlanningProtectionBadge.css'

export default function PlanningProtectionBadge({ protection, compact = false, className = '', onActivate, disabled = false }) {
  const presentation = presenterProtectionPlanning(protection)
  if (!presentation || !presentation.libelle) return null
  const confirme = protection?.etat === 'confirmee'
  const Icone = confirme ? ShieldCheck : Lock
  const texte = presentation.infobulle || presentation.libelle
  const classe = `sk-protection-badge sk-protection-badge--${presentation.niveau}${compact ? ' is-compact' : ''}${onActivate ? ' is-actionable' : ''}${className ? ` ${className}` : ''}`
  const contenu = <><Icone size={12} aria-hidden="true" />{!compact && <span>{presentation.libelle}</span>}</>
  if (onActivate) {
    return <button type="button" className={classe} data-tooltip={texte} title={texte}
      aria-label={`${presentation.libelle}. Ouvrir les options de protection.`}
      onClick={event => { event.stopPropagation(); onActivate(event) }} disabled={disabled}>
      {contenu}
    </button>
  }
  return (
    <span className={classe} data-tooltip={texte} title={texte} tabIndex={0} role="img" aria-label={texte}>
      {contenu}
    </span>
  )
}
