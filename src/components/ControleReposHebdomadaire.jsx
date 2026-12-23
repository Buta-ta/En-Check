import { useState } from 'react'
import { BedDouble } from 'lucide-react'
import PanneauDroit from './PanneauDroit'
import { reglePays, DOMAINE_TEMPS } from '../lib/conformiteTempsTravail'
import './AlertesDureeEntree.css'

const libelles = {
  aucun_repos_identifie: 'Aucun repos hebdomadaire minimum identifié',
  controle_incomplet: 'Contrôle du repos hebdomadaire incomplet',
}

export default function ControleReposHebdomadaire({ employe, periode, entreprise, entrepriseId, className = '' }) {
  const [ouvert, setOuvert] = useState(false)
  if (!periode?.alerte) return null
  const nom = `${employe?.first_name || ''} ${employe?.last_name || ''}`.trim()
  const pays = entreprise?.country_code || employe?.enterprises?.country_code
  const regle = reglePays(pays, DOMAINE_TEMPS, 'repos_hebdomadaire')
  const reposMinimumHeures = Number(regle?.valeur) || 24
  const incomplet = periode.etat === 'controle_incomplet'
  const explication = incomplet
    ? `La semaine du ${periode.lundi} au ${periode.dimanche} ne peut pas être contrôlée de façon concluante. Les pointages appariés ne documentent pas chacun des sept jours, ou une session est incomplète. Cela ne signifie pas que le repos n’a pas été respecté.`
    : `Dans la semaine complète du ${periode.lundi} au ${periode.dimanche}, aucun intervalle continu d’au moins ${reposMinimumHeures} heures sans travail n’a été identifié entre les sessions appariées. Vérifiez le planning, les roulements et les éventuels pointages manquants.`

  return <>
    <button
      type="button"
      className={`alerte-repos-hebdomadaire ${className}`.trim()}
      title={libelles[periode.etat] || 'Repos hebdomadaire à vérifier'}
      aria-label={`${libelles[periode.etat] || 'Repos hebdomadaire à vérifier'}${nom ? ` — ${nom}` : ''}`}
      aria-haspopup="dialog"
      onClick={(event) => { event.stopPropagation(); setOuvert(true) }}
    ><BedDouble size={16} aria-hidden="true" /></button>
    {ouvert && <PanneauDroit
      titre={`Repos hebdomadaire · ${periode.lundi}`}
      pays={pays}
      domaine={DOMAINE_TEMPS}
      article={regle?.article || (pays === 'BJ' ? 'art. 156' : undefined)}
      verdict={incomplet ? 'Contrôle incomplet' : `Repos minimum de ${reposMinimumHeures} h non identifié · à vérifier`}
      ton={incomplet ? 'inconnu' : 'alerte'}
      explication={explication}
      consequence="Le contrôle repose sur les pointages d’entrée et de sortie disponibles, et non sur une preuve exhaustive de toute activité. Les roulements peuvent placer le repos un autre jour que le dimanche. Une alerte appelle une vérification humaine; elle ne constitue pas à elle seule un constat d’infraction."
      surFermer={() => setOuvert(false)}
    />}
  </>
}
