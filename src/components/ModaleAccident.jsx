import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X, ShieldCheck, HeartPulse } from 'lucide-react'
import DrapeauPays from './paie/DrapeauPays'

// Une modale unique pour les deux opérations ; le focus ne sort pas de la
// fenêtre et revient au déclencheur à la fermeture.
export default function ModaleAccident({ titre, idTitre, entreprise, codePays, darkMode, onClose, occupe = false, children, compacte = false, limite, registre = false, rappel = false }) {
  const fenetre = useRef(null)
  useEffect(() => {
    const precedent = document.activeElement
    const ancienOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    fenetre.current?.focus()
    return () => {
      document.body.style.overflow = ancienOverflow
      if (precedent?.isConnected) precedent.focus()
    }
  }, [])

  const clavier = event => {
    if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); if (!occupe) onClose(); return }
    if (event.key !== 'Tab') return
    event.stopPropagation()
    const elements = [...fenetre.current.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [href], [tabindex]:not([tabindex="-1"])')]
    if (!elements.length) { event.preventDefault(); return }
    const premier = elements[0], dernier = elements[elements.length - 1]
    if (event.shiftKey && (document.activeElement === premier || document.activeElement === fenetre.current)) { event.preventDefault(); dernier.focus() }
    else if (!event.shiftKey && document.activeElement === dernier) { event.preventDefault(); premier.focus() }
  }

  return createPortal(<div className="acc-page acc-modal-voile" data-theme={darkMode ? 'dark' : 'light'}>
    <section ref={fenetre} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={idTitre} className={`acc-modal ${compacte ? 'acc-modal-compacte' : ''} ${registre ? 'acc-modal-registre' : ''} ${rappel ? 'acc-modal-rappel' : ''}`} onKeyDown={clavier}>
      <header className="acc-modal-entete">
        {registre ? <div className="acc-modal-titre-registre"><HeartPulse size={24} /><div><h2 id={idTitre}>{titre}</h2><p>{entreprise || 'Chargement…'} {codePays && <> · {codePays} <DrapeauPays code={codePays} /></>}{limite != null && <> · Délai de {limite} h</>}</p></div></div> : compacte ? <div className="acc-modal-titre-demarche">{!rappel && <DrapeauPays code={codePays} largeur={35} />}<h2 id={idTitre}>{titre}</h2></div> : <>
          <div className="acc-modal-marque"><ShieldCheck size={37} fill="currentColor" /><div><strong>En-Check HR</strong><DrapeauPays code={codePays} largeur={24} /></div></div>
          <div className="acc-modal-titre"><h2 id={idTitre}>{titre}</h2><p>{entreprise || 'Entreprise'} · {codePays === 'BJ' ? 'Bénin' : codePays || 'Pays non renseigné'} <DrapeauPays code={codePays} />{limite != null && <> · Délai de {limite} h</>}</p></div>
        </>}
        <button type="button" className="acc-modal-fermer" onClick={onClose} disabled={occupe} aria-label="Fermer"><X size={23} /></button>
      </header>
      {compacte && !rappel && <div className="acc-modal-contexte"><strong>Accident du travail</strong> · {entreprise || 'Entreprise'} · {codePays === 'BJ' ? 'Bénin' : codePays || 'Pays non renseigné'} <DrapeauPays code={codePays} /></div>}
      {children}
    </section>
  </div>, document.body)
}
