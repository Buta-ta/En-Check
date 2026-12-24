import { useEffect, useRef, useState } from 'react'
import './ChargementDeclarationSociale.css'

/** Garder le dialogue visible au moins une seconde, sans limiter les opérations longues. */
export default function ChargementDeclarationSociale({ actif, darkMode = false }) {
  const [visible, setVisible] = useState(actif)
  const debut = useRef(null)
  useEffect(() => {
    if (actif) {
      if (debut.current === null) debut.current = Date.now()
      setVisible(true)
      return
    }
    if (debut.current === null) return
    const attente = Math.max(0, 1000 - (Date.now() - debut.current))
    const timer = setTimeout(() => { debut.current = null; setVisible(false) }, attente)
    return () => clearTimeout(timer)
  }, [actif])
  return visible ? <DialogueChargement darkMode={darkMode} /> : null
}

/** Un seul dialogue, y compris au-dessus des autres dialogues natifs. */
function DialogueChargement({ darkMode }) {
  const dialogue = useRef(null)
  useEffect(() => {
    const element = dialogue.current
    if (!element) return
    // Les autres dialogues de la page s'ouvrent dans leurs effets React. On
    // ouvre celui-ci à l'image suivante pour qu'il reste au-dessus d'eux.
    const ouvrir = () => {
      if (typeof element.showModal === 'function') element.showModal()
      else element.setAttribute('open', '')
    }
    const frame = requestAnimationFrame(ouvrir)
    return () => {
      cancelAnimationFrame(frame)
      if (element.open && typeof element.close === 'function') element.close()
    }
  }, [])
  return <dialog ref={dialogue} className="decl-chargement" data-theme={darkMode ? 'dark' : 'light'} aria-label="Chargement de la déclaration sociale" onCancel={e => e.preventDefault()}>
    <div className="decl-chargement-contenu" role="status" aria-live="polite">
      <svg className="decl-chargement-illustration" viewBox="0 0 280 190" aria-hidden="true">
        <ellipse cx="140" cy="157" rx="111" ry="16" className="decl-chargement-ombre" />
        <path d="M28 152 L140 119 L252 152 L140 185 Z" className="decl-chargement-table" />
        <path d="M28 152 L140 185 L252 152" className="decl-chargement-bord" />
        <g className="decl-feuille decl-feuille-un"><path d="M70 119 L155 94 L212 112 L126 138 Z" /><path d="M88 119 L153 100 M99 123 L164 104 M111 127 L153 115" /></g>
        <g className="decl-feuille decl-feuille-deux"><path d="M68 114 L153 89 L210 107 L124 133 Z" /><path d="M86 114 L151 95 M97 118 L162 99 M109 122 L151 110" /></g>
        <g className="decl-feuille decl-feuille-trois"><path d="M71 109 L156 84 L213 102 L127 128 Z" /><path d="M89 109 L154 90 M100 113 L165 94 M112 117 L154 105" /></g>
      </svg>
      <span className="decl-chargement-surtitre">DÉCLARATION SOCIALE</span>
      <strong>Chargement en cours…</strong>
      <p>Nous préparons vos données. Un instant, s’il vous plaît.</p>
    </div>
  </dialog>
}
