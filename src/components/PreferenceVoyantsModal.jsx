import { useEffect, useRef, useState } from 'react'
import { BellRing, Check, ChevronDown, Mail, Plus, UserRound, X } from 'lucide-react'
import './PreferenceVoyantsModes.css'
import './MessagerNotification.css'
import MessagerPersonnage from './MessagerPersonnage'
import useClignotementVoyants from '../hooks/useClignotementVoyants'

export default function PreferenceVoyantsModal({ adminId, onClose }) {
  const dialogue = useRef(null)
  const [salutation, setSalutation] = useState(0)
  const { mode, modifierMode, erreur } = useClignotementVoyants(adminId)
  useEffect(() => {
    const element = dialogue.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [])
  const fermer = () => dialogue.current?.close()
  return (
    <dialog ref={dialogue} className="me-voyants-dialogue" aria-labelledby="me-voyants-titre" aria-describedby="me-voyants-intro" onClose={onClose}>
      <div className="me-voyants-entete">
        <span className="me-voyants-icone" aria-hidden="true"><BellRing size={20} /></span>
        <div>
          <p className="me-voyants-surtitre">Réglage personnel</p>
          <h2 id="me-voyants-titre">Voyants de notifications</h2>
        </div>
        <button type="button" className="me-voyants-fermer" onClick={fermer} aria-label="Fermer les réglages des voyants"><X size={18} aria-hidden="true" /></button>
      </div>
      <div className="me-voyants-contenu">
        <p id="me-voyants-intro">Choisissez comment les notifications attirent votre attention.</p>
        <section className="me-voyants-modes" aria-labelledby="me-voyants-libelle">
          <h3 id="me-voyants-libelle">Mode de signal</h3>
          <div className="me-voyants-choix" role="group" aria-labelledby="me-voyants-libelle" aria-describedby="me-voyants-aide">
            {[['cadre', 'Cadre'], ['personnage', 'Messager'], ['fixe', 'Discret']].map(([valeur, libelle]) => (
              <button key={valeur} type="button" aria-pressed={mode === valeur} onClick={() => modifierMode(valeur)}>
                {libelle}{mode === valeur && <Check size={16} aria-hidden="true" />}
              </button>
            ))}
          </div>
          <p id="me-voyants-aide">{mode === 'personnage'
            ? 'Le personnage remplace le voyant du cadre, sans modifier ni déplacer son contenu.'
            : mode === 'fixe' ? 'Sans animation : les couleurs du voyant restent fixes.'
              : 'Le cadre signale les notifications non lues par un clignotement.'}</p>
        </section>
        {mode === 'personnage' && <section className="me-voyants-personnage" aria-labelledby="me-voyants-personnage-titre">
          <h3 id="me-voyants-personnage-titre">Votre personnage</h3>
          <div className="me-voyants-apercu-grille">
            <div className="me-voyants-apercu" role="img" aria-label="Aperçu du messager En-Check sélectionné, homme noir avec une coupe afro et un t-shirt En-Check">
              <MessagerPersonnage cleSignal="reglage-apercu" apercu salutation={salutation} />
            </div>
            <div className="me-voyants-demonstration">
              <div className="me-voyants-exemple">
                <span><Mail size={14} aria-hidden="true" /> À consulter</span>
                <p>Une demande attend votre réponse.</p>
                <small>Exemple de notification</small>
              </div>
              <button type="button" className="me-voyants-tester" onClick={() => setSalutation(n => n + 1)}>Tester le salut</button>
              <div className="me-voyants-personnages" role="group" aria-label="Choix du personnage">
                <button type="button" className="me-voyants-avatar" aria-pressed="true" aria-label="Messager En-Check sélectionné" onClick={() => setSalutation(0)}>
                  <img src={`${import.meta.env.BASE_URL}illustrations/messager-encheck/tete.webp`} alt="" />
                  <Check size={14} aria-hidden="true" />
                  <span>Messager En-Check</span>
                </button>
                <button type="button" className="me-voyants-avatar" disabled aria-label="Autre personnage, bientôt disponible"><Plus size={24} aria-hidden="true" /><span>Bientôt</span></button>
                <button type="button" className="me-voyants-avatar" disabled aria-label="Autre personnage, bientôt disponible"><UserRound size={24} aria-hidden="true" /><span>Bientôt</span></button>
              </div>
            </div>
          </div>
          <p className="me-voyants-gestes">La mini-fiche ouvre la notification. Le personnage vous salue.</p>
          <p className="me-voyants-note">Aucun de ces gestes ne marque le message comme lu. Le messager apparaît pour un message non lu, si une zone vide suffisante existe. Sinon, la cloche reste disponible.</p>
        </section>}
        <details className="me-voyants-legende">
          <summary><span>Comprendre les couleurs du cadre<span className="me-voyants-points" aria-hidden="true"><i className="me-voyants-repere me-voyants-repere--rouge" /><i className="me-voyants-repere me-voyants-repere--vert" /><i className="me-voyants-repere" /></span></span><ChevronDown size={20} aria-hidden="true" /></summary>
          <p>Les cadres des pages <strong>Heures supplémentaires, Pointages, Retards, Absences et Planning</strong> indiquent l’état des notifications de la cloche.</p>
          <ul className="me-voyants-etats">
            <li><span className="me-voyants-repere me-voyants-repere--rouge" aria-hidden="true" /><span><strong>Rouge :</strong> une notification pertinente n’a pas été lue.</span></li>
            <li><span className="me-voyants-repere me-voyants-repere--vert" aria-hidden="true" /><span><strong>Vert :</strong> aucune notification pertinente à lire.</span></li>
            <li><span className="me-voyants-repere" aria-hidden="true" /><span><strong>Neutre :</strong> l’état ne peut pas être vérifié.</span></li>
          </ul>
        </details>
        <p className="me-voyants-note me-voyants-portee">Choix enregistré automatiquement pour votre compte dans ce navigateur. La réduction du mouvement de votre appareil reste prioritaire.</p>
        {erreur && <p className="me-voyants-erreur" role="alert">Enregistrement impossible dans ce navigateur. Réessayez après avoir autorisé le stockage.</p>}
      </div>
      <div className="me-voyants-pied"><button type="button" className="me-bouton" onClick={fermer}>Fermer</button></div>
    </dialog>
  )
}
