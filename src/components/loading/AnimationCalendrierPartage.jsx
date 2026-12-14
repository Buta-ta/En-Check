import { useEffect, useState } from 'react'
import './AnimationCalendrierPartage.css'

const CALQUES = ['decor', 'calendrier', 'fiche', 'collegue-centre', 'collegue-gauche', 'collegue-droite', 'collegue-indique', 'collegue-fiche']

// Même principe qu'Employés : illustration entière pendant le décodage, puis
// décor fixe et silhouettes découpées. Aucun mouvement ne modifie une date.
export default function AnimationCalendrierPartage({ onReady, onUnavailable }) {
  const [charges, setCharges] = useState([])
  const [erreur, setErreur] = useState(false)
  const pret = !erreur && charges.length === CALQUES.length
  useEffect(() => {
    if (erreur) onUnavailable?.()
    else if (pret) onReady?.()
  }, [erreur, pret, onReady, onUnavailable])

  const charger = async (nom, image) => {
    try {
      await image.decode()
      setCharges(avant => avant.includes(nom) ? avant : [...avant, nom])
    } catch { setErreur(true) }
  }
  return <div className="feries-partage-animation" data-ready={pret} aria-hidden="true">
    {CALQUES.map(nom => <img key={nom} src={`/images/feries-partage-${nom}.webp`}
      alt="" width="1024" height="1024" decoding="async" draggable={false}
      className={`feries-partage-calque feries-partage-${nom}`}
      onLoad={event => charger(nom, event.currentTarget)} onError={() => setErreur(true)} />)}
    <span className="feries-partage-case feries-partage-case--une" />
    <span className="feries-partage-case feries-partage-case--deux" />
  </div>
}
