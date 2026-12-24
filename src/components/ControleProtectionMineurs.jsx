import { useState } from 'react'
import { Shield, UserRound } from 'lucide-react'
import PanneauDroit from './PanneauDroit'
import { ageAuJour, reglesProtectionMineurs } from '../services/protectionMineurs'
import './AlertesDureeEntree.css'

function dateHeure(pointage) {
  if (!pointage?.check_time) return 'heure inconnue'
  const d = new Date(pointage.check_time)
  if (!Number.isFinite(d.getTime())) return 'heure inconnue'
  return `${d.toLocaleDateString('fr-FR')} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
}

export default function ControleProtectionMineurs({ employe, date, analyse, className = '' }) {
  const [ouvert, setOuvert] = useState(false)
  const age = ageAuJour(employe?.date_of_birth, date)
  if (age == null || age >= 18) return null

  const pays = employe?.enterprises?.country_code
  const juridictionConfiguree = Boolean(reglesProtectionMineurs(pays))
  const analyseDisponible = Boolean(analyse) && juridictionConfiguree
  const reglesLocales = reglesProtectionMineurs(pays)
  const heuresNuit = reglesLocales ? `${reglesLocales.heureNuitDebut} h–${reglesLocales.heureNuitFin} h` : 'la plage légale de nuit'
  const reposMinimumHeures = reglesLocales?.reposMinimumHeures || 12
  const repos = analyse?.reposCourts || []
  const nuits = analyse?.travailNuit || []
  const incomplets = analyse?.incomplets || []
  const messages = [
    ...repos.map(({ precedente, suivante, reposHeures }) => `Repos entre ${dateHeure(precedente.sortie)} et ${dateHeure(suivante.entree)} : ${reposHeures} h, inférieur aux ${reposMinimumHeures} h prévues pour un jeune travailleur (${reglesLocales?.articleRepos || 'référence à vérifier'}) — vérifiez les horaires et le régime applicable.`),
    ...nuits.map(({ entree, sortie, minutesNuit }) => `Travail chevauchant la plage de repérage ${heuresNuit} : ${dateHeure(entree)} – ${dateHeure(sortie)} (${minutesNuit} min dans cette plage; ${reglesLocales?.articlePlage || 'texte nuit'}, protection jeunes ${reglesLocales?.articleNuit || 'article à vérifier'}) — vérifiez les horaires et toute dérogation applicable.`),
  ]
  const resume = !juridictionConfiguree
    ? 'Les seuils de repos et la plage de nuit de ce contrôle sont actuellement paramétrés pour le Bénin. Aucun résultat juridique n’est affiché pour cette juridiction; vérifiez les règles locales applicables.'
    : !analyseDisponible
      ? 'Les pointages nécessaires à ce contrôle ne sont pas disponibles pour le moment. Réessayez le chargement avant de conclure.'
    : incomplets.length
      ? `Des pointages incomplets empêchent une vérification fiable pour ${incomplets.join(', ')}. Cela ne permet pas de conclure au respect ou au non-respect des règles.`
    : !analyse?.nombreSessions
      ? 'Aucune session appariée disponible pour effectuer ce contrôle. Vérifiez que les pointages ont été chargés et rapprochés.'
    : messages.length
      ? `${messages.length} point(s) à examiner à partir des pointages disponibles.`
      : `Aucun signal de repos quotidien inférieur à ${reposMinimumHeures} h ni de travail dans la plage de nuit n’a été identifié dans les pointages disponibles. Ce contrôle n’exclut pas des données manquantes ni les règles ou dérogations propres à la situation.`

  return <>
    <button
      type="button"
      className={`alerte-repos-hebdomadaire alerte-protection-mineurs ${className}`.trim()}
      title="Protection des mineurs — contrôle renforcé des horaires"
      aria-label={`Protection des mineurs — ouvrir le contrôle pour ${employe?.first_name || ''} ${employe?.last_name || ''}`}
      aria-haspopup="dialog"
      onClick={(event) => { event.stopPropagation(); setOuvert(true) }}
    ><span className="protection-mineurs-icone" aria-hidden="true"><Shield size={17} /><UserRound size={10} /></span></button>
    {ouvert && <PanneauDroit
      titre={`Protection des mineurs · ${employe?.first_name || ''} ${employe?.last_name || ''}`.trim()}
      pays={pays}
      sansSources
      verdict={!juridictionConfiguree ? 'Règle locale à configurer' : messages.length ? `${messages.length} point(s) à vérifier` : (!analyseDisponible || incomplets.length || !analyse?.nombreSessions) ? 'Contrôle incomplet' : 'Aucun signal identifié'}
      ton={messages.length ? 'alerte' : (!juridictionConfiguree || !analyseDisponible || incomplets.length || !analyse?.nombreSessions) ? 'inconnu' : 'neutre'}
      explication={`${resume}${messages.length ? `\n\n${messages.map((message, index) => `${index + 1}. ${message}`).join('\n')}` : ''}`}
      consequence={`Il s’agit d’un signal de prévention, pas d’un constat automatique d’infraction. Le résultat dépend de l’âge à la date des faits, de l’exhaustivité et de la qualité des pointages ainsi que du régime applicable. Vérifiez les dérogations prévues par les textes.${reglesLocales?.noteNuit ? ` À noter : ${reglesLocales.noteNuit}` : ''}`}
      surFermer={() => setOuvert(false)}
    />}
  </>
}
