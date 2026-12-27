// Deux questions, deux réponses : l'horloge explique le calcul de l'entreprise ;
// la balance confronte uniquement ce qui est réellement connu au droit du pays.
import { useEffect, useState } from 'react'
import PanneauDroit, { sourcesDuDomaine } from './PanneauDroit'
import { hhmm, jourCourt } from './LigneJourHeuresSup'
import { plafondJournalierPays } from '../services/plafondJournalierPays'
import { reglePays, DOMAINE_HS } from '../lib/conformiteTempsTravail'
import { sourceFondeRegle } from '../lib/socleJuridique'

const duree = (secondes) => secondes == null || !Number.isFinite(Number(secondes))
  ? 'durée inconnue' : Number(secondes) > 0 ? hhmm(secondes) : '0 h 00'
const taux = (valeur) => valeur == null || !Number.isFinite(Number(valeur))
  ? 'taux non renseigné' : `${valeur} %`

export default function ModaleCalculJour({ jour, pays, vue = 'calcul', surFermer }) {
  const [maintenant, setMaintenant] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setMaintenant(Date.now()), 15000)
    return () => window.clearInterval(timer)
  }, [])
  const debutSession = jour?.openSessionIn?.check_time ? new Date(jour.openSessionIn.check_time).getTime() : NaN
  const secondesSessionOuverte = Number.isFinite(debutSession) && maintenant >= debutSession
    && maintenant - debutSession <= 18 * 60 * 60 * 1000
    ? Math.floor((maintenant - debutSession) / 1000)
    : null
  const o = jour?.overtime || {}
  const r = o.resolution
  const depasse = o.depassementPlafond

  if (vue === 'droit') {
    const plafond = plafondJournalierPays(pays)
    const sourcesTemps = pays ? sourcesDuDomaine(pays, 'temps_travail') : { sources: [] }
    const sourceConnue = sourcesTemps.sources.some((s) => sourceFondeRegle(s).ok)
    const mesureConnue = jour?.totalSecondes != null
      && Number.isFinite(Number(jour.totalSecondes)) && Number(jour.totalSecondes) >= 0
    const verifiable = Boolean(plafond?.article && sourceConnue && mesureConnue)
    const auDela = verifiable && Number(jour.totalSecondes) > plafond.valeur * 3600

    // Les paliers ne sont pas déduits du calcul journalier : ils proviennent
    // de la fiche pays. Sans source lue ou article, rien n'est présenté comme droit.
    const base = reglePays(pays, DOMAINE_HS, 'decompte')
    const premier = reglePays(pays, DOMAINE_HS, 'majoration_41_48')
    const second = reglePays(pays, DOMAINE_HS, 'majoration_au_dela_48')
    const sourcesHS = pays ? sourcesDuDomaine(pays, DOMAINE_HS).sources : []
    const hsConnue = base?.valeur === 'hebdomadaire' && base.article
      && premier?.article && second?.article && Number.isFinite(premier.valeur)
      && Number.isFinite(second.valeur) && sourcesHS.some((s) => sourceFondeRegle(s).ok)

    // Le domaine peut contenir plusieurs textes : répéter l'article du code
    // sur chaque source attribuerait cet article à un décret distinct.
    return (
      <PanneauDroit
        titre={`La règle du ${jourCourt(jour?.dateStr)}`}
        pays={pays}
        domaine="temps_travail"
        article={verifiable ? plafond.article : null}
        articleSurSources={false}
        verdict={!verifiable ? 'Contrôle du plafond indisponible' : auDela ? 'Plafond journalier dépassé' : 'Plafond journalier non dépassé'}
        ton={!verifiable ? 'inconnu' : auDela ? 'alerte' : 'ok'}
        explication={verifiable
          ? `Temps enregistré : ${duree(jour.totalSecondes)}. Le plafond déclaré par le pays est de ${plafond.valeur} h (${plafond.article}) : il ${auDela ? 'est dépassé' : 'n’est pas dépassé'} sur les données disponibles.`
          : 'Le temps enregistré ou une règle de plafond suffisamment documentée manque : aucune conclusion sur ce plafond.'}
        consequence="Ce contrôle ne vérifie pas toutes les obligations. Les dérogations, le contrat, la semaine complète et le paiement restent à vérifier."
        surFermer={surFermer}
      >
        {hsConnue && (
          <section className="pd-textes">
            <h3 className="pd-section-titre">Majoration des heures supplémentaires</h3>
            <p className="pd-explication">
              La fiche du pays prévoit un décompte hebdomadaire ({base.article}).
              {' '}{premier.libelle} : au moins {premier.valeur} % ; {second.libelle} : au moins {second.valeur} % ({second.article}).
              Les tranches de la journée sont un calcul distinct ; la semaine complète et les règles applicables restent à vérifier.
            </p>
            {sourcesHS.map((source) => (
              <p className="pd-consequence" key={source.cle}>
                {source.reference} · {source.apparence.mot}
                {source.url && <> · <a href={source.url} target="_blank" rel="noreferrer noopener">Consulter le texte</a></>}
              </p>
            ))}
          </section>
        )}
      </PanneauDroit>
    )
  }

  const normal = Number(o.overtimeSeconds) || 0
  const major = Number(o.overtimeMajorSeconds) || 0
  const tranches = [
    normal > 0 ? `${duree(normal)} à ${taux(o.rateApplied)}` : null,
    major > 0 ? `${duree(major)} à ${taux(o.rateMajorApplied)}` : null,
  ].filter(Boolean)
  // Ne reconstituer le seuil de bascule que si les trois tranches
  // expliquent exactement les secondes travaillées, sans supposer un cas
  // particulier (jour non ouvré, refus ou absence de données).
  const seuil = Number(o.contractualSeconds)
  const travaille = Number(jour?.totalSecondes)
  const basculeVerifiable = !o.refus && normal > 0 && major > 0
    && o.contractualSeconds != null && jour?.totalSecondes != null
    && Number.isFinite(seuil) && Number.isFinite(travaille)
    && seuil + normal + major === travaille
  const explication = [
    secondesSessionOuverte != null
      ? `Les paires entrée-sortie confirmées totalisent ${duree(jour?.totalSecondes)}. Un pointage d’entrée est encore ouvert depuis ${hhmm(secondesSessionOuverte)} : cette durée écoulée est affichée à part et n’est pas ajoutée au temps travaillé confirmé avant l’enregistrement de la sortie.`
      : o.refus && o.refusReason === 'planning_or_daily_threshold_unavailable'
        ? `Heures pointées : ${duree(jour?.totalSecondes)}. Aucun horaire n’est disponible pour cette journée (${jour?.scheduleInfo?.label || 'planning introuvable'}). L’application garde les heures pointées, mais ne calcule pas les heures supplémentaires de la journée sans connaître les heures prévues. Cela ne veut pas dire que le seuil est zéro. Le contrôle de la semaine est séparé et dépend des données disponibles pour cette semaine.`
        : o.thresholdSource === 'holiday'
          ? `Journée reconnue comme fériée et déclarée non travaillée. Le moteur applique la règle spéciale « tout temps travaillé est classé en heures fériées » : le seuil journalier de 0 h 00 vient de cette règle, pas d’un planning absent. Temps enregistré : ${duree(jour?.totalSecondes)}.`
          : o.thresholdSource === 'settings_default'
            ? `Aucun horaire individuel ou d’entreprise n’a fourni de seuil pour cette journée. Le calcul utilise le seuil de secours des réglages (${duree(o.contractualSeconds)}; 8 h par défaut si aucun réglage journalier n’est renseigné), et non un seuil nul.`
            : `Cette journée compte ${duree(jour?.totalSecondes)} travaillées, comparées au seuil de ${duree(o.contractualSeconds)}.`,
    o.refus
      ? o.refusReason === 'planning_or_daily_threshold_unavailable'
        ? 'La ventilation en heures supplémentaires et en majorations est suspendue : vérifiez le planning ou un seuil journalier explicitement configuré.'
        : 'Le calcul journalier a été refusé : vérifiez les informations nécessaires.'
      : tranches.length
        ? `Le calcul journalier donne ${tranches.join(' plus ')}.`
        : 'Le calcul journalier ne produit aucune heure supplémentaire.',
    basculeVerifiable
      ? `Le second taux commence après ${duree(seuil + normal)} travaillées : le seuil de ${duree(seuil)} plus ${duree(normal)} dans la première tranche.`
      : null,
    'Ce découpage utilise les réglages et le planning disponibles ; il ne remplace pas la vérification hebdomadaire du droit applicable.',
  ].filter(Boolean).join(' ')

  return (
    <PanneauDroit
      titre={`Le calcul du ${jourCourt(jour?.dateStr)}`}
      pays={pays}
      article="comment ce jour est calculé"
      verdict="Le calcul"
      ton={depasse ? 'alerte' : 'inconnu'}
      icone="calcul"
      explication={explication}
      consequence={o.refus && o.refusReason === 'planning_or_daily_threshold_unavailable'
        ? 'Aucune majoration automatique n’est calculée pour cette journée tant que les heures prévues ne sont pas connues.'
        : r ? `Seuil retenu : ${r.seuilAppliqueHeures} h — ${r.motif}` : null}
      sansSources
      surFermer={surFermer}
    />
  )
}
