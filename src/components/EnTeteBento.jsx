// ═══════════════════════════════════════════════════════════════════════════
//  🧱 L'EN-TÊTE BENTO — un seul bloc, cousu dans le bogolan
//
//  ⚠️ LE DÉFAUT QU'IL RÉPARE.
//
//     La page d'avant affichait son titre DEUX FOIS : une fois dans
//     `PageHeader` (« Heures supplémentaires », blanc, sur une barre noire
//     `rgba(15,15,25,.95)` qui n'appartenait pas à la charte), une fois en
//     `<h1>` brun 100 px plus bas, séparées par un bandeau bogolan. Le tissu
//     ressemblait à la frontière entre deux pages.
//
//     Ici il n'y a plus qu'un titre, et le tissu ne sépare rien : il COUSINE
//     le bloc. Un cadre de 26 px de bogolan fait le tour du bento, avec des
//     coins en onglet pour que la couture se voie.
//
//  ⚠️ POURQUOI LE TISSU EST EN `::before` ET PAS UNE BORDURE.
//
//     Une bordure image (`border-image`) ne sait pas faire les coins ; quatre
//     `background-image` sur le conteneur, comme le faisait
//     `.ot-bandeau-bogolan`, obligent à réserver la gouttière en padding — et
//     le padding se retrouve aussi SOUS les tuiles. Ici le tissu est un calque
//     derrière, et les tuiles sont posées dessus avec la gouttière exacte.
// ═══════════════════════════════════════════════════════════════════════════

import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Download } from 'lucide-react'
import './EnTeteBento.css'

/**
 * @param {string} titre      le seul titre de l'écran, en h1
 * @param {string} [detail]   une information VRAIE (période, pays). Jamais une promesse.
 * @param {Object} [action]   { libelle, icone, onClick, desactive } — la tuile de droite
 * @param {Object} [retour]   { onClick } — par défaut, l'historique du navigateur
 */
export default function EnTeteBento({ titre, detail, action, retour }) {
  const navigate = useNavigate()
  const revenir = retour?.onClick || (() => navigate(-1))
  const Icone = action?.icone || Download

  return (
    <header className="eb">
      <div className="eb-cadre">
        <button
          type="button"
          className="eb-retour"
          onClick={revenir}
          aria-label="Revenir en arrière"
        >
          <ArrowLeft size={20} aria-hidden="true" />
        </button>

        <div className="eb-titre">
          {/*  ⚠️ LE SEUL h1 DE LA PAGE. L'ancien `PageHeader` en posait un
              autre, en blanc : deux titres de niveau 1 pour un écran, c'est
              aussi un défaut pour un lecteur d'écran. */}
          <h1>{titre}</h1>
          {detail && <p className="eb-detail">{detail}</p>}
        </div>

        {action && (
          <button
            type="button"
            className="eb-action"
            onClick={action.onClick}
            disabled={action.desactive}
          >
            <Icone size={17} aria-hidden="true" />
            <span>{action.libelle}</span>
          </button>
        )}
      </div>
    </header>
  )
}
