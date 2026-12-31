import { useEffect, useState } from 'react'
import { History, X, RefreshCw, Search } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { formaterDateHeureLocale } from '../utils/timezoneUtils'
import './EmployeeChangeHistoryModal.css'

const LIBELLES_CHAMPS = {
  first_name: 'Prénom',
  last_name: 'Nom',
  email: 'E-mail',
  phone: 'Téléphone',
  department: 'Service',
  position: 'Poste',
  hire_date: 'Date d’embauche',
  contract_type: 'Type de contrat',
  contract_end_date: 'Fin de contrat',
  professional_category: 'Catégorie professionnelle',
  echelon: 'Échelon',
  classification: 'Classification',
  date_of_birth: 'Date de naissance',
  place_of_birth: 'Lieu de naissance',
  nationality: 'Nationalité',
  gender: 'Genre',
  marital_status: 'Situation familiale',
  dependents_count: 'Personnes à charge',
  national_id_number: 'Pièce d’identité',
  cnps_number: 'N° CNPS / sécurité sociale',
  tax_id_number: 'Identifiant fiscal',
  photo_url: 'Photo',
  matricule: 'Matricule',
  enterprise_id: 'Entreprise',
  is_active: 'État de la fiche',
  employee_portal_enabled: 'Accès au portail',
  pin_hash: 'Code PIN',
  manager_employee_id: 'Responsable hiérarchique principal',
  responsabilites_secondaires: 'Responsabilités complémentaires',
}

const LIBELLES_ACTIONS = {
  created: 'Fiche créée',
  updated: 'Fiche modifiée',
  deactivated: 'Fiche désactivée',
  reactivated: 'Fiche réactivée',
  deleted: 'Fiche supprimée',
}

