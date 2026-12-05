// ═══════════════════════════════════════════════════════════════════════════
// ✏️ RENOMMER UN ONGLET — le crayon qui apparaît au survol, dans la barre
//
// Sa demande du 5/12 : « enlève son réglage dans la page "mon entreprise".
// L'idée est juste que si on hover sur un onglet, tu fais apparaître un
// crayon pour modifier. »
//
// Le geste se fait LÀ OÙ LE MOT SE LIT. On ne va plus chercher une liste de
// dix-huit lignes dans une page de réglages pour retrouver l'onglet qu'on a
// sous les yeux : on le survole, le crayon paraît, on tape, Entrée enregistre.
//
// CE QUI N'A PAS CHANGÉ, ET QUI COMPTE
//   · la CLÉ reste le CHEMIN (`/employes`) : l'adresse ne bouge pas, les
//     signets et les liens déjà envoyés continuent de marcher ;
//   · la base reste la source de vérité (donc : la même barre pour tout le
//     monde dans l'entreprise, et cela survit au redémarrage) ;
//   · les RUBRIQUES ne se renomment pas — ce composant ne vit que sur un
//     `<li>` d'ONGLET, jamais sur un titre de rubrique ;
//   · vider le champ = revenir au nom du produit.
//
// ⚠️ LE CRAYON N'EXISTE QUE POUR QUI A LE DROIT D'ÉCRIRE.
// La RPC refuse déjà les employés et les autres rôles, mais afficher un
// crayon qui échoue serait une fausse promesse : `peutRenommer` est calculé
// par la barre (rôle + entreprise ouverte), et rien n'est monté sans lui.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useRef, useState } from 'react'
import { Check, Pencil, Undo2, X } from 'lucide-react'
import {
  LONGUEUR_MAX_LIBELLE,
  motifRefus,
  normaliserLibelle,
  renommerOnglet,
} from '../services/libellesNavigation'

/**
 * `entrepriseId` : l'entreprise dont on change le vocabulaire.
 * `cle`          : le chemin de l'onglet (`/employes`) — jamais son libellé.
 * `label`        : le mot AFFICHÉ aujourd'hui (personnalisé ou d'origine).
 * `origine`      : le mot du produit, pour savoir si « Rétablir » a un sens.
 * `renomme`      : vrai si un nom personnalisé existe en base.
 * `surEnregistre`: appelé après une écriture réussie — la barre relit.
 */
