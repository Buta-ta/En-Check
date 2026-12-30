import PanneauDroit from './PanneauDroit'
import { DOMAINE_HS, DOMAINE_TEMPS } from '../lib/conformiteTempsTravail'

const heures = (valeur) => valeur !== null && valeur !== undefined && Number.isFinite(Number(valeur))
  ? `${Number(valeur).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} h`
  : 'indisponible'

export default function ModaleDureePeriode({ pointage, periode, vue = 'calcul', surFermer }) {
  const donnees = pointage?.dureePeriode
  const semaine = donnees?.semaines?.find((s) => s.lundi === periode?.lundi)
  const jour = donnees?.jours?.find((j) => j.date === periode?.date)
  const estAnnee = periode?.type === 'annee'
  const estJour = periode?.type === 'jour'
  const codePays = pointage?.employee?.enterprises?.country_code
  const domaine = estAnnee ? DOMAINE_HS : DOMAINE_TEMPS
  const cleRegle = estAnnee ? 'contingent_annuel' : estJour ? 'plafond_journalier' : 'plafond_hebdomadaire'
  const provenance = donnees?.provenancesRegles?.find((item) => item.ruleKey === cleRegle)
  const sourcesRegle = provenance ? [{ ...provenance, label: provenance.label || cleRegle }] : []
  const contingentApplicable = donnees?.contingentAnnuelHeures
  const plafondApplicable = estJour ? donnees?.plafondJournalierHeures : donnees?.plafondHebdomadaireHeures
  const connu = Boolean(donnees?.complet && provenance?.status === 'applicable' && (estAnnee
    ? contingentApplicable != null && donnees?.heuresSupplementairesAnneeEstimees != null
    : estJour ? jour && plafondApplicable != null : semaine && plafondApplicable != null))
  const heuresMesurees = estAnnee ? donnees?.heuresAnnee : estJour ? jour?.heures : semaine?.heures
  const depasse = connu && (estAnnee
    ? Number(donnees.heuresSupplementairesAnneeEstimees) > Number(contingentApplicable)
    : Number(estJour ? jour?.heures : semaine?.heures) > Number(plafondApplicable))
  const approche = connu && !depasse && (estAnnee
    ? donnees?.approcheContingent
    : estJour ? jour?.approchePlafond : semaine?.approchePlafond)
  const alert = depasse || approche
  const titre = estAnnee ? `Cumul annuel · ${periode.annee}` : estJour ? `Journée du ${periode.date}` : `Semaine du ${periode.lundi}`
  const explication = estAnnee
    ? `Temps rapproché depuis le 1er janvier : ${heures(heuresMesurees)}. Estimation des heures au-delà de ${heures(donnees?.seuilHebdomadaireHeures)} par semaine complète : ${heures(donnees?.heuresSupplementairesAnneeEstimees)}. Le contingent issu du lien de règle qualifié est de ${heures(contingentApplicable)}.`
    : estJour
      ? `Temps travaillé calculé pour le ${periode.date} : ${heures(heuresMesurees)}. Le plafond journalier issu du lien de règle qualifié est de ${heures(plafondApplicable)}.`
      : `Temps rapproché du lundi au dimanche : ${heures(heuresMesurees)}. Le plafond hebdomadaire issu du lien de règle qualifié est de ${heures(plafondApplicable)}.`

  return (
    <PanneauDroit
      titre={vue === 'droit' ? `Règle juridique · ${titre}` : `Calcul de durée · ${titre}`}
      pays={codePays}
      domaine={domaine}
      sourcesRegle={sourcesRegle}
      article={provenance?.article || null}
      articleSurSources={false}
      verdict={!connu ? 'Période ou fondement non vérifiable' : depasse ? 'Dépassement à vérifier' : approche ? 'Seuil proche · vérification conseillée' : 'Aucun dépassement constaté'}
      ton={!connu ? 'inconnu' : alert ? 'alerte' : 'ok'}
      icone={vue === 'droit' ? 'droit' : 'calcul'}
      explication={connu ? explication : 'Les données de la période ou la règle du pays ne sont pas disponibles de façon suffisamment complète. Aucun résultat n’est présenté comme conforme ou dépassé.'}
      consequence={estAnnee
        ? `Cumul provisoire depuis le 1er janvier, calculé uniquement sur les semaines civiles entièrement closes et les pointages disponibles; ${donnees?.pointagesIncomplets || 0} entrée(s) sans paire exploitable sont exclues. Il ne vaut pas cumul annuel définitif tant que l’année ou les données ne sont pas closes. L’estimation utilise le seuil hebdomadaire déclaré de ${heures(donnees?.seuilHebdomadaireHeures)}; équivalences sectorielles et dérogations ne sont pas intégrées. Le contingent est proratisé pour un CDD lorsque sa date d’embauche est connue. Au Bénin, l’art. 145 prévoit une autorisation préalable au-delà du contingent : ce constat ne prouve ni l’absence ni la présence de cette autorisation et ne constitue pas un verdict juridique.`
        : 'Le temps est calculé à partir des paires entrée/sortie confirmées; les pauses réelles connues sont déduites lorsqu’elles ne sont pas déjà hors des paires badgeées. Les pauses non enregistrées ne peuvent pas être estimées. Ce résultat n’est pas un verdict juridique ni une correction de paie.'}
      surFermer={surFermer}
    />
  )
}
