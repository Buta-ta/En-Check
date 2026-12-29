import { useCallback, useEffect, useState } from 'react'
import { ArrowUpRight, LoaderCircle } from 'lucide-react'
import { supabase } from '../lib/supabase'
import './ReglagesAlertesGenerales.css'

const LIBELLES = { presence: 'Présence & pointage', charge: 'Temps de travail', rh: 'Ressources humaines', cout: 'Paie & coûts' }
const CODES_PREFERENCES = new Set([
  'absence_non_declaree', 'repos_insuffisant', 'plafond_hebdomadaire', 'borne_muette',
  'salarie_silencieux', 'double_badge', 'echeance_paie', 'pointage_manque',
  'demande_heures_supplementaires', 'anomalie_pointage', 'echeance_contrat',
])

function lienReglage(item) {
  if (!item.configuration_route) return null
  if (item.signal_code === 'echeance_retraite') return `${item.configuration_route}?ouvrir=reglage-retraite`
  if (item.signal_code === 'retard') return `${item.configuration_route}?vue=temps-travail#cp-vue-temps-travail`
  if (item.configuration_route === '/mon-entreprise') return `${item.configuration_route}#regles-temps-travail`
  return item.configuration_route
}

export default function ReglagesAlertesGenerales({ enterpriseId }) {
  const [items, setItems] = useState([])
  const [preferences, setPreferences] = useState({})
  const [busy, setBusy] = useState(true)
  const [saving, setSaving] = useState(null)
  const [error, setError] = useState('')
  const [preferenceError, setPreferenceError] = useState('')
  const [preferenceNotice, setPreferenceNotice] = useState('')

  const refresh = useCallback(async () => {
    if (!enterpriseId) return
    setBusy(true); setError(''); setPreferenceError('')
    const [catalogue, resultatsPreferences] = await Promise.all([
      supabase.rpc('radar_alertes_configuration_lire', { p_entreprise: enterpriseId }),
      supabase.rpc('radar_notification_preferences_lire', { p_enterprise: enterpriseId }),
    ])
    if (catalogue.error) setError(catalogue.error.message || 'Impossible de charger les règles.')
    else setItems(catalogue.data || [])
    if (resultatsPreferences.error) setPreferenceError(resultatsPreferences.error.message || 'Impossible de charger les préférences de notification.')
    else setPreferences(Object.fromEntries((resultatsPreferences.data || []).map((row) => [row.signal_code, row])))
    setBusy(false)
  }, [enterpriseId])

  useEffect(() => { Promise.resolve().then(refresh) }, [refresh])

  const toggle = async (item, enabled) => {
    setSaving(item.signal_code); setError('')
    const { error: err } = await supabase.rpc('radar_alerte_activation_definir', { p_entreprise: enterpriseId, p_code: item.signal_code, p_enabled: enabled })
    if (err) setError(err.message || 'La modification n’a pas été enregistrée.')
    else setItems((all) => all.map((x) => x.signal_code === item.signal_code ? { ...x, enabled } : x))
    setSaving(null)
  }

  const togglePreference = async (item, channel, enabled) => {
    const code = item.signal_code
    const current = preferences[code] || {}
    const next = {
      email_enabled: channel === 'email' ? enabled : current.email_enabled === true,
      push_enabled: channel === 'push' ? enabled : current.push_enabled === true,
      sound_enabled: current.sound_enabled === true,
      daily_digest_enabled: current.daily_digest_enabled === true,
      digest_hour: Number.isInteger(current.digest_hour) ? current.digest_hour : 8,
    }
    const key = `${code}:${channel}`
    setSaving(key); setPreferenceError(''); setPreferenceNotice('')
    const { error: err } = await supabase.rpc('radar_notification_preference_set', {
      p_enterprise: enterpriseId,
      p_signal_code: code,
      p_email_enabled: next.email_enabled,
      p_push_enabled: next.push_enabled,
      p_sound_enabled: next.sound_enabled,
      p_daily_digest_enabled: next.daily_digest_enabled,
      p_digest_hour: next.digest_hour,
    })
    if (err) setPreferenceError(err.message || 'La préférence n’a pas été enregistrée.')
    else {
      setPreferences((all) => ({ ...all, [code]: { ...current, signal_code: code, ...next } }))
      setPreferenceNotice(`Préférence enregistrée pour « ${item.label} » sur votre compte.`)
    }
    setSaving(null)
  }

  const families = [...new Set(items.map((x) => x.family))]
  const notificationItems = items.filter((item) => CODES_PREFERENCES.has(item.signal_code))

  return <section className="rag-embedded" aria-label="Autres règles générales d’alerte">
    <header className="rag-embedded-head"><b>Autres règles générales</b><span>Alertes de l’entreprise · pays {items[0]?.country_code || '…'}</span></header>
    <p className="rag-embedded-intro">Activez les alertes gérées ici. Les seuils et règles déjà configurés dans les pages métier restent à leur emplacement.</p>
    {error && <p className="rag-error" role="alert">{error}</p>}
    {busy ? <div className="rag-loading"><LoaderCircle className="rag-spin"/> Chargement des règles d’alerte…</div> : families.map((family) => <div className="rag-family" key={family}>
      <h3>{LIBELLES[family] || family}</h3>
      {items.filter((x) => x.family === family).map((x) => <article className="rag-row" key={x.signal_code}>
        <div className="rag-row-copy"><strong>{x.label}</strong><p>{x.description}</p>
          {x.status_note && <small>{x.status_note}</small>}
          {x.configuration_mode === 'versioned_rule' && <small>Le paramètre reste dans <a href={x.configuration_route}>les règles de temps de travail</a>.</small>}
          {x.configuration_mode === 'general_toggle' && x.configuration_route && <small>Le seuil associé reste dans <a href={x.configuration_route}>les règles de temps de travail</a>.</small>}
          {x.configuration_mode === 'existing_page' && <small>Conservez ce réglage dans la page métier indiquée.</small>}
          {x.configuration_mode === 'source_gap' && <small>Indisponible : la source n’est pas encore fiabilisée.</small>}
        </div>
        {x.can_toggle ? <label className="rag-switch"><input type="checkbox" checked={x.enabled} disabled={saving === x.signal_code} onChange={(e) => toggle(x, e.target.checked)}/><span>{saving === x.signal_code ? 'Enregistrement…' : x.enabled ? 'Activée' : 'Désactivée'}</span></label> : lienReglage(x) ? <a className="rag-action" href={lienReglage(x)}><span>Ouvrir le réglage</span><ArrowUpRight size={14} aria-hidden="true"/></a> : <span className="rag-managed">Réglage indisponible</span>}
      </article>)}
    </div>)}

    {!busy && <section className="rag-notifications" aria-labelledby="rag-notifications-title">
      <div className="rag-notifications-head">
        <div><h3 id="rag-notifications-title">Notifications email &amp; push</h3>
          <p>Ces choix s’appliquent à votre compte pour l’entreprise sélectionnée, pas aux autres administrateurs.</p></div>
        <span className="rag-private-stamp">PRÉFÉRENCE PERSONNELLE</span>
      </div>
      {preferenceError && <p className="rag-error" role="alert">{preferenceError}</p>}
      {preferenceNotice && <p className="rag-success" role="status">{preferenceNotice}</p>}
      {notificationItems.length ? <>
        <div className="rag-notification-columns" aria-hidden="true"><span>Signal Radar</span><span>Email</span><span>Push</span></div>
        {notificationItems.map((item) => {
          const preference = preferences[item.signal_code] || {}
          return <article className="rag-notification-row" key={`notify-${item.signal_code}`}>
            <div><strong>{item.label}</strong><small>{item.description}</small></div>
            <label className="rag-channel-toggle"><input type="checkbox" checked={preference.email_enabled === true} disabled={Boolean(saving) || Boolean(preferenceError)} onChange={(event) => togglePreference(item, 'email', event.target.checked)} aria-label={`Recevoir par email : ${item.label}`}/><span className="rag-sr-only">Email</span></label>
            <label className="rag-channel-toggle"><input type="checkbox" checked={preference.push_enabled === true} disabled={Boolean(saving) || Boolean(preferenceError)} onChange={(event) => togglePreference(item, 'push', event.target.checked)} aria-label={`Recevoir par notification push : ${item.label}`}/><span className="rag-sr-only">Push</span></label>
          </article>
        })}
      </> : <p className="rag-notifications-empty">Aucun signal disponible pour les préférences email/push.</p>}
      <p className="rag-notifications-note">Les notifications partent uniquement si le signal est ouvert et qu’un canal est activé. L’email doit être vérifié ; le push nécessite un abonnement actif. Modifier ces cases n’envoie pas immédiatement de message.</p>
    </section>}

    <p className="rag-disclaimer">Les alertes signalent des éléments à vérifier et ne constituent pas un constat juridique. Les règles pays viennent de la fiche pays et des réglages métier associés.</p>
  </section>
}
