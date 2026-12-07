import { useCallback, useEffect, useState } from 'react'
import { supabaseEmployee } from '../lib/supabase'

async function appeler(body) {
  const { data, error } = await supabaseEmployee.functions.invoke('adresse-resume', { body })
  if (error) {
    const details = await error.context?.json?.().catch(() => null)
    throw new Error(details?.error || 'Service de vérification indisponible. Vérifiez votre session employé.')
  }
  if (data?.error) throw new Error(data.error)
  return data
}

export default function AdresseResumeEmploye() {
  const [adresse, setAdresse] = useState(null)
  const [saisie, setSaisie] = useState('')
  const [message, setMessage] = useState('')
  const [erreur, setErreur] = useState('')
  const [occupe, setOccupe] = useState(true)
  const charger = useCallback(async () => {
    const r = await appeler({ action: 'statut' })
    setAdresse(r.adresse)
    setSaisie(r.adresse?.email || '')
  }, [])
  useEffect(() => {
    let actif = true
    const lancer = async () => {
      try {
        // Le fragment n'est jamais envoyé dans les requêtes de navigation.
        const code = new URLSearchParams(window.location.hash.slice(1)).get('confirmer-adresse')
        if (code) {
          window.history.replaceState(null, '', window.location.pathname + window.location.search)
          await appeler({ action: 'confirmer', token: code })
          if (actif) setMessage('Adresse confirmée pour le résumé quotidien.')
        }
        await charger()
      } catch (e) { if (actif) setErreur(e.message) }
      finally { if (actif) setOccupe(false) }
    }
    lancer()
    return () => { actif = false }
  }, [charger])
  const agir = async (action) => {
    setOccupe(true); setErreur(''); setMessage('')
    try {
      await appeler({ action, ...(action === 'demander' ? { email: saisie } : {}) })
      await charger()
      setMessage(action === 'demander' ? 'Courriel envoyé. Ouvrez le lien dans ce navigateur connecté à votre compte employé. Il expire dans 30 minutes.' : 'Adresse personnelle retirée.')
    } catch (e) { setErreur(e.message) }
    finally { setOccupe(false) }
  }
  return <section className="einfo-feuille einfo-adresse" aria-labelledby="adresse-resume-titre">
    <h2 id="adresse-resume-titre">Adresse du résumé quotidien</h2>
    <p>Cette adresse ne change pas votre identifiant de connexion. Le résumé dépend de l’activation par votre entreprise et de la disponibilité du service.</p>
    <p>État : {adresse ? (adresse.confirmed_at ? 'adresse confirmée' : 'confirmation en attente') : 'aucune adresse personnelle confirmée'}</p>
    <form onSubmit={(e) => { e.preventDefault(); agir('demander') }}>
      <label htmlFor="adresse-resume">Adresse personnelle</label>
      <input id="adresse-resume" type="email" autoComplete="email" required maxLength={254} value={saisie} onChange={(e) => setSaisie(e.target.value)} disabled={occupe} />
      <div className="einfo-adresse-actions"><button className="einfo-action" type="submit" disabled={occupe}>Envoyer le lien de confirmation</button>
      {adresse && <button className="einfo-action" type="button" disabled={occupe} onClick={() => agir('supprimer')}>Retirer cette adresse</button>}</div>
    </form>
    {message && <p role="status">{message}</p>}
    {erreur && <p role="alert">{erreur}</p>}
  </section>
}
