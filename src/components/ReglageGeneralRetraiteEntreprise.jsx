import { useEffect, useState } from 'react'
import { Settings2, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useTheme } from '../contexts/ThemeContext'
import './ReglageGeneralRetraiteEntreprise.css'
import ReglagesAlertesGenerales from './ReglagesAlertesGenerales'

const ECHEANCES = [1, 2, 3, 6, 9, 12, 18, 24]
const moisLibelle = n => n === 1 ? '1 mois avant' : `${n} mois avant`
const defaut = { enabled: true, lead_months: [12, 6, 3], notify_employee: false }

export default function ReglageGeneralRetraiteEntreprise({ enterpriseId, adminId, countryCode, ouvrirInitialement = false }) {
  const { theme } = useTheme()
  const dataTheme = theme === 'sombre' ? 'dark' : 'light'
  const [ouvert, setOuvert] = useState(false)
  const [regles, setRegles] = useState(defaut)
  const [charge, setCharge] = useState(false)
  const [enregistrement, setEnregistrement] = useState(false)
  const [erreur, setErreur] = useState('')
  const [termine, setTermine] = useState(false)

  useEffect(() => {
    if (ouvrirInitialement) { setTermine(false); setOuvert(true) }
  }, [ouvrirInitialement])

  useEffect(() => {
    if (!ouvert || !enterpriseId || countryCode !== 'BJ') return undefined
    let vivant = true
    setCharge(true)
    setErreur('')
    supabase.from('enterprise_retirement_settings').select('enabled,lead_months,notify_employee').eq('enterprise_id', enterpriseId).maybeSingle()
      .then(({ data, error }) => {
        if (!vivant) return
        if (error) throw error
        setRegles({ ...defaut, ...(data || {}), lead_months: Array.isArray(data?.lead_months) && data.lead_months.length ? data.lead_months : defaut.lead_months })
      })
      .catch(error => { if (vivant) setErreur(error?.message || 'Lecture des réglages impossible.') })
      .finally(() => { if (vivant) setCharge(false) })
    return () => { vivant = false }
  }, [ouvert, enterpriseId, countryCode])

  const enregistrer = async () => {
    setEnregistrement(true); setErreur(''); setTermine(false)
    try {
      if (!regles.lead_months.length) throw new Error('Choisissez au moins une échéance de rappel.')
      const { error } = await supabase.from('enterprise_retirement_settings').upsert({
        enterprise_id: enterpriseId,
        enabled: regles.enabled,
        lead_months: [...regles.lead_months].sort((a, b) => b - a),
        notify_employee: regles.notify_employee,
        updated_by: adminId || null,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'enterprise_id' })
      if (error) throw error
      setTermine(true)
      setOuvert(false)
    } catch (error) { setErreur(error?.message || 'Enregistrement impossible.') }
    finally { setEnregistrement(false) }
  }

  return <>
    <button type="button" className="me-retraite-reglage" data-theme={dataTheme} onClick={() => { setTermine(false); setOuvert(true) }} aria-label="Réglage général" data-tooltip="Réglage général">
      <Settings2 size={19} aria-hidden="true" />
    </button>
    {termine && <span className="rge-sr-only" role="status">Réglage général enregistré.</span>}
    {ouvert && <div className="rge-fond" data-theme={dataTheme} role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setOuvert(false) }}>
      <section className="rge-dialog" role="dialog" aria-modal="true" aria-labelledby="rge-titre">
        <header><div><span>ENCHECK · {countryCode || 'PAYS NON RENSEIGNÉ'}</span><h2 id="rge-titre">Réglage général{countryCode === 'BJ' ? ' · retraite & alertes' : ' · alertes'}</h2></div><button type="button" aria-label="Fermer" onClick={() => setOuvert(false)}><X size={18} /></button></header>
        <div className="rge-corps">
          {countryCode === 'BJ' && <>
            <p>Règles par défaut de l’entreprise pour les rappels préparatoires. Un réglage individuel peut les remplacer. Ce rappel ne vaut ni décision CNSS ni confirmation d’admissibilité.</p>
            {charge ? <p role="status">Chargement des réglages retraite…</p> : <>
              <label className="rge-check"><input type="checkbox" checked={regles.enabled} onChange={e => setRegles({ ...regles, enabled: e.target.checked })} />Activer le rappel préparatoire</label>
              <label className="rge-check"><input type="checkbox" checked={regles.notify_employee} onChange={e => setRegles({ ...regles, notify_employee: e.target.checked })} />Afficher aussi le rappel dans le portail salarié</label>
              <fieldset><legend>Échéances générales</legend>{ECHEANCES.map(n => <label key={n}><input type="checkbox" checked={regles.lead_months.includes(n)} onChange={() => setRegles({ ...regles, lead_months: regles.lead_months.includes(n) ? regles.lead_months.filter(x => x !== n) : [...regles.lead_months, n] })} />{moisLibelle(n)}</label>)}</fieldset>
            </>}
            {erreur && <p role="alert" className="rge-erreur">{erreur}</p>}
          </>}
          <ReglagesAlertesGenerales enterpriseId={enterpriseId} />
        </div>
        <footer><button type="button" onClick={() => setOuvert(false)}>Fermer</button>{countryCode === 'BJ' && <button type="button" disabled={charge || enregistrement} onClick={enregistrer}>{enregistrement ? 'Enregistrement…' : 'Enregistrer les réglages retraite'}</button>}</footer>
      </section>
    </div>}
  </>
}
