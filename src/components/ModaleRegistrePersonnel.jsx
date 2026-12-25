import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BookOpen, X } from 'lucide-react'
import RegistrePersonnel from './RegistrePersonnel'
import FicheEmployeModal from './FicheEmployeModal'
import './RegistrePersonnel.css'

export default function ModaleRegistrePersonnel({ entreprise, entreprises, employes, isSuperAdmin, vocabulaire, onClose, onSaved }) {
  const [fiche, setFiche] = useState(null)
  const [inclureInactifs, setInclureInactifs] = useState(false)
  const panneau = useRef(null)
  const fermer = useRef(onClose)
  useEffect(() => { fermer.current = onClose }, [onClose])

  useEffect(() => {
    if (fiche) return undefined
    const precedent = document.activeElement
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panneau.current?.focus()
    const clavier = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fermer.current(); return }
      if (e.key !== 'Tab' || !panneau.current) return
      const elements = [...panneau.current.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]')]
      if (!elements.length) { e.preventDefault(); panneau.current.focus(); return }
      if (e.shiftKey && (document.activeElement === elements[0] || document.activeElement === panneau.current)) { e.preventDefault(); elements.at(-1).focus() }
      else if (!e.shiftKey && document.activeElement === elements.at(-1)) { e.preventDefault(); elements[0].focus() }
    }
    document.addEventListener('keydown', clavier, true)
    return () => { document.removeEventListener('keydown', clavier, true); document.body.style.overflow = overflow; if (precedent?.isConnected) precedent.focus() }
  }, [fiche])

  if (fiche) return <FicheEmployeModal employee={{ ...fiche.salarie, enterprise_id: entreprise.id }} mode="edit" champInitial={fiche.champ} entreprises={entreprises} employes={employes} defaultEnterpriseId={entreprise.id} isSuperAdmin={isSuperAdmin} canEdit vocabulaire={vocabulaire} libelleAnnulation="Retour au registre" onClose={() => setFiche(null)} onSaved={onSaved} />

  return createPortal(<div className="registre-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
    <section className="registre-modale" role="dialog" aria-modal="true" aria-labelledby="registre-titre" tabIndex={-1} ref={panneau}>
      <header className="registre-entete"><div className="registre-entete-icone"><BookOpen size={21} /></div><div><span className="registre-sur-titre">EMPLOYÉS · DOCUMENT RH</span><h2 id="registre-titre">Registre du personnel</h2><p>{entreprise.name || 'Entreprise'}</p></div><button type="button" className="registre-fermer" aria-label="Fermer le registre" onClick={onClose}><X size={20} /></button></header>
      <div className="registre-corps"><RegistrePersonnel entrepriseId={entreprise.id} entrepriseNom={entreprise.name} inclureInactifsInitial={inclureInactifs} onInclureInactifsChange={setInclureInactifs} onCorriger={(salarie, champ) => setFiche({ salarie, champ })} /></div>
    </section>
  </div>, document.body)
}
