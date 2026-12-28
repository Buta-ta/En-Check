import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Mail, X } from 'lucide-react'
import { mesurerEspaceMessager } from '../utils/espaceMessager'
import { cleFicheMessager, ficheMessagerConsultee, masquerFicheMessager } from '../utils/ficheMessagerConsultee'
import './MessagerNotification.css'
const Personnage = lazy(() => import('./MessagerPersonnage').catch(() => ({ default: () => null })))

// This marker is absolutely positioned and has no layout dimensions. The
// portal uses an ALREADY positioned paper surface, never the woven border.
export default function MessagerNotification({ cleSignal, surface, message, domaine, onConsulter, cible }) {
  const [salutation, setSalutation] = useState(0)
  const cleFiche = cleFicheMessager(cleSignal, cible)
  const [ficheMasquee, setFicheMasquee] = useState(() => ficheMessagerConsultee(cleFiche))
  const marqueur = useRef(null)
  const [placement, setPlacement] = useState(null)
  useEffect(() => {
    const parent = marqueur.current?.parentElement
    const host = surface ? parent?.querySelector(surface) : parent
    if (!host) return
    let frame = null, termine = false
    const mesurer = () => {
      frame = null
      if (termine) return
      const espace = mesurerEspaceMessager(host, { avecTexte: !!message, compact: domaine === 'retards', respecterPadding: domaine !== 'heures' })
      setPlacement(previous => {
        if (!espace) return previous === null ? previous : null
        const next = { host, ...espace }
        return previous && ['left', 'top', 'width', 'height', 'texte'].every(key => previous[key] === next[key]) && previous.host === host ? previous : next
      })
    }
    const programmer = () => { if (!termine && frame === null) frame = requestAnimationFrame(mesurer) }
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(programmer) : null
    resize?.observe(host)
    const mutations = new MutationObserver(programmer)
    mutations.observe(host, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'aria-expanded'] })
    window.addEventListener('resize', programmer)
    window.addEventListener('scroll', programmer, true)
    document.fonts?.ready.then(programmer)
    programmer()
    return () => {
      termine = true
      if (frame !== null) cancelAnimationFrame(frame)
      resize?.disconnect(); mutations.disconnect()
      window.removeEventListener('resize', programmer)
      window.removeEventListener('scroll', programmer, true)
    }
  }, [surface, message, domaine])
  return <>
    <span ref={marqueur} className="voyant-annonce" aria-hidden="true" />
    {placement && createPortal(
      <div data-messager-notification="" className={`messager-notification${domaine === 'retards' ? ' messager-notification--compact' : ''}`} style={{ left: placement.left, top: placement.top, width: placement.width, height: placement.height }}>
        <button type="button" className="messager-notification-dessin" aria-label="Saluer le messager" onClick={() => setSalutation(n => n + 1)}>
          <Suspense fallback={null}><Personnage cleSignal={cleSignal} salutation={salutation} /></Suspense>
        </button>
        {placement.texte && message && !ficheMasquee && <>
          <button
          type="button"
          className="messager-notification-texte"
          aria-label={`Consulter : ${message}`}
          onClick={() => {
            if (!onConsulter || !cible) return
            // Remember before changing page: the destination can mount its own
            // messenger synchronously. This is NOT a read acknowledgement.
            masquerFicheMessager(cleFiche)
            onConsulter(cible)
            setFicheMasquee(true)
          }}
        >
          <span className="messager-notification-surtitre"><Mail size={9} aria-hidden="true" />À consulter</span>
          <span className="messager-notification-corps">{message}</span>
          </button>
          <button
            type="button"
            className="messager-notification-fermer"
            aria-label="Fermer ce message à consulter"
            title="Ne plus afficher ce message"
            onClick={() => {
              masquerFicheMessager(cleFiche)
              setFicheMasquee(true)
            }}
          ><X size={12} aria-hidden="true" /></button>
        </>}
      </div>, placement.host)}
  </>
}
