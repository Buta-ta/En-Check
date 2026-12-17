// ═══════════════════════════════════════════════════════════════════════════
//  🧱 L'EN-TÊTE BENTO — le bogolan qui entoure le bloc
//
//  ⚠️ CE QUE J'AI REFAIT, ET POURQUOI (retour du 13/12/2026).
//
//     La veille, j'avais posé un cadre de tissu AUTOUR d'un rang de trois
//     tuiles. Le responsable a répondu : « je ne valide pas » — et il a envoyé
//     la référence de Paie & Fiscalité. Ce qui est demandé n'est pas un cadre
//     autour d'une grille, c'est **la planche de Paie** : le tissu fait le
//     tour, et dedans il y a DEUX ÉTAGES séparés par la bande de colle —
//     le haut (retour, marque, titre au double feutre, pays, entreprise) et le
//     bas (la période, les modules). Le tout n'est qu'un seul bloc.
//
//     Donc : on ne réinvente pas un bento. On reprend l'anatomie de
//     `PaieWorkspace` (`pw-cadre` + `ec-cultural-cadre`), qui est déjà le
//     rendu demandé, et on la porte sur cet écran.
//
//  ⚠️ LE TISSU EST UN CALQUE, PAS UNE BORDURE.
//
//     Une bordure image ne sait pas répéter un motif ; quatre `background` sur
//     le conteneur, comme le faisait `.ot-bandeau-bogolan`, obligent à réserver
//     la lisière en padding — et ce padding se retrouve aussi SOUS la planche,
//     d'où un liseré qui n'est pas dans la référence. Ici le tissu est un
//     calque en `inset: 0`, la planche se pose dessus, et la lisière de 26 px
//     est exactement celle de Paie.
// ═══════════════════════════════════════════════════════════════════════════

import VoyantCloche from './VoyantCloche'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Download } from 'lucide-react'
import PageCulturalBand from './PageCulturalBand'
import EnCheckSearchTrigger from './EnCheckSearchTrigger'
import DrapeauPays from './paie/DrapeauPays'
import PastilleEntreprise from './paie/PastilleEntreprise'
import './EnTeteBento.css'

/**
 * @param {string} titre        le seul titre de l'écran, en h1
 * @param {string} [detail]     une information VRAIE (période). Jamais une promesse.
 * @param {string} [pays]       code pays pour le drapeau et le couple pays/devise
 * @param {string} [devise]     devise, affichée à côté du pays
 * @param {Object} [entreprise] l'entreprise active, pour la pastille et le nom
 * @param {Object} [action]     { libelle, icone, onClick, desactive }
 * @param {Object} [retour]     { onClick } — par défaut, l'historique
 * @param {Object} [sous]       l'étage du bas : { modules }
 */
