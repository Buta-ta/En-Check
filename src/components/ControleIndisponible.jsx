// Même carte post-it que les autres indicateurs, sans urgence inventée :
// l'absence de verdict n'est ni une alerte ni une conformité.
import { CircleDashed } from 'lucide-react'
import {
  ETIQUETTE_INDISPONIBLE,
  pourquoiControleIndisponible,
} from '../lib/controleDisponible'
import EnSavoirPlus from './EnSavoirPlus'

export default function ControleIndisponible({ plafond, className = '' }) {
  const etat = pourquoiControleIndisponible(plafond)
  if (!etat) return null

  const resume = etat.resume || etat.raison || ''
  const detail = etat.detail || etat.raison || ''
  const titre = etat.etiquette || ETIQUETTE_INDISPONIBLE
  const aUnDetail = Boolean(detail) && detail !== resume

  return (
    <section
      className={`e360-carte e360-controle-indisponible ${className}`.trim()}
      role="status"
      aria-label={titre}
    >
      <h3 className="e360-carte-titre">
        <span className="e360-controle-indisponible-mot">
          <CircleDashed size={16} aria-hidden="true" />
          {titre}
        </span>
        <span className="e360-controle-badge">Non vérifié</span>
      </h3>

      {Number.isFinite(etat.seuil) && etat.seuil > 0 && (
        <p className="e360-controle-regle">Seuil d’alerte : <strong>{etat.seuil} h / semaine</strong></p>
      )}
      <div className="e360-controle-situation">
        {etat.periode && <p className="e360-controle-periode">{etat.periode}</p>}
        <p className="e360-controle-indisponible-resume">{resume}</p>
      </div>

      {aUnDetail && (
        <EnSavoirPlus titre="En savoir plus">
          <p>{detail}</p>
          {etat.prochaine && <p className="e360-controle-echeance">{etat.prochaine}</p>}
        </EnSavoirPlus>
      )}
    </section>
  )
}
