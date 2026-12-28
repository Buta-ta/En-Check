import { useCallback, useEffect, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import { supabase } from '../lib/supabase'
import './ReglagesAlertesGenerales.css'

const LIBELLES = { presence: 'Présence & pointage', charge: 'Temps de travail', rh: 'Ressources humaines', cout: 'Paie & coûts' }

export default function ReglagesAlertesGenerales({ enterpriseId }) {
  const [items, setItems] = useState([])
  const [busy, setBusy] = useState(true)
  const [saving, setSaving] = useState(null)
  const [error, setError] = useState('')
  const refresh = useCallback(async () => {
    if (!enterpriseId) return
    setBusy(true); setError('')
    const { data, error: err } = await supabase.rpc('radar_alertes_configuration_lire', { p_entreprise: enterpriseId })
    if (err) setError(err.message || 'Impossible de charger les règles.')
    else setItems(data || [])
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
  const families = [...new Set(items.map((x) => x.family))]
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
        {x.can_toggle ? <label className="rag-switch"><input type="checkbox" checked={x.enabled} disabled={saving === x.signal_code} onChange={(e) => toggle(x, e.target.checked)}/><span>{saving === x.signal_code ? 'Enregistrement…' : x.enabled ? 'Activée' : 'Désactivée'}</span></label> : <span className="rag-managed">Gérée ailleurs</span>}
      </article>)}
    </div>)}
    <p className="rag-disclaimer">Les alertes signalent des éléments à vérifier et ne constituent pas un constat juridique. Les règles pays viennent de la fiche pays et des réglages métier associés.</p>
  </section>
}
