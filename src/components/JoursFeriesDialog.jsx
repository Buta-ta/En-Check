import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'

export default function JoursFeriesDialog({ title, onClose, busy = false, children, footer }) {
  const panel = useRef(null)
  useEffect(() => {
    const previous = document.activeElement
    const node = panel.current
    const focusable = () => [...node.querySelectorAll('button:not(:disabled), input:not(:disabled), a[href], select:not(:disabled), [tabindex="0"]')]
    ;(focusable()[0] || node).focus()
    const keys = event => {
      if (event.key === 'Escape') { event.preventDefault(); if (!busy) onClose() }
      if (event.key !== 'Tab') return
      const targets = focusable()
      const first = targets[0], last = targets.at(-1)
      if (!first) { event.preventDefault(); node.focus(); return }
      if (event.shiftKey && (document.activeElement === first || document.activeElement === node)) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    node.addEventListener('keydown', keys)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { node.removeEventListener('keydown', keys); document.body.style.overflow = overflow; previous?.focus() }
  }, [onClose, busy])
  return <div className="jfr-veil" onClick={event => { if (event.target === event.currentTarget && !busy) onClose() }}>
    <section className="jfr-dialog" ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="jfr-dialog-title">
      <header><h2 id="jfr-dialog-title">{title}</h2><button className="jfr-icon" type="button" disabled={busy} onClick={onClose} aria-label="Fermer"><X size={18} /></button></header>
      <div className="jfr-dialog-content">{children}</div>
      {footer && <footer>{footer}</footer>}
    </section>
  </div>
}