export default function RenommerOnglet({
  entrepriseId,
  cle,
  label,
  origine,
  renomme = false,
  surEnregistre = () => {},
  /** `false` → le crayon n'est même pas rendu. */
  autorise = true,
}) {
  const [ouvert, setOuvert] = useState(false)
  const [valeur, setValeur] = useState(label)
  const [erreur, setErreur] = useState('')
  const [enCours, setEnCours] = useState(false)
  const champ = useRef(null)
  const racine = useRef(null)

  //  On repart du mot AFFICHÉ à chaque ouverture : si la barre a relu un nom
  //  entre-temps, le champ ne doit pas proposer l'ancien.
  useEffect(() => {
    if (ouvert) setValeur(label)
  }, [ouvert, label])

  useEffect(() => {
    if (!ouvert) return undefined
    //  Sélectionner le texte entier : on vient pour le REMPLACER, pas pour
    //  écrire à la suite. Sans ça, taper « Collaborateurs » donnerait
    //  « CollaborateursEmployés ».
    if (champ.current) {
      champ.current.focus()
      champ.current.select?.()
    }
    //  Un clic ailleurs referme : le crayon n'est pas un mode, c'est un geste.
    //  ⚠️ On teste la RACINE du composant, pas le champ : le bouton
    //  « Enregistrer » est à côté du champ, et le chercher via `closest()`
    //  depuis l'input rendait le test dépendant d'un détail de structure.
    const dehors = (e) => {
      if (racine.current && !racine.current.contains(e.target)) {
        setOuvert(false)
        setErreur('')
      }
    }
    document.addEventListener('mousedown', dehors)
    return () => document.removeEventListener('mousedown', dehors)
  }, [ouvert])

  if (!autorise) return null

  const fermer = () => {
    setOuvert(false)
    setErreur('')
  }

  const enregistrer = async () => {
    //  Un champ vidé = retour au nom du produit. On ne demande pas de
    //  confirmation : c'est déjà l'acte le plus réversible de l'écran.
    const refus = motifRefus(valeur)
    if (refus) { setErreur(refus); return }
    setEnCours(true)
    setErreur('')
    try {
      await renommerOnglet(entrepriseId, cle, valeur)
      await surEnregistre()
      setOuvert(false)
    } catch (e) {
      //  ⚠️ On ne referme PAS sur un échec : le mot tapé reste sous les yeux.
      //  Fermer laisserait croire que c'est enregistré.
      setErreur(e?.message || 'Le nom n’a pas pu être enregistré.')
    } finally {
      setEnCours(false)
    }
  }

  const retablir = async () => {
    setEnCours(true)
    setErreur('')
    try {
      await renommerOnglet(entrepriseId, cle, '')
      await surEnregistre()
      setOuvert(false)
    } catch (e) {
      setErreur(e?.message || 'Le nom n’a pas pu être rétabli.')
    } finally {
      setEnCours(false)
    }
  }

  if (!ouvert) {
    return (
      <button
        type="button"
        className="sb-crayon"
        aria-label={`Renommer l’onglet ${label}`}
        title={`Renommer « ${label} »`}
        onClick={(e) => {
          //  L'onglet est un LIEN : sans ça, cliquer le crayon changerait
          //  de page au lieu d'ouvrir le champ.
          e.preventDefault()
          e.stopPropagation()
          setOuvert(true)
        }}
      >
        <Pencil size={12} aria-hidden="true" />
      </button>
    )
  }

  return (
    //  Un `span` et non un `div` : le parent est un `<li>`, mais la barre
    //  peut le recevoir ailleurs ; on reste en ligne.
    <span className="sb-renommage" ref={racine}>
      <input
        ref={champ}
        type="text"
        className="sb-renommage-champ"
        value={valeur}
        maxLength={LONGUEUR_MAX_LIBELLE}
        aria-label={`Nouveau nom pour l’onglet ${origine}`}
        disabled={enCours}
        onChange={(e) => setValeur(e.target.value)}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); enregistrer() }
          if (e.key === 'Escape') { e.preventDefault(); fermer() }
        }}
      />
      <span className="sb-renommage-actions">
        <button
          type="button"
          className="sb-renommage-valider"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); enregistrer() }}
          disabled={enCours}
          /*  ⚠️ Vide n'est PAS une erreur : c'est le retour au nom du
              produit (le serveur supprime la ligne). Le désactiver pour un
              champ vide rendrait ce geste impossible au clic alors qu'il
              marche à la touche Entrée — deux chemins qui se contredisent. */
          aria-label={normaliserLibelle(valeur) ? 'Enregistrer le nom' : 'Rétablir le nom d’origine'}
          title={normaliserLibelle(valeur) ? 'Enregistrer' : 'Rétablir le nom d’origine'}
        >
          <Check size={12} aria-hidden="true" />
        </button>
        {renomme && (
          <button
            type="button"
            className="sb-renommage-retablir"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); retablir() }}
            disabled={enCours}
            aria-label={`Rétablir le nom d’origine « ${origine} »`}
            title={`Rétablir « ${origine} »`}
          >
            <Undo2 size={12} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          className="sb-renommage-annuler"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); fermer() }}
          disabled={enCours}
          aria-label="Annuler le renommage"
          title="Annuler"
        >
          <X size={12} aria-hidden="true" />
        </button>
      </span>
      <span className="sb-renommage-compte" aria-hidden="true">
        {valeur.trim().length}/{LONGUEUR_MAX_LIBELLE}
      </span>
      {erreur && (
        <span className="sb-renommage-erreur" role="alert">{erreur}</span>
      )}
    </span>
  )
}
