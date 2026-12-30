import PanneauDroit, { sourcesDuDomaine } from './PanneauDroit'
import { DOMAINE_TEMPS } from '../lib/conformiteTempsTravail'
import { evaluerLiensSourcesRegle } from '../lib/liensSourcesRegle'

const formatMinutes = (minutes) => `${Math.floor((Number(minutes) || 0) / 60)} h ${String((Number(minutes) || 0) % 60).padStart(2, '0')}`

export default function ModaleAlertePlanning({ alerte, vue = 'calcul', surFermer }) {
  if (!alerte) return null
  const { employee, pays, debut, fin, minutesSemaine, seuilHebdo, plafondHebdo, plafondJour, joursAuDela = [], hebdoAuDelaSeuil, hebdoAuDelaPlafond } = alerte
  const sources = pays ? sourcesDuDomaine(pays, DOMAINE_TEMPS).sources : []
  const sourcesRegle = alerte.sourcesRegle || []
  const sourceVerifiee = sourcesRegle.length > 0
    && sourcesRegle.every((item) => evaluerLiensSourcesRegle(item.links, { countryCode: pays }).ok)
  const disponible = Boolean(sourceVerifiee && Number.isFinite(minutesSemaine))
  const depassePlafond = joursAuDela.length > 0 || hebdoAuDelaPlafond
  const verdict = !disponible
    ? 'Règle ou planning non vérifiable'
    : depassePlafond
      ? 'Horaire planifié au-delà du plafond déclaré'
      : hebdoAuDelaSeuil
        ? 'Heures supplémentaires prévues à vérifier'
        : 'Aucun seuil dépassé'
  const jours = joursAuDela.length
    ? `Journée(s) au-delà de ${plafondJour} h : ${joursAuDela.map((jour) => `${jour.date} (${formatMinutes(jour.minutes)})`).join(', ')}.`
    : 'Aucune journée planifiée au-delà du plafond journalier déclaré.'
  const explication = vue === 'calcul'
    ? `Planning prévu pour ${employee.first_name} ${employee.last_name}, du ${debut} au ${fin}. Total hebdomadaire : ${formatMinutes(minutesSemaine)}. Seuil hebdomadaire de référence : ${seuilHebdo} h; plafond hebdomadaire déclaré : ${plafondHebdo} h. ${jours}`
    : `La fiche juridique de ${pays} déclare une durée de référence de ${seuilHebdo} h par semaine, un plafond hebdomadaire de ${plafondHebdo} h et un plafond journalier de ${plafondJour} h. Le planning prévu est comparé à ces règles documentées; cette comparaison n’établit pas le temps réellement travaillé.`

  return (
    <PanneauDroit
      titre={vue === 'calcul' ? 'Calcul prévisionnel du planning' : 'Règle juridique du planning'}
      pays={pays}
      domaine={DOMAINE_TEMPS}
      sourcesRegle={sourcesRegle}
      article={vue === 'calcul' ? 'horaires prévus' : 'durée du travail'}
      verdict={verdict}
      ton={!disponible ? 'inconnu' : depassePlafond || hebdoAuDelaSeuil ? 'alerte' : 'ok'}
      icone={vue === 'calcul' ? 'calcul' : 'droit'}
      explication={disponible ? explication : 'Les horaires ou la règle juridique ne sont pas disponibles avec une preuve suffisante. Aucune alerte de conformité ne peut être conclue.'}
      consequence="Il s’agit d’un horaire planifié, pas d’un constat de présence. Les absences, changements ultérieurs, pauses effectivement prises, équivalences sectorielles, dérogations et autorisations doivent être vérifiés. Aucun temps réel ni montant de paie n’est modifié."
      surFermer={surFermer}
    >
      {sources.map((source) => (
        <p className="pd-consequence" key={source.cle}>
          {source.reference} · {source.apparence.mot}
          {source.url && <> · <a href={source.url} target="_blank" rel="noreferrer noopener">Consulter le texte</a></>}
        </p>
      ))}
    </PanneauDroit>
  )
}
