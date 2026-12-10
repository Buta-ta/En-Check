import { useEffect, useState } from 'react'
import { History, RefreshCw } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { formaterDateHeureLocale } from '../utils/timezoneUtils'
import './EmployeeChangeHistory.css'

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

function HistoriqueEntree({ evenement, fuseau }) {
  const changements = Object.entries(evenement.changed_fields || {})
  return (
    <li className="e360-historique-entree">
      <div className="e360-historique-meta">
        <strong>{LIBELLES_ACTIONS[evenement.action] || 'Fiche modifiée'}</strong>
        <time dateTime={evenement.occurred_at}>
          {formaterDateHeureLocale(evenement.occurred_at, fuseau)}
        </time>
      </div>
      <p className="e360-historique-auteur">
        Par {evenement.actor_label || 'Système'}
      </p>
      {changements.length > 0 && (
        <ul className="e360-historique-champs">
          {changements.map(([field, values]) => (
            <li key={field}>
              <span>{LIBELLES_CHAMPS[field] || field.replaceAll('_', ' ')}</span>
              <span className="e360-historique-transition">
                {field === 'manager_employee_id'
                  ? 'Responsable principal modifié'
                  : field === 'responsabilites_secondaires'
                    ? 'Rattachements complémentaires mis à jour'
                    : field === 'pin_hash'
                      ? 'Code mis à jour — sa valeur n’est jamais affichée ici'
                      : values?.sensitive || values?.before === '[masqué]' || values?.after === '[masqué]'
                        ? 'Donnée modifiée — valeur masquée pour protéger votre confidentialité'
                        : <>
                          {afficherValeur(values?.before)}
                          <span aria-hidden="true"> → </span>
                          {afficherValeur(values?.after)}
                        </>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

export default function EmployeeChangeHistory({ employeeId, timezone, refreshKey = 0 }) {
  const [result, setResult] = useState(null)
  const [expanded, setExpanded] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!employeeId) return undefined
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
  }, [employeeId, refreshKey, reloadKey])

  const currentResult = result?.employeeId === employeeId
    && result?.refreshKey === refreshKey
    && result?.reloadKey === reloadKey
  const loading = Boolean(employeeId) && !currentResult
  const error = currentResult && result.error
  const events = currentResult && !error ? result.events : []
  const visibles = expanded ? events : events.slice(0, 8)

  return (
    <section className="e360-carte e360-carte--sable e360-historique" aria-label="Historique des modifications de la fiche">
      <h3 className="e360-carte-titre">
        <span className="e360-historique-titre"><History size={14} aria-hidden="true" /> Historique de la fiche</span>
        <button
          type="button"
          className="e360-historique-actualiser"
          onClick={() => setReloadKey((value) => value + 1)}
          disabled={loading}
          aria-label="Actualiser l’historique"
          title="Actualiser"
        >
          <RefreshCw size={13} aria-hidden="true" />
        </button>
      </h3>

      {loading && <p className="e360-vide" role="status">Chargement de l’historique…</p>}
      {!loading && error && (
        <p className="e360-historique-erreur" role="alert">
          Historique momentanément indisponible. Réessayez dans un instant.
        </p>
      )}
      {!loading && !error && events.length === 0 && (
        <p className="e360-vide">Aucun changement n’a encore été journalisé depuis l’activation de l’historique.</p>
      )}
      {!loading && !error && events.length > 0 && (
        <>
          <ol className="e360-historique-liste">
            {visibles.map((event) => (
              <HistoriqueEntree key={event.id} evenement={event} fuseau={timezone} />
            ))}
          </ol>
          {events.length > 8 && (
            <button
              type="button"
              className="e360-historique-plus"
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? 'Réduire' : `Afficher les ${events.length} événements`}
            </button>
          )}
        </>
      )}
    </section>
  )
}
