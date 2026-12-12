import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import EmployeeDocumentsSection from './EmployeeDocumentsSection'
import './EmployeeDocumentsModal.css'

const SELECTEURS_FOCUS = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

export default function EmployeeDocumentsModal({ onClose, ...sectionProps }) {
  const dialogRef = useRef(null)

  useEffect(() => {
    const focusPrecedent = document.activeElement
    const debordementPrecedent = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogRef.current?.querySelector('[data-ehr-modal-close]')?.focus()

    const surTouche = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose?.()
      }
    }
    document.addEventListener('keydown', surTouche)

    return () => {
      document.removeEventListener('keydown', surTouche)
      document.body.style.overflow = debordementPrecedent
      if (focusPrecedent && typeof focusPrecedent.focus === 'function') focusPrecedent.focus()
    }
  }, [onClose])

  const garderFocusDansLaModale = (event) => {
    if (event.key !== 'Tab') return
    const focusables = [...(dialogRef.current?.querySelectorAll(SELECTEURS_FOCUS) || [])]
      .filter((element) => !element.closest('[hidden]'))
    if (!focusables.length) {
      event.preventDefault()
      dialogRef.current?.focus()
      return
    }
    const premier = focusables[0]
    const dernier = focusables[focusables.length - 1]
    if (event.shiftKey && (document.activeElement === premier || document.activeElement === dialogRef.current)) {
      event.preventDefault()
      dernier.focus()
    } else if (!event.shiftKey && document.activeElement === dernier) {
      event.preventDefault()
      premier.focus()
    }
  }

  if (typeof document === 'undefined') return null

  return createPortal(
    <div
      className="ehr-modal-voile"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.()
      }}
    >
      <div
        ref={dialogRef}
        className="ehr-modal-fenetre"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ehr-documents-title"
        tabIndex={-1}
        onKeyDown={garderFocusDansLaModale}
      >
        <EmployeeDocumentsSection {...sectionProps} onClose={onClose} foldersOpenInitially />
      </div>
    </div>,
    document.body,
  )
}
