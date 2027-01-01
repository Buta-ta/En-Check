import { useMemo, useState } from 'react'
import { CHAMPS_COMPLEMENTAIRES_CNSS, COLONNES_SALAIRES_CNSS, texteBrouillonAccidentCnss } from '../lib/brouillonAccidentCnss'
import { remplirFormulaireAccidentCnss } from '../lib/pdfAccidentCnss'

const IDENTITES = [
  ['employeur', 'nom', 'Employeur', 'Ex. Atelier du Bénin'],
  ['employeur', 'profession', 'Profession de l’employeur', 'Ex. Commerce'],
  ['employeur', 'adressePostale', 'Adresse employeur', 'Ex. BP 123, Cotonou'],
  ['employeur', 'telephone', 'Téléphone employeur', 'Ex. 01 23 45 67 89'],
  ['employeur', 'numeroCnss', 'N° CNSS employeur', 'Ex. 0012345'],
  ['victime', 'nom', 'Nom de la victime', 'Ex. ADJOVI'],
  ['victime', 'prenoms', 'Prénoms de la victime', 'Ex. Awa'],
  ['victime', 'numeroCnss', 'N° CNSS du salarié', 'Ex. 0012345'],
  ['victime', 'sexe', 'Sexe', 'Ex. F'],
  ['victime', 'paysOrigine', 'Pays d’origine', 'Ex. Bénin'],
  ['victime', 'qualification', 'Qualification professionnelle', 'Ex. A2'],
  ['victime', 'naissance', 'Date de naissance', 'AAAA-MM-JJ'],
  ['victime', 'embauche', 'Date d’embauche', 'AAAA-MM-JJ'],
  ['victime', 'profession', 'Profession', 'Ex. Comptable'],
  ['victime', 'adressePostale', 'Adresse du salarié', 'Ex. Cotonou'],
]

// Les dates du registre sont stockées en UTC ; la déclaration concerne le Bénin.
function dateLocaleBenin(valeur) {
  if (!valeur || !/(Z|[+-]\d{2}:\d{2})$/i.test(valeur)) return valeur || ''
  const date = new Date(valeur)
  if (Number.isNaN(date.getTime())) return ''
  const morceaux = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Porto-Novo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date)
  const p = Object.fromEntries(morceaux.map(({ type, value }) => [type, value]))
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}

