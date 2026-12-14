import EnCheckBrandMark from './EnCheckBrandMark'
import { useAssistantSearchAccess } from '../hooks/useAssistantSearchAccess'
import './EnCheckSearchTrigger.css'

/** Explicit opt-in for navigation marks only. The SVG itself remains inert. */
export default function EnCheckSearchTrigger({ className = '', markClassName = '', focusOnly = false, ...markProps }) {
  const access = useAssistantSearchAccess()
  if (!access) return <EnCheckBrandMark {...markProps} className={markClassName} />
  return <button
    type="button"
    className={`ec-brand-search ${className}`.trim()}
    aria-label={focusOnly ? 'Revenir à la saisie de recherche En-Check' : 'En-Check — ouvrir la recherche intelligente'}
    aria-haspopup="dialog"
    aria-controls="ec-assistant-panel"
    aria-expanded={access.opened}
    aria-keyshortcuts="Control+k Meta+k"
    onClick={event => access.controller.current?.(focusOnly ? 'focus' : 'toggle', event.currentTarget)}
  >
    <span aria-hidden="true"><EnCheckBrandMark {...markProps} className={markClassName} /></span>
    <span className="ec-brand-search-tip" role="tooltip">Recherche intelligente · Ctrl K / ⌘ K</span>
  </button>
}
