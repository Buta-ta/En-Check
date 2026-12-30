import { useState } from 'react'
import { simulerDossierConvention, simulerRepereConvention } from '../lib/conventionsSimulation'

const contextes = [
  ['heures_supplementaires', 'Heures supplémentaires'], ['classification', 'Classification'],
  ['minima', 'Minima'], ['primes', 'Primes'], ['conges', 'Congés'], ['autre', 'Autre contexte'],
]

export default function ConventionSimulation() {
  const [scenario, setScenario] = useState('')
  const [contexte, setContexte] = useState('')
  const [debut, setDebut] = useState('')
  const [fin, setFin] = useState('')
  const [resultat, setResultat] = useState(null)
  const actualiser = (setter) => (event) => { setter(event.target.value); setResultat(null) }
  const examiner = () => {
    const dossier = simulerDossierConvention({ scenario, debut, fin })
    if (!dossier.ok) { setResultat({ erreur: dossier.erreur }); return }
    if (!contexte) { setResultat({ erreur: 'Choisissez un contexte à examiner.' }); return }
    const versionId = scenario === 'absu_historique' ? 'bj-absu-2014' : 'bj-cct-2005'
    const repere = simulerRepereConvention({ versionId, contexte, debut, fin })
    setResultat(repere.ok ? { dossier, repere } : { erreur: repere.erreur })
  }
  return <details className="cep-simulation">
    <summary>Simulation documentaire fictive · sans effet paie</summary>
    <p>Exemples fictifs uniquement : aucune donnée de votre entreprise ou de vos salariés n’est utilisée, modifiée ou enregistrée. Aucun montant ni bulletin n’est calculé.</p>
    <div className="cep-simulation-fields">
      <label className="cep-field">Scénario fictif<select value={scenario} onChange={actualiser(setScenario)}><option value="">Choisir un scénario</option><option value="en_nous_sans_convention_propre">EN NOUS fictive · sans convention propre déclarée</option><option value="absu_historique">ABSU-CEP · exemple historique distinct</option></select></label>
      <label className="cep-field">Contexte<select value={contexte} onChange={actualiser(setContexte)}><option value="">Choisir un contexte</option>{contextes.map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
      <label className="cep-field">Début de période<input type="date" value={debut} onChange={actualiser(setDebut)} /></label>
      <label className="cep-field">Fin de période<input type="date" value={fin} onChange={actualiser(setFin)} /></label>
    </div>
    <button type="button" onClick={examiner}>Examiner le scénario</button>
    {resultat?.erreur && <p className="cep-error" role="alert">{resultat.erreur}</p>}
    {resultat?.repere && <div className="cep-simulation-result" role="status">
      <h4>Résultat documentaire · à vérifier</h4>
      <p>{resultat.dossier.contexte}</p>
      <p><strong>Période :</strong> {resultat.repere.periode.motif}</p>
      {resultat.repere.reperes.length ? resultat.repere.reperes.map((repere, index) => <p key={index}><strong>Articles {repere.articles} · à vérifier :</strong> {repere.note}</p>) : <p>Aucun repère disponible dans cet inventaire pour ce contexte. Cela ne signifie pas qu’aucune disposition n’existe.</p>}
      {resultat.repere.source && <p><a href={resultat.repere.source.url} target="_blank" rel="noreferrer">{resultat.repere.source.titre} ↗</a> · {resultat.repere.source.limites}</p>}
      {resultat.repere.source?.referenceComplementaire && <p><a href={resultat.repere.source.referenceComplementaire.url} target="_blank" rel="noreferrer">{resultat.repere.source.referenceComplementaire.titre} ↗</a> · {resultat.repere.source.referenceComplementaire.limites}</p>}
      {resultat.dossier.limites.map((limite) => <p key={limite}>{limite}</p>)}
      <p>{resultat.repere.avertissement}</p>
    </div>}
  </details>
}
