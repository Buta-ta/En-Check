import { useState } from 'react'
import { BedDouble } from 'lucide-react'
import PanneauDroit from './PanneauDroit'
import { reglePays, DOMAINE_TEMPS } from '../lib/conformiteTempsTravail'
import './AlertesDureeEntree.css'

const libelles = {
  aucun_repos_identifie: 'Aucun repos hebdomadaire minimum identifié',
  controle_incomplet: 'Contrôle du repos hebdomadaire incomplet',
}

export default function ControleReposHebdomadaire({ employe, periode, reposQuotidien, entreprise, className = '' }) {
  const [ouvert, setOuvert] = useState(false)
  const alerteHebdomadaire = Boolean(periode?.alerte)
  const alerteQuotidienne = Boolean(reposQuotidien?.alerte)
  if (!alerteHebdomadaire && !alerteQuotidienne) return null
  const nom = `${employe?.first_name || ''} ${employe?.last_name || ''}`.trim()
  const pays = entreprise?.country_code || employe?.enterprises?.country_code
  const regle = reglePays(pays, DOMAINE_TEMPS, 'repos_hebdomadaire')
  const reposMinimumHeures = Number(regle?.valeur) || 24
  const incomplet = alerteHebdomadaire && periode.etat === 'controle_incomplet'
  const sourceQuotidienne = reposQuotidien?.origine === 'employe'
    ? 'réglage personnel'
    : reposQuotidien?.origine === 'entreprise'
      ? 'réglage général de l’entreprise'
      : reposQuotidien?.origine === 'contrat'
        ? 'réglage du contrat'
        : reposQuotidien?.origine === 'reglage_pointage'
          ? 'réglage général de pointage de l’entreprise'
          : 'réglage configuré'
  const detailQuotidien = alerteQuotidienne
    ? `Entre la sortie du ${reposQuotidien.ecart.de} et la reprise du ${reposQuotidien.ecart.vers}, le repos mesuré est de ${reposQuotidien.ecart.heures.toLocaleString('fr-FR')} h, sous le seuil configuré de ${reposQuotidien.minimum} h (${sourceQuotidienne}). Ce seuil est un réglage de l’entreprise ou de la personne, pas une conclusion juridique.`
    : null
  const detailHebdomadaire = !alerteHebdomadaire ? null : incomplet
    ? `La semaine du ${periode.lundi} au ${periode.dimanche} ne peut pas être contrôlée de façon concluante. Les pointages appariés ne documentent pas chacun des sept jours, ou une session est incomplète. Cela ne signifie pas que le repos n’a pas été respecté.`
    : `Dans la semaine complète du ${periode.lundi} au ${periode.dimanche}, aucun intervalle continu d’au moins ${reposMinimumHeures} heures sans travail n’a été identifié entre les sessions appariées. Vérifiez le planning, les roulements et les éventuels pointages manquants.`
  const explication = [detailHebdomadaire, detailQuotidien].filter(Boolean).join('\n\n')
  const libelleAlerte = alerteHebdomadaire && alerteQuotidienne
    ? 'Repos quotidien et hebdomadaire à vérifier'
    : alerteQuotidienne
      ? 'Repos entre deux journées sous le seuil configuré'
      : libelles[periode.etat] || 'Repos hebdomadaire à vérifier'

  return <>
    <button
      type="button"
      className={`alerte-repos-hebdomadaire ${className}`.trim()}
      title={libelleAlerte}
      aria-label={`${libelleAlerte}${nom ? ` — ${nom}` : ''}`}
      aria-haspopup="dialog"
      onClick={(event) => { event.stopPropagation(); setOuvert(true) }}
    ><BedDouble size={16} aria-hidden="true" /></button>
    {ouvert && <PanneauDroit
      titre={alerteQuotidienne && alerteHebdomadaire ? 'Repos à vérifier' : alerteQuotidienne ? 'Repos entre deux journées' : `Repos hebdomadaire · ${periode.lundi}`}
      pays={pays}
      domaine={DOMAINE_TEMPS}
      article={alerteHebdomadaire ? (regle?.article || (pays === 'BJ' ? 'art. 156' : undefined)) : undefined}
      sansSources={!alerteHebdomadaire}
      verdict={[
        incomplet ? 'Contrôle hebdomadaire incomplet' : alerteHebdomadaire ? `Repos hebdomadaire de ${reposMinimumHeures} h non identifié` : null,
        alerteQuotidienne ? `${reposQuotidien.ecart.heures.toLocaleString('fr-FR')} h de repos · seuil configuré ${reposQuotidien.minimum} h` : null,
      ].filter(Boolean).join(' · ')}
      ton={incomplet && !alerteQuotidienne ? 'inconnu' : 'alerte'}
      explication={explication}
      consequence="Les seuils personnels ou d’entreprise sont des réglages à vérifier; ils ne deviennent pas une règle légale du seul fait qu’ils sont configurés. Le contrôle se fonde sur les entrées et sorties enregistrées et appelle une vérification humaine."
      surFermer={() => setOuvert(false)}
    />}
  </>
}
