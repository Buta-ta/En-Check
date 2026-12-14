// Une semaine est rattachée à un salarié. Sans sélection, ne jamais additionner
// plusieurs salariés avant de comparer à un seuil personnel.
import { ArrowRight, CalendarClock } from 'lucide-react'
import FenetreModale from './FenetreModale'
import { hhmm, jourCourt } from './LigneJourHeuresSup'
import './ModaleCalcul.css'

export function BoutonDecompteHebdo({ onClick }) {
  return (
    <button type="button" className="mc-bouton" onClick={onClick} aria-haspopup="dialog">
      <span className="mc-bouton-icone" aria-hidden="true"><CalendarClock size={20} /></span>
      <span className="mc-bouton-corps">
        <span className="mc-bouton-titre">Décompte hebdomadaire</span>
        <span className="mc-bouton-aide">Consulter la semaine d’un employé</span>
      </span>
      <span className="mc-bouton-signe" aria-hidden="true"><ArrowRight size={16} /></span>
    </button>
  )
}

export default function ModaleDecompteHebdo({ semaine, employe, surFermer }) {
  return (
    <FenetreModale
      eyebrow="Heures supplémentaires"
      titre="Décompte hebdomadaire"
      labelledBy="mdh-titre"
      surFermer={surFermer}
      taille="large"
      pied={<button type="button" className="mc-fermer-pied" onClick={surFermer}>J’ai compris</button>}
    >
      {!semaine ? (
        <p className="mc-chapeau">Ouvrez le détail d’un employé puis choisissez sa semaine pour voir son temps enregistré.</p>
      ) : (
        <>
          <p className="mc-chapeau">
            {employe?.first_name} {employe?.last_name} · semaine du {jourCourt(semaine.debut)} au {jourCourt(semaine.fin)}.
          </p>
          <p className="mc-aplat">
            Temps enregistré sur la période chargée : <strong>{hhmm(semaine.cumulSemaine) || '0 h 00'}</strong>.
            {semaine.partiel
              ? ` Semaine incomplète : ${semaine.joursFournis} jour${semaine.joursFournis > 1 ? 's' : ''} couvert${semaine.joursFournis > 1 ? 's' : ''} sur 7.`
              : ' Les sept jours de la semaine sont dans la période chargée.'}
          </p>
          <p className="mc-ecart">
            Seuls les pointages clôturés disponibles sont comptés. Le calcul journalier ne prouve pas le montant à payer :
            vérifiez la semaine complète, le contrat, les heures de nuit ou fériées et les règles applicables en paie.
            La balance de chaque journée présente les règles documentées pour son pays.
          </p>
        </>
      )}
    </FenetreModale>
  )
}
