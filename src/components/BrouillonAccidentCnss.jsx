import { useMemo, useState } from 'react'
import { CHAMPS_COMPLEMENTAIRES_CNSS, texteBrouillonAccidentCnss } from '../lib/brouillonAccidentCnss'

export default function BrouillonAccidentCnss({ identites, accident }) {
  const [complements, setComplements] = useState({})
  const texte = useMemo(() => texteBrouillonAccidentCnss({ identites, accident, complements }), [identites, accident, complements])

  const telecharger = () => {
    const url = URL.createObjectURL(new Blob([texte], { type: 'text/plain;charset=utf-8' }))
    const lien = document.createElement('a')
    lien.href = url
    lien.download = 'brouillon-declaration-accident-cnss.txt'
    document.body.append(lien)
    lien.click()
    lien.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <details className="acc-cnss-brouillon">
    <summary>Préparer un brouillon CNSS</summary>
    <p>Complétez seulement les éléments connus. Les champs ci-dessous restent dans cette fenêtre : ils ne sont pas enregistrés et seront perdus à la fermeture ou au changement de salarié. Téléchargez le brouillon si nécessaire.</p>
    <p>Le brouillon peut contenir des données de santé et de salaire : téléchargez-le uniquement sur un appareil autorisé et protégez le fichier.</p>
    <div className="acc-cnss-complements">
      {CHAMPS_COMPLEMENTAIRES_CNSS.map(champ => <label key={champ.cle}>
        <span>{champ.libelle}</span>
        <textarea rows="2" maxLength={2000} value={complements[champ.cle] || ''} onChange={event => setComplements(prev => ({ ...prev, [champ.cle]: event.target.value }))} />
      </label>)}
    </div>
    <details><summary>Relire le brouillon</summary><pre className="acc-cnss-apercu">{texte}</pre></details>
    <button type="button" className="acc-btn" onClick={telecharger}>Télécharger le brouillon texte</button>
    <p>Document de travail : il ne remplit pas le formulaire officiel et n’est pas une déclaration envoyée ou enregistrée à la CNSS.</p>
  </details>
}
