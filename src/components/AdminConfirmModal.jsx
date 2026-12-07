// ═══════════════════════════════════════════════════════════
// 🔐 LA MODALE DE CONFIRMATION
//
// Remplace les window.confirm / alert du navigateur sur les
// écrans d'administration : même langue que le redesign
// (carte ivoire, couture, terracotta), motif d'intervention
// demandé au bon endroit (ici, pas en haut de page), Échap
// et clic hors du panneau pour annuler, focus posé sur le
// champ dès l'ouverture.
// ═══════════════════════════════════════════════════════════

import { useEffect, useRef, useState } from 'react'
import './AdminConfirmModal.css'

export default function AdminConfirmModal({
  ouvert,
  titre,
  texte,
  actionLabel,
  tonne = 'plein',
  busy = false,
  onFermer,
  onConfirmer,
  //  ⚠️ FACULTATIF, ET INVERSÉ POUR NE RIEN CASSER. Les six appels
  //  existants ne le passent pas : ils gardent exactement la modale à un
  //  champ qu'ils connaissent. Seul le geste de liaison s'en sert.
  champSupplementaire = null,
}) {
  const [motif, setMotif] = useState('')
  const [identifiant, setIdentifiant] = useState('')
  //  Une raison de refus calculée AVANT l'envoi. Le serveur refusera de toute
  //  façon ; le dire ici évite d'attendre un aller-retour pour rien.
  const [refusLocal, setRefusLocal] = useState(null)
  const champRef = useRef(null)
  const champSuppRef = useRef(null)
  useEffect(() => {
    if (!ouvert) return
    setMotif('')
    const timer = setTimeout(
      () => (champSuppRef.current || champRef.current)?.focus(),
      0,
    )
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onFermer()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', onKey)
    }
  }, [ouvert, busy, onFermer])
  if (!ouvert) return null
  const invalide =
    motif.trim().length < 5 ||
    motif.trim().length > 500 ||
    //  ⚠️ Un champ VIDE n'invalide plus : la liste est le chemin principal.
    //  Seul un identifiant explicitement refusé bloque.
    //  Un identifiant refusé d'avance (nom de borne, trop long…) ne doit
    //  pas pouvoir être envoyé.
    Boolean(refusLocal)
  return (
    <div
      className="aa-modal-voile"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onFermer()
      }}
    >
      <div
        className="aa-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="aa-modal-titre"
      >
        <h2 id="aa-modal-titre" className="aa-modal-titre">
          {titre}
        </h2>
        {texte ? <p className="aa-modal-texte">{texte}</p> : null}
        {champSupplementaire ? (
          <label className="aa-modal-champ">
            {champSupplementaire.etiquette}
            <input
              ref={champSuppRef}
              //  ⚠️ PLUS `required`. On peut désormais choisir dans la
              //  liste ; exiger une saisie en plus bloquerait le geste le
              //  plus simple. L'invalidation reste portée par `refusLocal`.
              maxLength={champSupplementaire.maxLength || 128}
              value={identifiant}
              disabled={busy}
              onChange={(e) => {
                const v = e.target.value
                setIdentifiant(v)
                setRefusLocal(
                  champSupplementaire.verifier
                    ? champSupplementaire.verifier(v)
                    : null,
                )
              }}
              placeholder={champSupplementaire.placeholder}
            />
            {champSupplementaire.aide ? (
              <small>{champSupplementaire.aide}</small>
            ) : null}
            {/*  ⚠️ LE REFUS, DIT AVANT L'ENVOI. Le 7 décembre, saisir le nom
                de la borne a produit un lien vert qui ne coupait rien : le
                serveur acceptait, l'écran approuvait. */}
            {refusLocal ? (
              <small className="aa-modal-refus" role="alert">
                {refusLocal}
              </small>
            ) : null}
            {champSupplementaire.propositions ? (
              <div className="aa-modal-propositions">
                {champSupplementaire.propositions({
                  choisir: (valeur) => {
                    setIdentifiant(valeur)
                    setRefusLocal(
                      champSupplementaire.verifier
                        ? champSupplementaire.verifier(valeur)
                        : null,
                    )
                  },
                })}
              </div>
            ) : null}
          </label>
        ) : null}
        <label className="aa-modal-champ">
          Motif de l’intervention
          <textarea
            ref={champRef}
            required
            minLength={5}
            maxLength={500}
            value={motif}
            disabled={busy}
            onChange={(e) => setMotif(e.target.value)}
            placeholder="Ex. : recette terminée, nettoyage de la borne de test"
          />
          <small>
            5 à 500 caractères. Ce motif est consigné au journal — jamais le
            secret.
          </small>
        </label>
        <div className="aa-modal-pied">
          <button
            type="button"
            className="aa-bouton-creux"
            onClick={onFermer}
            disabled={busy}
          >
            Annuler
          </button>
          <button
            type="button"
            className={`aa-bouton-plein${
              tonne === 'danger' ? ' aa-bouton-danger' : ''
            }`}
            disabled={busy || invalide}
            onClick={() =>
              onConfirmer(
                champSupplementaire
                  ? { motif: motif.trim(), identifiant: identifiant.trim() }
                  : motif.trim(),
              )
            }
          >
            {busy ? 'En cours…' : actionLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