function afficherValeur(value, sensitive) {
  if (sensitive || value === '[masqué]') return 'Valeur protégée'
  if (value === null || value === undefined || value === '') return 'Non renseigné'
  if (typeof value === 'boolean') return value ? 'Oui' : 'Non'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

/* Ce que l'on lit à l'écran pour un champ modifié. L'affichage et la recherche
   partagent ce texte : on ne trouve que ce qui est visible (une valeur masquée
   ou un code PIN ne se cherche pas). */
function transitionPour(field, values) {
  if (field === 'manager_employee_id') return 'Responsable principal modifié'
  if (field === 'responsabilites_secondaires') return 'Rattachements complémentaires mis à jour'
  if (field === 'pin_hash') return 'Code mis à jour — sa valeur n’est jamais affichée ici'
  if (values?.sensitive || values?.before === '[masqué]' || values?.after === '[masqué]') {
    return 'Donnée modifiée — valeur masquée pour protéger votre confidentialité'
  }
  return `${afficherValeur(values?.before)} → ${afficherValeur(values?.after)}`
}

function libelleChamp(field) {
  return LIBELLES_CHAMPS[field] || field.replaceAll('_', ' ')
}

/* Texte cherchable d'une entrée : action, date, auteur, champs et transitions affichés. */
function texteCherchable(evenement, fuseau) {
  const champs = Object.entries(evenement.changed_fields || {})
    .map(([field, values]) => `${libelleChamp(field)} ${transitionPour(field, values)}`)
  return [
    LIBELLES_ACTIONS[evenement.action] || 'Fiche modifiée',
    formaterDateHeureLocale(evenement.occurred_at, fuseau),
    evenement.actor_label || 'Système',
    ...champs,
  ].join(' ')
}

function normaliser(texte) {
  return String(texte || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

function HistoriqueEntree({ evenement, fuseau }) {
  const changements = Object.entries(evenement.changed_fields || {})
  return (
    <li className="ech-entree">
      <div className="ech-meta">
        <strong>{LIBELLES_ACTIONS[evenement.action] || 'Fiche modifiée'}</strong>
        <time dateTime={evenement.occurred_at}>
          {formaterDateHeureLocale(evenement.occurred_at, fuseau)}
        </time>
      </div>
      <p className="ech-auteur">Par {evenement.actor_label || 'Système'}</p>
      {changements.length > 0 && (
        <ul className="ech-champs">
          {changements.map(([field, values]) => (
            <li key={field}>
              <span>{libelleChamp(field)}</span>
              <span className="ech-transition">{transitionPour(field, values)}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

export default function EmployeeChangeHistoryModal({ employeeId, timezone, refreshKey = 0 }) {
  const [ouvert, setOuvert] = useState(false)
  const [result, setResult] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [recherche, setRecherche] = useState('')

  useEffect(() => {
    if (!employeeId || !ouvert) return undefined
    let cancelled = false
    supabase.rpc('encheck_employee_change_history', {
      p_employee_id: employeeId,
      p_limit: 50,
    }).then(({ data, error }) => {
      if (cancelled) return
      setResult({
        employeeId,
        refreshKey,
        reloadKey,
        error: Boolean(error),
        events: error || !Array.isArray(data) ? [] : data,
      })
    }).catch(() => {
      if (!cancelled) setResult({ employeeId, refreshKey, reloadKey, error: true, events: [] })
    })
    return () => { cancelled = true }
  }, [employeeId, ouvert, refreshKey, reloadKey])

  const currentResult = result?.employeeId === employeeId
    && result?.refreshKey === refreshKey
    && result?.reloadKey === reloadKey
  const loading = Boolean(employeeId) && ouvert && !currentResult
  const error = currentResult && result.error
  const toutes = currentResult && !error ? result.events : []
  const requete = normaliser(recherche.trim())
  const events = requete
    ? toutes.filter((e) => normaliser(texteCherchable(e, timezone)).includes(requete))
    : toutes

  const surTouche = (evenement) => {
    if (evenement.key === 'Escape') setOuvert(false)
  }
  useEffect(() => {
    document.addEventListener('keydown', surTouche)
    return () => document.removeEventListener('keydown', surTouche)
  }, [])

  const titreOuverture = events.length > 0
    ? `Historique de la fiche (${events.length} modification${events.length > 1 ? 's' : ''})`
    : 'Historique de la fiche (aucune modification)'

  return (
    <>
      <button
        type="button"
        className="ech-bouton-ouverture"
        onClick={() => { setReloadKey((v) => v + 1); setRecherche(''); setOuvert(true) }}
        aria-label={titreOuverture}
      >
        <History size={15} aria-hidden="true" />
        <span>Historique de la fiche</span>
      </button>

      {ouvert && (
        <div
          className="ech-overlay"
          role="presentation"
          onClick={() => setOuvert(false)}
        >
          <section
            className="ech-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Historique de la fiche"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="ech-tete">
              <div className="ech-tete-gauche">
                <History size={17} aria-hidden="true" />
                <h2 className="ech-titre">Historique de la fiche</h2>
              </div>
              <button
                type="button"
                className="ech-fermer"
                onClick={() => setOuvert(false)}
                aria-label="Fermer l’historique"
              >
                <X size={18} />
              </button>
            </header>

            {!loading && !error && toutes.length > 0 && (
              <div className="ech-recherche-zone">
                <label className="ech-recherche">
                  <Search size={15} aria-hidden="true" />
                  <span className="ech-sr-only">Rechercher dans l’historique</span>
                  <input
                    type="search"
                    value={recherche}
                    onChange={(e) => setRecherche(e.target.value)}
                    placeholder="Rechercher : nom, date, champ…"
                    autoComplete="off"
                  />
                </label>
                {requete && (
                  <span className="ech-recherche-compte" role="status">
                    {events.length} sur {toutes.length}
                  </span>
                )}
              </div>
            )}
            {loading && (
              <p className="ech-vide" role="status">Chargement de l’historique…</p>
            )}
            {!loading && error && (
              <p className="ech-erreur" role="alert">
                Historique momentanément indisponible. Réessayez dans un instant.
              </p>
            )}
            {!loading && !error && toutes.length === 0 && (
              <p className="ech-vide">Aucun changement n’a encore été journalisé pour cette fiche.</p>
            )}
            {!loading && !error && toutes.length > 0 && events.length === 0 && (
              <p className="ech-vide">Aucune entrée ne correspond à « {recherche.trim()} ».</p>
            )}
            {!loading && !error && events.length > 0 && (
              <ol className="ech-liste">
                {events.map((event) => (
                  <HistoriqueEntree key={event.id} evenement={event} fuseau={timezone} />
                ))}
              </ol>
            )}
            {!loading && !error && events.length > 0 && (
              <footer className="ech-pied">
                <button
                  type="button"
                  className="ech-actualiser"
                  onClick={() => setReloadKey((v) => v + 1)}
                  disabled={loading}
                  aria-label="Actualiser l’historique"
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>Actualiser</span>
                </button>
              </footer>
            )}
          </section>
        </div>
      )}
    </>
  )
}
