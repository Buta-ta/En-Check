import { useState } from 'react'
import { examinerProfilConvention } from '../lib/conventionsSimulation'
import ConventionComparaisonHypotheses from './ConventionComparaisonHypotheses'
import ConventionSituationHeures from './ConventionSituationHeures'

const contextes = [['heures_supplementaires', 'Heures supplémentaires'], ['classification', 'Classification'], ['minima', 'Minima'], ['primes', 'Primes'], ['conges', 'Congés'], ['autre', 'Autre contexte']]

export default function ConventionExamenProfil({ profile, countryCode }) {
  const [contexte, setContexte] = useState('')
  const [debut, setDebut] = useState('')
  const [fin, setFin] = useState('')
  const [resultat, setResultat] = useState(null)
  const actualiser = (setter) => (event) => { setter(event.target.value); setResultat(null) }
  const examiner = () => setResultat(examinerProfilConvention({ profile, countryCode, contexte, debut, fin }))
  return <details className="cep-simulation">
    <summary>Examiner mon profil enregistré · sans effet paie</summary>
    <p>Examen documentaire du profil déclaré, sans données de salariés, sans enregistrement du résultat ni calcul de bulletin. Une comparaison de montants saisis manuellement est proposée séparément. Il ne détermine ni l’applicabilité ni la conformité.</p>
    <div className="cep-simulation-fields">
      <label className="cep-field">Contexte<select value={contexte} onChange={actualiser(setContexte)}><option value="">Choisir un contexte</option>{contextes.map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
      <label className="cep-field">Début de période<input type="date" value={debut} onChange={actualiser(setDebut)} /></label>
      <label className="cep-field">Fin de période<input type="date" value={fin} onChange={actualiser(setFin)} /></label>
    </div>
    <button type="button" onClick={examiner}>Examiner mon profil</button>
    {resultat && !resultat.ok && <p className="cep-error" role="alert">{resultat.erreur}</p>}
    {resultat?.ok && <div className="cep-simulation-result" role="status">
      <h4>Examen documentaire · à vérifier</h4>
      <p>Profil déclaré : <strong>{resultat.nom}</strong> · période : {debut} au {fin}.</p>
      {resultat.modele && <p>Le texte ci-dessous est un modèle documentaire emprunté, non une convention attribuée à votre entreprise. Les dispositions personnalisées doivent être examinées séparément.</p>}
      <p>{resultat.limite}</p>
      {resultat.repere && <><p>Référence : {resultat.repere.version} · {resultat.repere.periode.motif}</p>
        {resultat.repere.reperes.length ? resultat.repere.reperes.map((item, index) => <p key={index}><strong>Articles {item.articles} · à vérifier :</strong> {item.note}</p>) : <p>Aucun repère disponible pour ce contexte dans cet inventaire incomplet ; cela ne signifie pas qu’aucune disposition n’existe.</p>}
        {resultat.repere.source && <p><a href={resultat.repere.source.url} target="_blank" rel="noreferrer">{resultat.repere.source.titre} ↗</a> · {resultat.repere.source.limites}</p>}
      {resultat.repere.source?.referenceComplementaire && <p><a href={resultat.repere.source.referenceComplementaire.url} target="_blank" rel="noreferrer">{resultat.repere.source.referenceComplementaire.titre} ↗</a> · {resultat.repere.source.referenceComplementaire.limites}</p>}
      </>}
      <p>Fiche pays non raccordée : les règles pays et leur articulation avec les dispositions déclarées restent à vérifier. Cet examen documentaire ne produit aucune décision juridique.</p>
      {contexte === 'heures_supplementaires' && <ConventionSituationHeures />}
      <ConventionComparaisonHypotheses />
    </div>}
  </details>
}
