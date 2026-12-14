import { useState } from 'react'
import './AnimationCalendrierRelais.css'

const CALQUES = ['decor', 'collaborateur', 'collegue', 'responsable']

// Comme la file Employés : décor fixe et silhouettes découpées dans l'image
// choisie. Aucun statut métier, aucune sortie liée à la fin d'un mouvement.
export default function AnimationCalendrierRelais() {
  const [charges, setCharges] = useState([])
  const [erreur, setErreur] = useState(false)
  const pret = !erreur && charges.length === CALQUES.length

  const charger = async (nom, image) => {
    try {
      // load peut précéder le décodage avec decoding=async : ne jamais révéler
      // le décor évidé avant que les silhouettes soient prêtes à être peintes.
      await image.decode()
      setCharges((avant) => avant.includes(nom) ? avant : [...avant, nom])
    } catch {
      setErreur(true)
    }
  }

  return (
    <div className="abs-relais-animation" data-ready={pret} aria-hidden="true">
      {CALQUES.map((nom) => (
        <img
          key={nom}
          src={`/images/absences-relais-${nom}.webp`}
          alt=""
          width="1672"
          height="941"
          className={`abs-relais-calque abs-relais-${nom}`}
          decoding="async"
          draggable={false}
          onLoad={(event) => charger(nom, event.currentTarget)}
          onError={() => setErreur(true)}
        />
      ))}
      <span className="abs-relais-jour abs-relais-jour--premier" />
      <span className="abs-relais-jour abs-relais-jour--second" />
    </div>
  )
}