export default function BrouillonAccidentCnss({ identites, accident, onModifierFait }) {
  const [complements, setComplements] = useState({})
  const [corrections, setCorrections] = useState({})
  const [faits, setFaits] = useState({})
  const accidentRelu = useMemo(() => ({ ...accident, survenu_le: dateLocaleBenin(accident?.survenu_le), ...faits }), [accident, faits])
  const [erreur, setErreur] = useState('')
  const [generation, setGeneration] = useState(false)
  const identitesRelues = useMemo(() => {
    const resultat = { employeur: { ...identites.employeur }, victime: { ...identites.victime } }
    for (const [groupe, champ] of IDENTITES) {
      const cle = `${groupe}.${champ}`
      if (Object.hasOwn(corrections, cle)) resultat[groupe][champ] = { statut: 'saisi', valeur: corrections[cle], source: 'saisie pour cette déclaration' }
    }
    return resultat
  }, [identites, corrections])
  const texte = useMemo(() => texteBrouillonAccidentCnss({ identites: identitesRelues, accident: accidentRelu, complements }), [identitesRelues, accidentRelu, complements])
  const modifier = (cle, valeur) => setComplements(prev => ({ ...prev, [cle]: valeur }))
  const modifierFait = (cle, valeur) => {
    if (onModifierFait) onModifierFait(cle, valeur)
    else setFaits(prev => ({ ...prev, [cle]: valeur }))
  }

  const telechargerPdf = async () => {
    setErreur('')
    if (!accidentRelu?.survenu_le || !identitesRelues.employeur.nom?.valeur?.trim() || !identitesRelues.victime.nom?.valeur?.trim() || !identitesRelues.victime.prenoms?.valeur?.trim()) {
      setErreur('Renseignez l’employeur, la victime et la date de l’accident avant de créer le PDF.')
      return
    }
    const champDate = document.getElementById('acc-cnss-date-accident')
    if (champDate && !champDate.validity.valid) { setErreur('Vérifiez la date et l’heure de l’accident.'); return }
    setGeneration(true)
    try {
      const [reponse, reponsePolice] = await Promise.all([
        fetch(`${import.meta.env.BASE_URL}documents-cnss/declaration-accident-travail-bj.pdf`),
        fetch(`${import.meta.env.BASE_URL}documents-cnss/DejaVuSans.ttf`),
      ])
      if (!reponse.ok || !reponsePolice.ok) throw new Error('Modèle ou police CNSS indisponible. Réessayez.')
      const bytes = await remplirFormulaireAccidentCnss({ modele: await reponse.arrayBuffer(), policeBytes: await reponsePolice.arrayBuffer(), identites: identitesRelues, accident: accidentRelu, complements })
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
      const lien = document.createElement('a')
      lien.href = url
      lien.download = 'declaration-accident-cnss.pdf'
      document.body.append(lien)
      lien.click()
      lien.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      setErreur(e?.message || 'Impossible de préparer le PDF.')
    } finally { setGeneration(false) }
  }

  return <section className="acc-cnss-brouillon" aria-labelledby="acc-cnss-formulaire-titre">
    <div className="acc-cnss-titre"><span>01</span><div><small>DÉCLARATION CNSS · BÉNIN</small><h4 id="acc-cnss-formulaire-titre">Votre dossier</h4></div></div>
    <p>Vérifiez les champs préremplis. Modifiez-les si besoin.</p>
    <p className="acc-cnss-alerte">{onModifierFait ? 'Les faits communs sont partagés avec la saisie du registre. Les fiches ne sont pas modifiées ; téléchargez le PDF avant de fermer.' : 'Ces modifications concernent le PDF seulement : téléchargez-le avant de fermer. Le registre et les fiches ne sont pas modifiés.'}</p>
    <h4>Employeur & victime</h4>
    <div className="acc-cnss-complements">
      {IDENTITES.map(([groupe, champ, libelle, exemple]) => {
        const cle = `${groupe}.${champ}`
        const propose = identites[groupe][champ] || { statut: 'indisponible' }
        const valeur = Object.hasOwn(corrections, cle) ? corrections[cle] : (propose.statut === 'a_confirmer' ? propose.valeur : '')
        const aide = propose.statut === 'a_confirmer' ? 'Fiche En-Check · à vérifier'
          : propose.statut === 'conflit' ? 'Numéros différents · à vérifier'
            : propose.statut === 'indisponible' ? 'Lecture indisponible' : 'À compléter'
        return <label key={cle}><span>{libelle}</span>
          <input type="text" maxLength={500} placeholder={exemple} value={valeur} onChange={event => setCorrections(prev => ({ ...prev, [cle]: event.target.value }))} />
          <small>{Object.hasOwn(corrections, cle) ? 'Modifié pour ce dossier' : aide}</small>
        </label>
      })}
    </div>
    <h4>Accident & compléments</h4>
    <div className="acc-cnss-complements">
      {[
        ['survenu_le', 'Date et heure de l’accident', 'datetime-local'],
        ['circonstances', 'Circonstances', 'Ex. Chute dans l’atelier'],
        ['temoins', 'Témoins', 'Ex. Nom et adresse'],
        ['debut_arret', 'Date de l’arrêt', 'date'],
      ].map(([cle, libelle, exemple]) => <label key={cle}><span>{libelle}</span>
        {exemple === 'date' || exemple === 'datetime-local'
          ? <input id={cle === 'survenu_le' ? 'acc-cnss-date-accident' : undefined} type={exemple} value={accidentRelu[cle] || ''} onChange={event => modifierFait(cle, event.target.value)} />
          : <textarea rows="1" placeholder={exemple} value={accidentRelu[cle] || ''} onChange={event => modifierFait(cle, event.target.value)} />}

      </label>)}
      <label><span>Suite probable</span><select value={complements.suiteProbable || ''} onChange={event => modifier('suiteProbable', event.target.value)}>
        <option value="">À préciser</option><option value="sans_arret">Sans arrêt de travail</option><option value="arret_plus_24h">Arrêt supérieur à 24 h</option><option value="deces">Décès immédiat</option>
      </select></label>
      {CHAMPS_COMPLEMENTAIRES_CNSS.map(champ => <label key={champ.cle}>
        <span>{champ.libelle}</span>
        <textarea rows="1" maxLength={2000} placeholder={`Ex. ${champ.exemple}`} value={complements[champ.cle] || ''} onChange={event => modifier(champ.cle, event.target.value)} />
      </label>)}
    </div>
    <details className="acc-cnss-salaires"><summary>Salaire de référence</summary>
      <p>Utilisez les montants réellement versés.</p>
      {[1, 2, 3, 4].map(ligne => <fieldset key={ligne}><legend>Paie {ligne}</legend><div className="acc-cnss-complements">
        {COLONNES_SALAIRES_CNSS.map(([cle, libelle, exemple]) => <label key={cle}><span>{libelle}</span>
          <input type="text" placeholder={`Ex. ${exemple}`} value={complements[`salaire${ligne}_${cle}`] || ''} onChange={event => modifier(`salaire${ligne}_${cle}`, event.target.value)} />
        </label>)}
      </div></fieldset>)}
    </details>
    <details><summary>Relire les données</summary><pre className="acc-cnss-apercu">{texte}</pre></details>
    {erreur && <p className="acc-cnss-erreur" role="alert">{erreur}</p>}
    <button type="button" className="acc-btn acc-btn-primaire acc-cnss-telecharger" onClick={telechargerPdf} disabled={generation}>{generation ? 'Préparation…' : 'Télécharger le PDF CNSS'}</button>
    <p>À relire et signer. Si soins : joindre le certificat médical initial. Aucun envoi automatique.</p>
  </section>
}
