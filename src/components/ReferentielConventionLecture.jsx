import { useEffect, useRef, useState } from 'react'
import { lireReperesConventionPersistants, listerVersionsConventionPersistantes } from '../services/referentielConventions'

// Interface interne, indépendante du dossier fictif ; aucune modification.
export default function ReferentielConventionLecture() {
  const [versions, setVersions] = useState([])
  const [versionId, setVersionId] = useState('')
  const [contexte, setContexte] = useState('classification')
  const [debut, setDebut] = useState('')
  const [fin, setFin] = useState('')
  const [resultat, setResultat] = useState(null)
  const [erreur, setErreur] = useState('')
  const [charge, setCharge] = useState(false)
  const request = useRef(0)
  useEffect(() => () => { request.current += 1 }, [])
  const charger = async () => {
    const id = ++request.current
    setErreur(''); setResultat(null); setCharge(false); setVersions([]); setVersionId('')
    try { const data = await listerVersionsConventionPersistantes(); if (request.current === id) { setVersions(data); setCharge(true) } }
    catch (err) { if (request.current === id) setErreur(err.message) }
  }
  const examiner = async (event) => {
    event.preventDefault()
    const id = ++request.current
    setErreur(''); setResultat(null)
    try { const data = await lireReperesConventionPersistants({ versionId, contexte, debut, fin }); if (request.current === id) setResultat(data) }
    catch (err) { if (request.current === id) setErreur(err.message) }
  }
  const modifier = (setter, value) => { request.current += 1; setter(value); setResultat(null); setErreur('') }
  return <section className="conventions-carte conventions-lavande" aria-label="Référentiel interne en lecture seule">
    <h2>Référentiel interne · lecture seule</h2>
    <p>Distinct de l’exemple fictif. Les repères ne constituent ni validation juridique ni applicabilité ; aucune paie n’est modifiée.</p>
    <button type="button" className="conventions-bouton secondaire" onClick={charger}>Charger les versions enregistrées</button>
    {erreur && <p role="alert">{erreur}</p>}
    {charge && versions.length === 0 && <p>Aucune version visible. Cela ne démontre pas l’absence de textes ni de droits applicables.</p>}
    {versions.length > 0 && <form onSubmit={examiner}>
      <label>Version <select required value={versionId} onChange={(event) => modifier(setVersionId, event.target.value)}><option value="">Choisir</option>{versions.map((v) => <option key={v.id} value={v.id}>{v.pays} · {v.titre} · {v.libelle}</option>)}</select></label>{' '}
      <label>Contexte <select value={contexte} onChange={(event) => modifier(setContexte, event.target.value)}>{[['classification','Classification'],['heures_supplementaires','Heures supplémentaires'],['minima','Minima'],['primes','Primes'],['conges','Congés'],['autre','Autre']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <div className="conventions-dates"><label>Du <input required type="date" value={debut} onChange={(event) => modifier(setDebut, event.target.value)} /></label><label>Au <input required type="date" value={fin} onChange={(event) => modifier(setFin, event.target.value)} /></label></div>
      <button className="conventions-bouton" type="submit">Examiner les repères</button>
    </form>}
    {resultat && <div aria-live="polite"><h3>Résultat documentaire</h3><p>{resultat.periode.motif}</p><p>Source : {resultat.source.reference} · preuve : {resultat.source.preuve} · lecture : {resultat.source.luLe || 'date non renseignée'}</p><p>{resultat.source.manque}</p><p>{resultat.version.limites}</p>{resultat.reperes.length ? <ul>{resultat.reperes.map((r) => <li key={r.id}>Articles {r.articles} — {r.description} {r.limites}</li>)}</ul> : <p>Aucun repère visible pour ce contexte ; cela ne prouve pas l’absence de règle.</p>}<p>{resultat.avertissement}</p></div>}
  </section>
}
