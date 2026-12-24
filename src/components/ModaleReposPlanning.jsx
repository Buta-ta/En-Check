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
      ? `Le planning de ${alerte.employee.first_name} ${alerte.employee.last_name} ne permet pas de vérifier les sept jours de la période. Complétez ou vérifiez les horaires avant de tirer une conclusion.`
      : `Aucun intervalle libre continu d’au moins ${heures} heures n’a été repéré dans le planning prévisionnel de ${alerte.employee.first_name} ${alerte.employee.last_name}, du ${alerte.debut} au ${alerte.fin}. Envisagez un repos continu; il peut être placé un autre jour que le dimanche.`}
    consequence="Ce rappel porte uniquement sur les horaires prévus : il ne constate pas le travail réellement effectué et n’empêche pas l’enregistrement du planning. Vérifiez les roulements, les modifications ultérieures, les équivalences et les dérogations applicables."
    surFermer={surFermer}
  />
}
