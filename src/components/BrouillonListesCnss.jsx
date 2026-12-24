import { useState } from 'react'
import * as XLSX from 'xlsx'
import { proposerPhotographieCnss } from '../lib/controlePreparationCnss'
import { classeurDepuisPhotographieCnss } from '../lib/preparationCnssBenin'

// Préparation locale pour vérification par l'employeur, sans photographie
// serveur ni affirmation que les lectures navigateur sont exhaustives.
export default function BrouillonListesCnss({ entrepriseId, annee, mois, numeroEmployeur, salaries, bulletins, validations, diagnostic, controle, partiel = false }) {
  const [accord, setAccord] = useState(null)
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
  }
  const confirme = Boolean(signature && accord === signature)

  function telecharger(variante) {
    if (!confirme || !proposition) return
    try {
      const classeur = classeurDepuisPhotographieCnss(proposition, variante)
      if (partiel) {
        XLSX.utils.book_append_sheet(classeur, XLSX.utils.aoa_to_sheet([['BROUILLON PARTIEL — NON CERTIFIÉ'], ['Ce document ne comprend que les salariés sélectionnés. Il ne constitue pas une déclaration complète et aucun dépôt n’a été effectué.']]), 'Avertissement')
        classeur.SheetNames.unshift(classeur.SheetNames.pop())
      }
      const octets = XLSX.write(classeur, { type: 'array', bookType: 'xlsx', cellDates: true })
      const url = URL.createObjectURL(new Blob([octets], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
      const lien = document.createElement('a')
      lien.href = url
      lien.download = `BROUILLON${partiel ? '-partiel' : ''}-cnss-${annee}-${String(mois).padStart(2, '0')}-${variante}.xlsx`
      lien.click()
      URL.revokeObjectURL(url)
      setMessage('Brouillon téléchargé. Vérifiez-le avant toute utilisation ; aucun dépôt n’a été effectué.')
    } catch { setMessage('Téléchargement impossible : vérifiez les données et la liste choisie.') }
  }

  return <section id="decl-brouillons" className="decl-carte" aria-label="Brouillons des listes CNSS">
    <h2>{partiel ? 'Brouillon de la sélection' : 'Brouillons des listes CNSS'}</h2>
    {partiel && <p>Document partiel limité aux salariés sélectionnés : il ne représente pas l’ensemble de l’entreprise.</p>}
    <p className="decl-note">Fichiers provisoires pour votre contrôle. Les lectures peuvent être incomplètes ou avoir changé : ces brouillons ne sont ni des photographies enregistrées ni des déclarations certifiées ou déposées.</p>
    {erreur ? <p role="status">Brouillon indisponible : {erreur} Vérifiez les anomalies et les validations ci-dessus.</p> : <>
      <label><input type="checkbox" checked={confirme} onChange={e => { setAccord(e.target.checked ? signature : null); setMessage('') }} /> Je comprends que ces fichiers sont provisoires et que je dois vérifier le périmètre et les montants.</label>
      <div>
        {proposition.groupes.mois.length > 0 && <button type="button" className="decl-btn" disabled={!confirme} onClick={() => telecharger('mois')}>Télécharger le brouillon mensuel</button>}{' '}
        {proposition.groupes.heure.length > 0 && <button type="button" className="decl-btn" disabled={!confirme} onClick={() => telecharger('heure')}>Télécharger le brouillon horaire</button>}
      </div>
    </>}
    {message && <p role="status">{message}</p>}
  </section>
}