export default function EnTeteBento({
  titre,
  detail,
  pays,
  devise,
  entreprise,
  action,
  retour,
  sous,
  notifications = 0,
  notificationsDisponibles = null,
  clignotement = true,
  modeSignal = 'cadre',
  cleSignal,
  messageSignal,
  cibleSignal,
  onConsulterSignal,
}) {
  const navigate = useNavigate()
  const revenir = retour?.onClick || (() => navigate(-1))
  const Icone = action?.icone || Download
  // Une liste inconnue ou inaccessible n'est pas une liste vide confirmée.
  const etatNotifications = modeSignal !== 'personnage' && notificationsDisponibles === true
    ? (notifications > 0 ? ' eb-cadre--notifications' : ' eb-cadre--aucune-notification')
    : ''

  return (
    <div className={`eb-cadre${etatNotifications}${clignotement ? '' : ' eb-cadre--fixe'}`}>

      {/*  Le tissu. Même composant que la planche de Paie : c'est la carte des
          motifs (`culturalMotif.js`) qui décide, et elle renvoie le bogolan
          pour `/paie`. On ne peint donc aucun motif à la main ici. */}
      <PageCulturalBand pathname="/paie" placement="cadre" />

      <div className="eb-planche">
        {/* ═══ ÉTAGE DU HAUT ═══ */}
        <header className="eb-bandeau">
          <VoyantCloche domaine="heures" message={messageSignal} cible={cibleSignal} onConsulter={onConsulterSignal} mode={modeSignal} cleSignal={cleSignal} etat={notificationsDisponibles === true ? (notifications > 0 ? 'rouge' : 'vert') : 'neutre'} />
          <button
            type="button"
            className="eb-retour"
            onClick={revenir}
            title="Retour au tableau de bord"
            aria-label="Retour au tableau de bord"
          >
            <ArrowLeft size={17} aria-hidden="true" />
          </button>

          <span className="eb-marque">
            <EnCheckSearchTrigger size={44} />
          </span>

          <div className="eb-titre">
            {/*  ⚠️ LE SEUL h1 DE LA PAGE. L'ancien `PageHeader` en posait un
                autre, en blanc : deux titres de niveau 1 pour un écran, c'est
                deux fois l'annonce au lecteur d'écran. */}
            <h1>{titre}</h1>
            {/*  Le double feutre : une passe d'argile, une passe d'encre.
                Deux pseudo-éléments, zéro flou. */}
            <span className="eb-feutre" aria-hidden="true" />
          </div>

          <div className="eb-droite">
            {pays && (
              <div className="eb-pays" aria-label="Pays fiscal et devise">
                <span className="eb-pays-drapeau" aria-hidden="true">
                  <DrapeauPays code={pays} />
                </span>
                <span className="eb-pays-val">
                  {pays}
                  <span aria-hidden="true"> / </span>
                  {devise || 'Non définie'}
                </span>
              </div>
            )}

            {entreprise && (
              <div className="eb-entreprise">
                <span className="eb-entreprise-logo" aria-hidden="true">
                  <PastilleEntreprise entreprise={entreprise} taille={24} />
                </span>
                <span className="eb-entreprise-corps">
                  <span className="eb-eyebrow">Entreprise</span>
                  <strong>{entreprise.name || 'Aucune'}</strong>
                </span>
              </div>
            )}

            {action && (
              <button
                type="button"
                className="eb-action"
                onClick={action.onClick}
                disabled={action.desactive}
              >
                <Icone size={16} aria-hidden="true" />
                <span>{action.libelle}</span>
              </button>
            )}
          </div>
        </header>

        {/* ═══ ÉTAGE DU BAS ═══
            ⚠️ DEUX CHOSES ONT ÉTÉ RETIRÉES ICI LE 13/12/2026, SUR DEMANDE :
               le cartouche « Vue d'ensemble » et le bloc « Étape 1 sur 1 ·
               toutes les rubriques sont ici ». Tous deux étaient recopiés de
               Paie, où ils ont un sens : sept rubriques, donc une étape et une
               suite. Sur cet écran, il n'y a qu'une page — « 1 sur 1 » et
               « toutes les rubriques sont ici » ne disaient rien que la page
               ne dise déjà. Le cartouche répétait par ailleurs le mot du
               titre. Ce qui reste est ce qui apprend quelque chose : la
               période, et les modules réellement ouverts. */}
        {(detail || sous?.modules) && (
          <div className="eb-rubrique">
            {detail && <span className="eb-detail">{detail}</span>}

            {sous?.modules && (
              <div className="eb-etat">
                <span className="eb-eyebrow">Modules actifs</span>
                <span className="eb-badge" title="Modules ouverts pour cette entreprise">
                  <i aria-hidden="true" />
                  {sous.modules}
                </span>
              </div>
            )}
            {notificationsDisponibles === true && notifications > 0 && (
              <a className="eb-notifications" href="/dashboard">
                🔔 {notifications >= 50 ? 'Au moins 50 notifications' : `${notifications} notification${notifications > 1 ? 's' : ''}`} à lire
              </a>
            )}
            {notificationsDisponibles === true && notifications === 0 && (
              <span className="eb-annonce-lecteur" role="status">Aucune notification à lire</span>
            )}
            {notificationsDisponibles === false && (
              <span className="eb-notifications-indisponibles" role="status">Notifications indisponibles</span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
