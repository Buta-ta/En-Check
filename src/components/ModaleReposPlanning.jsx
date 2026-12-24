import PanneauDroit from './PanneauDroit'
import { DOMAINE_TEMPS } from '../lib/conformiteTempsTravail'
import { reglePays } from '../lib/conformiteTempsTravail'

export default function ModaleReposPlanning({ alerte, surFermer }) {
  if (!alerte) return null
  const repos = reglePays(alerte.pays, DOMAINE_TEMPS, 'repos_hebdomadaire')
  const heures = Number(repos?.valeur) || 24
  const incomplet = alerte.etat === 'controle_incomplet'
  return <PanneauDroit
    titre={`Rappel de repos · ${alerte.debut} – ${alerte.fin}`}
    pays={alerte.pays}
    domaine={DOMAINE_TEMPS}
    article={repos?.article}
    verdict={incomplet ? 'Contrôle prévisionnel incomplet' : `Repos continu de ${heures} h à prévoir`}
    ton={incomplet ? 'inconnu' : 'alerte'}
    icone="droit"
    explication={incomplet
      ? `Les horaires connus de ${alerte.employee.first_name} ${alerte.employee.last_name} sont listés ci-dessous. Les jours indiqués « à vérifier » sont vides ou indisponibles dans la source du planning; ils ne sont donc pas considérés automatiquement comme du repos. Tant qu’ils ne sont pas confirmés, le contrôle ne peut pas conclure.`
      : `Aucun intervalle libre continu d’au moins ${heures} heures n’a été repéré dans le planning prévisionnel de ${alerte.employee.first_name} ${alerte.employee.last_name}, du ${alerte.debut} au ${alerte.fin}. Envisagez un repos continu; il peut être placé un autre jour que le dimanche.`}
    consequence={incomplet
      ? 'À faire : complétez les horaires manquants, ou indiquez explicitement les jours de repos dans le planning. Vérifiez aussi le roulement et les éventuelles modifications avant de conclure. Ce rappel est préventif et non bloquant.'
      : 'À vérifier : déplacez ou ajoutez un repos continu d’au moins 24 heures selon la règle applicable, puis contrôlez le roulement. Ce rappel porte uniquement sur les horaires prévus; il ne constate pas le travail réellement effectué et n’empêche pas l’enregistrement du planning.'}
    surFermer={surFermer}
  >
    {alerte.joursDetails?.length > 0 && <section className="pd-textes" aria-label="Détail des jours planifiés">
      <h3 className="pd-section-titre">Détail de la semaine</h3>
      <ul className="repos-planning-jours">
        {alerte.joursDetails.map((jour) => <li key={jour.date}>
          <strong>{jour.date}</strong>
          <span>{jour.statut}{jour.horaire ? ` · ${jour.horaire}` : ''}{jour.nom ? ` · ${jour.nom}` : ''}</span>
        </li>)}
      </ul>
    </section>}
  </PanneauDroit>
}
