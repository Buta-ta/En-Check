import { useState } from 'react'
import { ChevronLeft, ChevronRight, CircleDashed } from 'lucide-react'
import { evaluerControleSemaine } from '../lib/controleHebdomadaire'
import { jourCourt } from '../utils/jourCourt'
import { libelleOrigineSeuil } from '../services/plafondHebdomadaire'
import AlerteHebdoCard from './AlerteHebdoCard'
import ControleIndisponible from './ControleIndisponible'
import EnSavoirPlus from './EnSavoirPlus'

function indexInitial(semaines, aujourdHui) {
  if (aujourdHui) {
    const enCours = semaines.findIndex((semaine) =>
      semaine.debut <= aujourdHui && aujourdHui <= semaine.fin)
    if (enCours >= 0) return enCours

    let dernierePasse = -1
    for (let index = 0; index < semaines.length; index += 1) {
      if (semaines[index].fin < aujourdHui) dernierePasse = index
    }
    if (dernierePasse >= 0) return dernierePasse

    const premiereAVenir = semaines.findIndex((semaine) => semaine.debut > aujourdHui)
    if (premiereAVenir >= 0) return premiereAVenir
  }
  return Math.max(0, semaines.length - 1)
}

function libellePeriode(semaine, index, indexCourant) {
  const intervalle = `du ${jourCourt(semaine.debut)} au ${jourCourt(semaine.fin)}`
  if (index === indexCourant) return `Cette semaine — ${intervalle}`
  if (indexCourant >= 0 && index === indexCourant - 1) return `Semaine dernière — ${intervalle}`
  if (indexCourant >= 0 && index === indexCourant + 1) return `Semaine suivante — ${intervalle}`
  return `Semaine ${intervalle}`
}

function formatHeures(value) {
  return Number(value).toLocaleString('fr-FR', { maximumFractionDigits: 2 })
}

function BarreNavigation({ index, nombre, allerPrecedent, allerSuivant }) {
  return (
    <span className="e360-controle-navigation" role="group" aria-label="Navigation entre les semaines d’heures supplémentaires">
      <button
        type="button"
        className="e360-controle-nav-bouton"
        onClick={allerPrecedent}
        disabled={index <= 0}
        aria-label="Semaine précédente"
        title="Semaine précédente"
      >
        <ChevronLeft size={16} aria-hidden="true" />
      </button>
      <span className="e360-controle-nav-position" aria-hidden="true">{index + 1}/{nombre}</span>
      <button
        type="button"
        className="e360-controle-nav-bouton"
        onClick={allerSuivant}
        disabled={index >= nombre - 1}
        aria-label="Semaine suivante"
        title="Semaine suivante"
      >
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </span>
  )
}

function CarteSemaine({ semaine, verification, index, nombre, indexCourant, allerPrecedent, allerSuivant, className = '' }) {
  const source = verification.source ? libelleOrigineSeuil(verification.source) : null
  const detailSeuil = verification.seuil !== null && verification.seuil !== undefined
    ? `Seuil appliqué : ${formatHeures(verification.seuil)} h / semaine${source ? ` (${source})` : ''}.`
    : 'Aucun seuil proposé ou global n’est présenté comme appliqué à cette semaine.'
  const detailHeures = verification.heures !== null && verification.heures !== undefined
    ? `Heures calculées à partir des pointages enregistrés : ${formatHeures(verification.heures)} h.`
    : null
  const details = [verification.details, detailSeuil, detailHeures,
    'Le contrôle compare les heures enregistrées au seuil hebdomadaire applicable. Il ne prouve ni l’exhaustivité des badgeages ni une conformité juridique.',
  ].filter(Boolean)

  return (
    <section
      className={`e360-carte e360-controle-indisponible e360-controle-semaine ${className}`.trim()}
      role="status"
      aria-label={`Heures supplémentaires — ${verification.libelle}`}
    >
      <h3 className="e360-carte-titre">
        <span className="e360-controle-identite">
          <span className="e360-controle-indisponible-mot">
            <CircleDashed size={16} aria-hidden="true" />
            Heures supplémentaires
          </span>
          <span className="e360-controle-badge" data-statut={verification.etat}>
            {verification.libelle}
          </span>
        </span>
        <BarreNavigation
          index={index}
          nombre={nombre}
          allerPrecedent={allerPrecedent}
          allerSuivant={allerSuivant}
        />
      </h3>

      {verification.seuil !== null && verification.seuil !== undefined && (
        <p className="e360-controle-regle">
          Seuil d’alerte : <strong>{formatHeures(verification.seuil)} h / semaine</strong>
        </p>
      )}

      <div className="e360-controle-situation" aria-live="polite">
        <p className="e360-controle-periode">
          {libellePeriode(semaine, index, indexCourant)}
        </p>
        <p className="e360-controle-indisponible-resume">{verification.resume}</p>
      </div>

      <EnSavoirPlus titre="En savoir plus">
        {details.map((detail) => <p key={detail}>{detail}</p>)}
      </EnSavoirPlus>
    </section>
  )
}

export default function SuiviHeuresSupplementaires({ plafond, className = '', children }) {
  const semaines = Array.isArray(plafond?.semaines)
    ? [...plafond.semaines].filter(Boolean).sort((a, b) => String(a.debut || '').localeCompare(String(b.debut || '')))
    : []
  const [debutSelectionne, setDebutSelectionne] = useState(null)
  const aujourdHui = typeof plafond?.aujourd_hui === 'string' ? plafond.aujourd_hui : null
  const indexCourant = semaines.findIndex((semaine) =>
    aujourdHui && semaine.debut <= aujourdHui && aujourdHui <= semaine.fin)
  const indexSelectionne = semaines.findIndex((semaine) => semaine.debut === debutSelectionne)
  const indexParDefaut = indexInitial(semaines, aujourdHui)
  const index = indexSelectionne >= 0 ? indexSelectionne : indexParDefaut
  const semaine = semaines[index]

  if (!semaine) {
    return (
      <>
        <AlerteHebdoCard plafond={plafond} />
        {children}
        <ControleIndisponible plafond={plafond} className={className} />
      </>
    )
  }

  const verification = evaluerControleSemaine({ semaine, plafond })
  const resultatFiableAvecDepassement = [
    'verifie_depassement',
    'depassement_en_cours',
  ].includes(verification.etat)
  // Le suivi est la voix de la semaine sélectionnée quand sa résolution est
  // absente ou contradictoire ; l’alerte globale conserve les autres semaines.
  const alerteDoitOmettreSemaine = (semaine.regle_resolue === false || semaine.depasse === true)
    && !resultatFiableAvecDepassement
  const plafondAlertes = alerteDoitOmettreSemaine
    ? { ...plafond, semaines: semaines.filter((autre) => autre.debut !== semaine.debut) }
    : plafond
  const allerPrecedent = () => {
    if (index > 0) setDebutSelectionne(semaines[index - 1].debut)
  }
  const allerSuivant = () => {
    if (index < semaines.length - 1) setDebutSelectionne(semaines[index + 1].debut)
  }

  return (
    <>
      <AlerteHebdoCard plafond={plafondAlertes} masquerResume={alerteDoitOmettreSemaine} />
      {children}
      <CarteSemaine
        semaine={semaine}
        verification={verification}
        index={index}
        nombre={semaines.length}
        indexCourant={indexCourant}
        allerPrecedent={allerPrecedent}
        allerSuivant={allerSuivant}
        className={className}
      />
    </>
  )
}
