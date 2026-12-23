import { useEffect, useState } from 'react'
import useProtectionsPlanningPaie from '../../hooks/useProtectionsPlanningPaie'
import ModaleExceptionDatee from './ModaleExceptionDatee'

function FenetreVerificationProtection({ date, onClose }) {
  useEffect(() => {
    const fermerEchap = event => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onClose?.()
    }
    document.addEventListener('keydown', fermerEchap)
    return () => document.removeEventListener('keydown', fermerEchap)
  }, [onClose])

  return <div className="sk-modal-backdrop">
    <section className="sk-modal-box" role="dialog" aria-modal="true" aria-labelledby="fiche-exception-verification-titre">
      <div className="sk-modal-head">
        <h2 id="fiche-exception-verification-titre" className="sk-modal-title">Horaire non récurrent</h2>
        <button type="button" className="sk-back-btn" aria-label="Fermer" onClick={onClose}>×</button>
      </div>
      <div className="sk-modal-body">
        <p role="status">Vérification des protections de paie pour le {date}…</p>
        <p>Aucune modification n’est enregistrée pendant cette vérification.</p>
      </div>
      <div className="sk-modal-foot"><button type="button" className="sk-btn-secondary" onClick={onClose}>Fermer</button></div>
    </section>
  </div>
}

export default function ExceptionDateeDepuisFiche({ client, employe, date, fuseau, onClose, onActualiser }) {
  const [revision, setRevision] = useState(0)
  const lecture = useProtectionsPlanningPaie({
    client,
    personnes: employe?.id && employe?.enterprise_id ? [employe] : [],
    debut: date,
    fin: date,
    actif: Boolean(employe?.id && employe?.enterprise_id && date),
    revision,
  })
  const resultat = lecture.parEmploye?.[employe?.id]
  if (lecture.statut === 'chargement') return <FenetreVerificationProtection date={date} onClose={onClose} />

  const protection = resultat?.statut === 'disponible'
    ? resultat.jours?.[date] || { etat: 'indisponible' }
    : { etat: 'indisponible' }

  return <ModaleExceptionDatee
    client={client}
    employe={employe}
    date={date}
    fuseau={fuseau}
    protection={protection}
    afficherActionsProtection={false}
    afficherTitreCarte={false}
    afficherChangementPortee={false}
    onClose={onClose}
    onActualiser={() => {
      setRevision(valeur => valeur + 1)
      onActualiser?.()
    }}
  />
}
