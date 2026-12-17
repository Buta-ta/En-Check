import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { mesurerEspaceMessager } from '../utils/espaceMessager'
import './MessagerNotification.css'
const Personnage = lazy(() => import('./MessagerPersonnage').catch(() => ({ default: () => null })))

// This marker is absolutely positioned and has no layout dimensions. The
// portal uses an ALREADY positioned paper surface, never the woven border.
export default function MessagerNotification({ cleSignal, surface }) {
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
      const espace = mesurerEspaceMessager(host)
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
  }, [surface])
  return <>
    <span ref={marqueur} className="voyant-annonce" aria-hidden="true" />
    {placement && createPortal(
      <div data-messager-notification="" className="messager-notification" aria-hidden="true" style={{ left: placement.left, top: placement.top, width: placement.width, height: placement.height }}>
        <div className="messager-notification-dessin"><Suspense fallback={null}><Personnage cleSignal={cleSignal} /></Suspense></div>
        {placement.texte && <span className="messager-notification-texte">Un message non lu.<br />À consulter dans la cloche.</span>}
      </div>, placement.host)}
  </>
}
