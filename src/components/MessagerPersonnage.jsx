import { useEffect, useRef } from 'react'
import EnCheckBrandMark from './EnCheckBrandMark'
import pieces from './messagerPieces.json'
import { DUREE_MESSAGER, poserMessager, reserverSequence, poserSalut, DUREE_SALUT } from '../utils/animerMessager'

const base = `${import.meta.env.BASE_URL}illustrations/messager-encheck/`
let chargement
function charger() {
  if (!chargement) chargement = Promise.all(Object.keys(pieces).map(nom => new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = resolve
    image.onerror = reject
    image.src = `${base}${nom}.webp`
  })))
  return chargement
}
function Piece({ nom }) {
  return <image {...pieces[nom]} href={`${base}${nom}.webp`} />
}
export default function MessagerPersonnage({ cleSignal, salutation = 0, apercu = false }) {
  const scene = useRef(null)
  useEffect(() => {
    const svg = scene.current
    let annule = false, frame = null
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const duree = salutation ? DUREE_SALUT : DUREE_MESSAGER
    const poser = salutation ? poserSalut : poserMessager
    const figer = () => { if (frame !== null) cancelAnimationFrame(frame); frame = null; poser(svg, duree) }
    const preference = () => { if (media?.matches) figer() }
    const visibilite = () => { if (document.hidden) figer() }
    media?.addEventListener('change', preference)
    document.addEventListener('visibilitychange', visibilite)
    charger().then(() => {
      if (annule) return
      const animer = !media?.matches && !document.hidden && (salutation > 0 || (!apercu && reserverSequence(cleSignal)))
      poser(svg, animer ? 0 : duree)
      svg.dataset.pret = 'oui'
      if (!animer) return
      let debut
      const avancer = now => {
        if (annule) return
        debut ??= now
        const t = Math.min(now - debut, duree)
        poser(svg, t)
        if (t < duree) frame = requestAnimationFrame(avancer)
        else frame = null
      }
      frame = requestAnimationFrame(avancer)
    }).catch(() => { /* The existing bell and accessible status remain available. */ })
    return () => {
      annule = true
      if (frame !== null) cancelAnimationFrame(frame)
      media?.removeEventListener('change', preference)
      document.removeEventListener('visibilitychange', visibilite)
    }
  }, [cleSignal, salutation, apercu])
  return (
    <svg ref={scene} className="messager-personnage-svg" viewBox="80 -20 800 1310" fill="none" aria-hidden="true" focusable="false">
      <g data-piece="corps">
        <g data-piece="jambe-droite"><Piece nom="jambe-droite" /></g>
        <g data-piece="jambe-gauche"><Piece nom="jambe-gauche" /></g>
        <g data-piece="bras-gauche"><Piece nom="bras-gauche" /></g>
        <g data-piece="bras-droit"><Piece nom="bras-droit" /><g data-piece="avant-bras"><Piece nom="avant-bras" /></g></g>
        <Piece nom="torse" />
        <g className="messager-marque-imprimee" transform="translate(335 240) scale(1.6)"><EnCheckBrandMark size={100} /></g>
        <text x="415" y="410" textAnchor="middle" className="messager-nom-imprime">En-Check</text>
        <Piece nom="tete" />
        <g data-piece="enveloppe" className="messager-enveloppe">
          <g data-piece="rabat"><path d="M-61-71 0-112 61-71 0-32Z" /></g>
          <path d="M-61-71H61V9H-61Z" />
          <g data-piece="lettre"><rect x="-48" y="-67" width="96" height="72" rx="2" /><path className="messager-lettre-lignes" d="M-30-48H30M-30-35H23M-30-22H14" /></g>
          <path d="M-61-71 0-26 61-71V9H-61Z" />
          <path d="M-59 6-14-28M59 6 14-28" />
          <path data-piece="fermeture" d="M-61-71 0-26 61-71" />
        </g>
      </g>
    </svg>
  )
}
