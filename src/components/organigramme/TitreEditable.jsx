import { useEffect, useRef, useState } from 'react'
import { Check, Pencil, X } from 'lucide-react'

/**
 * LE TITRE DE LA CARTE, RÉÉCRIT SUR PLACE
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Demande (13/12/2026) : « je veux la possibilité de changer ces titres
 * “Chef d'équipe” etc. que tu attribues auto (fait apparaître un crayon quand
 * on hover sur une carte de l'organigramme) ».
 *
 * ⚠️ LE CRAYON N'EXISTE QUE SI L'ON PEUT ÉCRIRE.
 *    Un crayon qui s'ouvre pour refuser l'enregistrement est pire que pas de
 *    crayon : il promet un droit qui n'existe pas. `onEnregistrer` absent =
 *    titre en lecture seule, et aucune affordance.
 *
 * ⚠️ VIDER LE CHAMP NE SUPPRIME PAS LE TITRE, ÇA LE REND AUTOMATIQUE.
 *    « Chef d'équipe » redevient alors ce que la profondeur dit — c'est le
 *    comportement attendu quand la hiérarchie change sous la personne.
 *    Le dire dans l'aide évite de croire qu'on a cassé quelque chose.
 *
 * ⚠️ ÉCHAP ANNULE, ENTRÉE ENREGISTRE.
 *    Une carte d'organigramme se parcourt vite : une touche qui enregistre
 *    par accident pendant une visite est une régression, pas un raccourci.
 *    Échap est donc prioritaire et n'écrit rien.
 */
export default function TitreEditable({ valeur, automatique, peutModifier, onEnregistrer, nom }) {
  const [ouvert, setOuvert] = useState(false)
  const [brouillon, setBrouillon] = useState(valeur || '')
  const [enCours, setEnCours] = useState(false)
  const champ = useRef(null)

  //  On repart de la valeur enregistrée à chaque ouverture : un brouillon
  //  abandonné la fois d'avant ne doit pas revenir comme par surprise.
  useEffect(() => {
    if (!ouvert) return
    setBrouillon(valeur || '')
    //  Le focus est posé après le rendu : `autoFocus` ferait sauter le
    //  navigateur en haut de la modale au moment du montage.
    const minuteur = setTimeout(() => champ.current?.focus(), 0)
    return () => clearTimeout(minuteur)
  }, [ouvert, valeur])

  if (!peutModifier) {
    return <span className="org-niveau">{valeur || automatique}</span>
  }

  const enregistrer = async () => {
    if (enCours) return
    const propre = brouillon.trim()
    //  Rien n'a changé : on referme sans écrire. Une écriture inutile
    //  déclencherait un `onChanged` et un rechargement pour rien.
    if (propre === (valeur || '')) {
      setOuvert(false)
      return
    }
    setEnCours(true)
    try {
      const ok = await onEnregistrer(propre || null)
      if (ok !== false) setOuvert(false)
    } finally {
      setEnCours(false)
    }
  }

  if (ouvert) {
    return (
      <span className="org-niveau-edition">
        <label className="org-sr-only" htmlFor={`titre-${nom}`}>Titre de {nom}</label>
        <input
          id={`titre-${nom}`}
          ref={champ}
          className="org-niveau-champ"
          value={brouillon}
          maxLength={60}
          placeholder={automatique}
          onChange={(evenement) => setBrouillon(evenement.target.value)}
          onKeyDown={(evenement) => {
            /*  ⚠️ ÉCHAP DOIT ÊTRE ARRÊTÉ ICI, SINON IL FERME LA FICHE.
             *  La fiche employé écoute Échap au niveau du document : sans cet
             *  arrêt, appuyer sur Échap pour renoncer à un titre fermerait
             *  toute la fiche et perdrait le travail en cours. On coupe la
             *  propagation EN PHASE DE CAPTURE, avant l'écouteur du document.
             *  `stopPropagation` seul ne suffit pas en phase de bulle : le
             *  document a déjà reçu l'événement. */
            if (evenement.key === 'Escape') {
              evenement.stopPropagation()
              evenement.nativeEvent?.stopImmediatePropagation?.()
              setOuvert(false)
            }
            if (evenement.key === 'Enter') {
              evenement.preventDefault()
              enregistrer()
            }
          }}
          onKeyDownCapture={(evenement) => {
            if (evenement.key === 'Escape') {
              evenement.stopPropagation()
              evenement.nativeEvent?.stopImmediatePropagation?.()
            }
          }}
        />
        <button
          type="button"
          className="org-niveau-bouton"
          onClick={enregistrer}
          disabled={enCours}
          aria-label={`Enregistrer le titre de ${nom}`}
        >
          <Check size={11} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="org-niveau-bouton"
          onClick={() => setOuvert(false)}
          disabled={enCours}
          aria-label={`Annuler le titre de ${nom}`}
        >
          <X size={11} aria-hidden="true" />
        </button>
      </span>
    )
  }

  return (
    <span className="org-niveau-lecture">
      <span className="org-niveau">{valeur || automatique}</span>
      <button
        type="button"
        className="org-niveau-crayon"
        onClick={() => setOuvert(true)}
        aria-label={`Modifier le titre de ${nom}`}
        title="Modifier ce titre"
      >
        <Pencil size={10} aria-hidden="true" />
      </button>
    </span>
  )
}
