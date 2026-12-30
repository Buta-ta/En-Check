import { useState } from 'react'
import { examinerSituationHeures, pistesSituation, pointsSituation } from '../lib/situationHeuresDeclarees'

const jours = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
const afficherDate = (date) => date.split('-').reverse().join('/')
const libelleReponse = { oui: 'Oui, déclaré', non: 'Non, déclaré', non_renseigne: 'Non renseigné' }

export default function ConventionSituationHeures() {
  const [debut, setDebut] = useState('')
  const [valeurs, setValeurs] = useState(() => jours.map(() => ''))
  const [reponses, setReponses] = useState({})
  const [resultat, setResultat] = useState(null)
  const modifier = (index, value) => {
    setValeurs((precedentes) => precedentes.map((v, i) => i === index ? value : v))
    setResultat(null)
  }
  return <div className="cep-comparaison">
    <h4>Préparer une semaine de travail déclarée</h4>
    <p>Saisissez les heures de travail effectif pour chaque jour d’une même semaine, après déduction des pauses. Utilisez des heures décimales : 1,5 correspond à 1 h 30. Saisissez 0 pour un jour sans travail ; ne remplacez pas une donnée inconnue par 0.</p>
    <p>Sans nom de salarié : les données restent dans cet écran, ne sont pas enregistrées et ne sont pas transmises à la paie. Le choix lundi–dimanche est un cadre de saisie, pas une qualification juridique.</p>
    <label className="cep-field">Lundi de la semaine<input type="date" value={debut} onChange={(event) => { setDebut(event.target.value); setResultat(null) }} /></label>
    <div className="cep-simulation-fields">
      {jours.map((jour, index) => <label className="cep-field" key={jour}>{jour} · heures<input type="text" inputMode="decimal" maxLength={5} placeholder="Ex. 8 ou 0" value={valeurs[index]} onChange={(event) => modifier(index, event.target.value)} /></label>)}
    </div>
    <h5>Préciser la situation · facultatif</h5>
    <p>Ces réponses sont déclaratives. Laissez « Non renseigné » si vous ne savez pas ; elles ne déclenchent aucun calcul de majoration.</p>
    <div className="cep-simulation-fields">
      {pointsSituation.map(({ cle, question }) => <label className="cep-field" key={cle}>{question}<select value={reponses[cle] || ''} onChange={(event) => { setReponses((r) => ({ ...r, [cle]: event.target.value })); setResultat(null) }}><option value="">Non renseigné</option><option value="oui">Oui</option><option value="non">Non</option></select></label>)}
    </div>
    <button type="button" onClick={() => setResultat(examinerSituationHeures({ debut, valeurs, reponses }))}>Préparer le récapitulatif</button>
    {resultat && !resultat.ok && <p className="cep-error" role="alert">{resultat.erreur}</p>}
    {resultat?.ok && <div className="cep-simulation-result" role="status">
      <strong>Total déclaré du {afficherDate(resultat.debut)} au {afficherDate(resultat.fin)} : {resultat.total.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} heures</strong>
      <ul>{resultat.points.map((point) => <li key={point.cle}>{point.question} <strong>{libelleReponse[point.reponse]}</strong></li>)}</ul>
      <h5>Pour poursuivre l’examen</h5>
      <p>Consultez le contrat et les textes dont l’applicabilité et la version ont été vérifiées. Relevez les horaires et pauses précis ainsi que la période de décompte applicable ; ces éléments ne sont pas déduits du total.</p>
      {pistesSituation(resultat.points).length > 0 && <ul>{pistesSituation(resultat.points).map((piste) => <li key={piste.cle}><strong>{piste.statut}.</strong> {piste.texte}</li>)}</ul>}
      <p>Ces pistes aident à préparer une revue humaine ; elles ne déterminent pas les règles applicables.</p>
      <p>Somme arithmétique seulement : ce total ne détermine ni les heures supplémentaires, ni une majoration, ni un salaire dû. Les horaires précis, le contrat, les textes applicables et les règles de décompte restent à examiner. Les réponses manquantes ne signifient pas « non ».</p>
    </div>}
  </div>
}
