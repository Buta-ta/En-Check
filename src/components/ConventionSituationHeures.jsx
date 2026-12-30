import { useState } from 'react'
import { totalHeuresDeclarees } from '../lib/situationHeuresDeclarees'

const jours = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']

export default function ConventionSituationHeures() {
  const [valeurs, setValeurs] = useState(() => jours.map(() => ''))
  const [resultat, setResultat] = useState(null)
  const modifier = (index, value) => {
    setValeurs((precedentes) => precedentes.map((v, i) => i === index ? value : v))
    setResultat(null)
  }
  return <div className="cep-comparaison">
    <h4>Préparer une semaine de travail déclarée</h4>
    <p>Saisissez les heures de travail effectif pour chaque jour d’une même semaine, après déduction des pauses. Utilisez des heures décimales : 1,5 correspond à 1 h 30. Saisissez 0 pour un jour sans travail ; ne remplacez pas une donnée inconnue par 0.</p>
    <p>Sans nom de salarié : les données restent dans cet écran, ne sont pas enregistrées et ne sont pas transmises à la paie.</p>
    <div className="cep-simulation-fields">
      {jours.map((jour, index) => <label className="cep-field" key={jour}>{jour} · heures<input type="text" inputMode="decimal" maxLength={5} placeholder="Ex. 8 ou 0" value={valeurs[index]} onChange={(event) => modifier(index, event.target.value)} /></label>)}
    </div>
    <button type="button" onClick={() => setResultat(totalHeuresDeclarees(valeurs))}>Additionner les heures déclarées</button>
    {resultat && !resultat.ok && <p className="cep-error" role="alert">{resultat.erreur}</p>}
    {resultat?.ok && <div className="cep-simulation-result" role="status">
      <strong>Total déclaré : {resultat.total.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} heures</strong>
      <p>Somme arithmétique seulement : ce total ne détermine ni les heures supplémentaires, ni une majoration, ni un salaire dû. Contrat, horaires de nuit, dimanches, jours fériés, textes applicables et règles de décompte restent à examiner.</p>
    </div>}
  </div>
}
