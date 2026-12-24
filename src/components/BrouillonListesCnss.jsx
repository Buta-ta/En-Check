import { useEffect, useRef, useState } from 'react'
import * as XLSX from 'xlsx'
import { proposerPhotographieCnss } from '../lib/controlePreparationCnss'
import { classeurDepuisPhotographieCnss } from '../lib/preparationCnssBenin'
import { relireAvantGenerationCnss } from '../lib/relectureGenerationCnss'
import { anomaliesListeNominativeCnss, classeurListeNominativeCnss } from '../lib/listeNominativeCnss'

// Préparation locale pour vérification par l'employeur, sans photographie
// serveur ni affirmation que les lectures navigateur sont exhaustives.
export default function BrouillonListesCnss({ entrepriseId, annee, mois, numeroEmployeur, salaries, bulletins, validations, diagnostic, controle, partiel = false, automatique = false, donneesInitiales, regroupements }) {
  const [accord, setAccord] = useState(null)
  const [relecture, setRelecture] = useState(false)
  const operation = useRef(0)
  const [message, setMessage] = useState('')
  const [signaturePrecedente, setSignaturePrecedente] = useState(null)
  let proposition = null, erreur = null
  try {
    proposition = proposerPhotographieCnss({ enterpriseId: entrepriseId, annee, mois, numeroEmployeur, salaries, bulletins, validations, diagnostic, controle })
  } catch (err) { erreur = err.message }
  const signature = proposition ? JSON.stringify(proposition) : null
  if (signature !== signaturePrecedente) {
    setSignaturePrecedente(signature)
    if (accord !== null) setAccord(null)
    if (relecture) setRelecture(false)
  }
  useEffect(() => {
    operation.current += 1
    return () => { operation.current += 1 }
  }, [signature])
  const confirme = Boolean(signature && (automatique || accord === signature))

  async function telecharger(variante) {
    if (!confirme || !proposition || relecture) return
    const tour = ++operation.current
    setRelecture(true); setMessage('Relecture des données avant génération…')
    try {
      await relireAvantGenerationCnss({ entrepriseId, debut: proposition.periode.debut, fin: proposition.periode.fin, numeroEmployeur, donneesInitiales, validations, regroupements, salariesSelectionnes: salaries, partiel })
      if (operation.current !== tour) return
      const classeur = partiel ? classeurDepuisPhotographieCnss(proposition, variante) : classeurListeNominativeCnss(proposition, variante)
      if (partiel) {
        XLSX.utils.book_append_sheet(classeur, XLSX.utils.aoa_to_sheet([['BROUILLON PARTIEL — NON CERTIFIÉ'], ['Ce document ne comprend que les salariés sélectionnés. Il ne constitue pas une déclaration complète et aucun dépôt n’a été effectué.']]), 'Avertissement')
        classeur.SheetNames.unshift(classeur.SheetNames.pop())
      }
      const octets = XLSX.write(classeur, { type: 'array', bookType: 'xlsx', cellDates: true })
      const url = URL.createObjectURL(new Blob([octets], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
      const lien = document.createElement('a')
      lien.href = url
      lien.download = `${partiel ? 'BROUILLON-partiel' : 'LISTE-NOMINATIVE'}-cnss-${annee}-${String(mois).padStart(2, '0')}-${variante}.xlsx`
      lien.click()
      URL.revokeObjectURL(url)
      setMessage(partiel ? 'Brouillon partiel téléchargé. Aucun dépôt n’a été effectué.' : 'Liste nominative générée. Aucun dépôt ni accusé de réception n’a été enregistré.')
    } catch (err) { if (operation.current === tour) setMessage(err?.message || 'Relecture impossible : réessayez.') }
    finally { if (operation.current === tour) setRelecture(false) }
  }

  return <section id="decl-brouillons" className="decl-carte" aria-label={partiel ? "Brouillon partiel CNSS" : "Liste nominative CNSS"}>
    <h2>{partiel ? 'Brouillon de la sélection' : 'Liste nominative CNSS'}</h2>
    {partiel && <p>Document partiel limité aux salariés sélectionnés : il ne représente pas l’ensemble de l’entreprise.</p>}
    <p className="decl-note">{partiel ? 'Fichier partiel pour votre contrôle. Il ne constitue pas une liste complète de l’entreprise.' : 'Liste préparée selon le descriptif CNSS. Vérifiez que les salariés payés et les montants sont complets : les lectures dépendent des droits et ne prouvent pas à elles seules l’exhaustivité.'} Aucun dépôt n’est effectué.</p>
    {erreur ? <p role="status">{partiel ? 'Brouillon' : 'Liste'} indisponible : {erreur} Vérifiez les anomalies et les validations ci-dessus.</p> : <>
      {!automatique && <label><input type="checkbox" checked={confirme} onChange={e => { setAccord(e.target.checked ? signature : null); setMessage('') }} /> Je vérifie le périmètre et les montants avant la génération.</label>}
      {!partiel && ['mois', 'heure'].flatMap(type => proposition.groupes[type].length ? anomaliesListeNominativeCnss(proposition, type).map(message => <p role="alert" key={`${type}-${message}`}>{message}</p>) : [])}
      <div>
        {proposition.groupes.mois.length > 0 && <button type="button" className="decl-btn" disabled={!confirme || relecture || (!partiel && anomaliesListeNominativeCnss(proposition, 'mois').length > 0)} onClick={() => telecharger('mois')}>{partiel ? 'Télécharger le brouillon mensuel' : 'Générer la liste mensuelle'}</button>}{' '}
        {proposition.groupes.heure.length > 0 && <button type="button" className="decl-btn" disabled={!confirme || relecture || (!partiel && anomaliesListeNominativeCnss(proposition, 'heure').length > 0)} onClick={() => telecharger('heure')}>{partiel ? 'Télécharger le brouillon horaire' : 'Générer la liste horaire'}</button>}
      </div>
    </>}
    {message && <p role="status">{message}</p>}
  </section>
}
