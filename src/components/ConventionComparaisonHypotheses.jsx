import { useState } from 'react'
import { afficherMontantHypothese, comparerHypothesesConvention } from '../lib/comparaisonHypothesesConvention'

export default function ConventionComparaisonHypotheses() {
  const [actuel, setActuel] = useState('')
  const [hypothese, setHypothese] = useState('')
  const [resultat, setResultat] = useState(null)
  const changer = (setter) => (event) => { setter(event.target.value); setResultat(null) }
  return <div className="cep-comparaison">
    <h4>Comparer deux montants saisis manuellement</h4>
    <p>Pour une même rubrique, une même période et une même unité monétaire : indiquez un montant de référence et une hypothèse. N’indiquez pas le nom d’un salarié. Les saisies restent dans cet écran et ne sont pas enregistrées.</p>
    <div className="cep-simulation-fields">
      <label className="cep-field">Montant de référence<input inputMode="decimal" type="text" maxLength={12} placeholder="Ex. 100000" value={actuel} onChange={changer(setActuel)} /></label>
      <label className="cep-field">Montant hypothétique<input inputMode="decimal" type="text" maxLength={12} placeholder="Ex. 110000" value={hypothese} onChange={changer(setHypothese)} /></label>
    </div>
    <button type="button" onClick={() => setResultat(comparerHypothesesConvention({ actuel, hypothese }))}>Comparer les montants</button>
    {resultat && !resultat.ok && <p className="cep-error" role="alert">{resultat.erreur}</p>}
    {resultat?.ok && <div className="cep-simulation-result" role="status">
      <strong>Écart arithmétique : {resultat.ecart > 0 ? '+' : ''}{afficherMontantHypothese(resultat.ecart)}</strong>
      <p>{afficherMontantHypothese(resultat.apres)} moins {afficherMontantHypothese(resultat.avant)}, dans l’unité saisie et pour la période choisie.</p>
      <p>Ce n’est ni un droit, ni un salaire dû, ni une estimation de bulletin ou de coût employeur. La source, l’assiette, la période, le champ et le caractère applicable des hypothèses restent à vérifier. Aucun montant n’est transmis à la paie.</p>
    </div>}
  </div>
}
