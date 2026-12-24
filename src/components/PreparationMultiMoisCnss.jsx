import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { lirePagesCnss } from '../lib/lecturePagesCnss'
import { moisEntreCnss, preparerMoisCnss } from '../lib/preparationMultiMoisCnss'
import BrouillonListesCnss from './BrouillonListesCnss'
import { champsValidationsCnss, champsRegroupementsCnss } from '../lib/relectureGenerationCnss'

const cleMois = p => `${p.annee}-${String(p.mois).padStart(2, '0')}`

export default function PreparationMultiMoisCnss({ donnees, selectionIds, ouvrirMois }) {
  const [debut, setDebut] = useState(cleMois(donnees.periode))
  const [fin, setFin] = useState(cleMois(donnees.periode))
  const [resultat, setResultat] = useState(null)
  const [chargement, setChargement] = useState(false)
  const operation = useRef(0)
  useEffect(() => () => { operation.current += 1 }, [])
  const signature = JSON.stringify([donnees.entrepriseId, donnees.employeur.cnss_employer_number, debut, fin, selectionIds])
  const visible = resultat?.signature === signature ? resultat : null

  async function preparer() {
    let mois
    try { mois = moisEntreCnss(debut, fin) } catch (e) { setResultat({ signature, erreur: e.message, lignes: [] }); return }
    if (selectionIds && !selectionIds.length) { setResultat({ signature, erreur: 'Sélectionnez au moins un salarié.', lignes: [] }); return }
    const tour = ++operation.current
    setChargement(true); setResultat({ signature, lignes: [] })
    for (const periode of mois) {
      if (tour !== operation.current) return
      let ligne
      try {
        const [lecture, validations, regroupements] = await Promise.all([
          supabase.rpc('encheck_cnss_lire_periode', { p_entreprise: donnees.entrepriseId, p_debut: periode.debut, p_fin: periode.fin }),
          lirePagesCnss(() => supabase.from('cnss_validations_tracees').select(champsValidationsCnss).eq('enterprise_id', donnees.entrepriseId).gte('periode_debut', periode.debut).lte('periode_fin', periode.fin)),
          lirePagesCnss(() => supabase.from('cnss_regroupements_tracees').select(champsRegroupementsCnss).eq('enterprise_id', donnees.entrepriseId).eq('periode_debut', periode.debut).eq('periode_fin', periode.fin)),
        ])
        if (lecture.error) throw lecture.error
        ligne = preparerMoisCnss({ entrepriseId: donnees.entrepriseId, periode, employeur: donnees.employeur, donnees: lecture.data, validations, regroupements, selectionIds })
      } catch { ligne = { periode, erreur: 'Lecture ou vérifications indisponibles pour ce mois. Réessayez ou ouvrez le mois séparément.' } }
      if (tour !== operation.current) return
      setResultat(r => r?.signature === signature ? { ...r, lignes: [...r.lignes, ligne] } : r)
    }
    if (tour === operation.current) setChargement(false)
  }
  function modifier(fn, valeur) { operation.current += 1; setChargement(false); setResultat(null); fn(valeur) }

  return <details className="decl-carte">
    <summary>Préparer plusieurs mois</summary>
    <p>Une lecture et un fichier séparés par mois, pour la sélection ci-dessus. Les mois comportant des informations incertaines restent à vérifier.</p>
    <label>Premier mois <input type="month" min="2000-01" max="2100-12" value={debut} onChange={e => modifier(setDebut, e.target.value)} /></label>{' '}
    <label>Dernier mois <input type="month" min="2000-01" max="2100-12" value={fin} onChange={e => modifier(setFin, e.target.value)} /></label>{' '}
    <button type="button" className="decl-btn" disabled={chargement || (selectionIds && !selectionIds.length)} onClick={preparer}>{chargement ? 'Lecture en cours…' : 'Lire et préparer les mois'}</button>
    {visible?.erreur && <p role="alert">{visible.erreur}</p>}
    {visible?.lignes.map(l => <section key={cleMois(l.periode)} className="decl-carte" aria-label={`Mois ${cleMois(l.periode)}`}>
      <h3>{new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${l.periode.debut}T00:00:00Z`))}</h3>
      {l.erreur ? <p role="alert">{l.erreur}</p> : <>
        {l.exclus.length > 0 && <p>Autres fiches potentiellement concernées visibles : {l.exclus.map(s => [s.first_name, s.last_name].filter(Boolean).join(' ') || s.id).join(', ')}.</p>}
        {l.controle.anomalies.length > 0 && <ul>{l.controle.anomalies.map((a, i) => <li key={i}>{a}</li>)}</ul>}
        <BrouillonListesCnss entrepriseId={donnees.entrepriseId} annee={l.periode.annee} mois={l.periode.mois} numeroEmployeur={donnees.employeur.cnss_employer_number} salaries={l.salaries} bulletins={l.bulletins} validations={l.validations} diagnostic={l.diagnostic} controle={l.controle} partiel={l.partiel} automatique donneesInitiales={l.donneesInitiales} regroupements={l.regroupements} />
      </>}
      {ouvrirMois && <button type="button" className="decl-btn" onClick={() => ouvrirMois(l.periode.annee, l.periode.mois, selectionIds)}>Ouvrir ce mois pour corriger</button>}
    </section>)}
    <p className="decl-note">Les lectures dépendent des droits et peuvent évoluer entre requêtes. Aucun dépôt CNSS n’est effectué.</p>
  </details>
}
