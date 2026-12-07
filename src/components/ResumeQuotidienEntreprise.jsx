import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'

// L'état est rechargé à chaque changement de périmètre ; aucune valeur inventée
// si le serveur refuse la lecture ou si la migration n'est pas encore posée.
export default function ResumeQuotidienEntreprise({ entrepriseId, enCours, setEnCours }) {
  const [etat, setEtat] = useState(null)
  const [erreur, setErreur] = useState('')
  const sequence = useRef(0)
  useEffect(() => {
    const ticket = ++sequence.current
    setEtat(null)
    setErreur('')
    if (!entrepriseId) return undefined
    ;(async () => {
      try {
        const { data, error } = await supabase.from('encheck_resume_quotidien_config')
          .select('resume_quotidien_actif').eq('enterprise_id', entrepriseId).maybeSingle()
        if (error) throw error
        if (ticket === sequence.current) setEtat(data?.resume_quotidien_actif === true)
      } catch {
        if (ticket === sequence.current) setErreur('Ce réglage est indisponible ou votre compte ne peut pas le consulter.')
      }
    })()
    return () => { sequence.current += 1 }
  }, [entrepriseId])

  const changer = async () => {
    if (etat === null || enCours || !entrepriseId) return
    const ticket = sequence.current
    setEnCours(true)
    setErreur('')
    try {
      // L'identifiant d'entreprise n'est pas modifiable. Un upsert PostgREST
      // tente aussi de mettre à jour cette colonne et échoue donc en permissions.
      const miseAJour = await supabase.from('encheck_resume_quotidien_config')
        .update({ resume_quotidien_actif: !etat }).eq('enterprise_id', entrepriseId)
        .select('resume_quotidien_actif').maybeSingle()
      if (miseAJour.error) throw miseAJour.error
      // La première activation crée la ligne ; un conflit concurrent est traité
      // comme une réponse incertaine et exige un rechargement, jamais un succès fictif.
      const resultat = miseAJour.data ? miseAJour : await supabase.from('encheck_resume_quotidien_config')
        .insert({ enterprise_id: entrepriseId, resume_quotidien_actif: !etat })
        .select('resume_quotidien_actif').single()
      const { data, error } = resultat
      if (error || typeof data?.resume_quotidien_actif !== 'boolean' || data.resume_quotidien_actif !== !etat) throw error || new Error('Réponse incertaine')
      if (ticket === sequence.current) setEtat(data.resume_quotidien_actif)
    } catch {
      if (ticket === sequence.current) {
        setEtat(null)
        setErreur('Enregistrement non confirmé. Actualisez la page avant de réessayer.')
      }
    } finally {
      setEnCours(false)
    }
  }
  return (
    <section className="me-carte" aria-label="Résumé quotidien par courriel">
      <h2 className="me-carte-titre">Résumé quotidien par courriel</h2>
      <p className="me-note">Chaque jour à 18 h dans le fuseau de l’entreprise, même sans activité. Les employés doivent avoir une adresse vérifiée. Les autres courriels ne sont pas modifiés.</p>
      <p className="me-note" role="status">Le traitement est en cours de validation. Les résumés peuvent être retardés ou non envoyés si le quota de courriels est atteint.</p>
      {erreur ? <p className="me-erreur" role="alert">{erreur}</p> : (
        <p className="me-note" role="status">{etat === null ? 'Lecture du réglage…' : etat ? 'Activé' : 'Désactivé'}</p>
      )}
      <button className="me-bouton me-bouton--discret" type="button" onClick={changer} disabled={etat === null || enCours}>
        {enCours ? 'Enregistrement…' : etat ? 'Désactiver le résumé' : 'Activer le résumé'}
      </button>
    </section>
  )
}
