import { useState } from 'react'
import './AnimationCalendrierPartage.css'

// Un mouvement de caméra sur l'image choisie, pas des silhouettes qui pivotent.
// L'image complète de la carte reste le repli jusqu'au décodage du même WebP.
export default function AnimationCalendrierPartage() {
  const [pret, setPret] = useState(false)
  const [erreur, setErreur] = useState(false)
  const charger = async image => {
    try {
      await image.decode()
      setPret(true)
    } catch { setErreur(true) }
  }
  return <div className="feries-partage-animation" data-ready={pret && !erreur} aria-hidden="true">
    <img src="/images/feries-loading-calendrier-partage.webp"
      alt="" width="1024" height="1024" decoding="async" draggable={false}
      className="feries-partage-camera"
      onLoad={event => charger(event.currentTarget)} onError={() => setErreur(true)} />
  </div>
}
