// src/components/TraceNotifications.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 🔔 ROUND 199 — CE QUE LE SUPERADMINISTRATEUR DOIT POUVOIR VÉRIFIER
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ POURQUOI CET ÉCRAN EXISTE.
//
//   Le round 198 a livré la notification : une ligne en base, une lecture par
//   administrateur, la gravité `critique` réservée à ce qui a changé sans
//   accord. Le superadministrateur pouvait donc DÉPOSER — mais pas SUIVRE.
//
//   Et une information qu'on dépose sans jamais vérifier qu'elle est arrivée
//   redevient, en pratique, le silence qu'on voulait rompre. Il continuerait à
//   appliquer des règles sans savoir si l'entreprise les a vues.
//
// ⚠️ ET LA QUESTION N'EST PAS « A-T-ELLE ÉTÉ DÉPOSÉE ? ».
//   C'est « A-T-ELLE ÉTÉ LUE PAR TOUS ? ». Une notification lue par un seul
//   administrateur a atteint quelqu'un, pas l'entreprise. C'est cette
//   distinction qui décide s'il faut relancer — et c'est la seule ligne de cet
//   écran qui change une décision.
//
// ⚠️ ON N'AFFICHE PAS LE CORPS ICI. On affiche le titre, la date, et le
//   décompte de lecture. Le détail a été lu par ceux à qui il était destiné ;
//   cet écran vérifie la DIFFUSION, pas le contenu.
// ═══════════════════════════════════════════════════════════════════════════

import { useMemo, useState } from 'react'
import { AlertTriangle, Bell, Check, Clock, Info } from 'lucide-react'
import EnSavoirPlusDoc from './EnSavoirPlusDoc'
import { AIDE } from '../data/aide'

const ICONE = { critique: AlertTriangle, attention: Bell, information: Info }

/** Les filtres, et ils répondent chacun à une question différente. */
export const FILTRE = Object.freeze({
  TOUTES: 'toutes',
  NON_LUES: 'non_lues',
  CRITIQUES: 'critiques',
})

export const LIBELLE_FILTRE = Object.freeze({
  [FILTRE.TOUTES]: 'Toutes',
  [FILTRE.NON_LUES]: 'Pas lues par tous',
  [FILTRE.CRITIQUES]: 'Critiques',
})

export function filtrerNotifications(notifications, filtre) {
  const liste = Array.isArray(notifications) ? notifications : []
  if (filtre === FILTRE.NON_LUES) return liste.filter((n) => n.lu_par_tous === false)
  if (filtre === FILTRE.CRITIQUES) return liste.filter((n) => n.gravite === 'critique')
  return liste
}

/**
 * Le libellé de lecture d'une notification.
 *
 * ⚠️ TROIS CAS, ET ILS NE SE DISENT PAS PAREIL :
 *   · personne ne l'a lue            → « personne ne l'a encore lue » ;
 *   · une partie l'a lue             → « lue par 1 administrateur sur 3 » ;
 *   · tout le monde l'a lue          → « lue par les 3 administrateurs ».
 *
 *   Écrire « lue » dans les deux premiers cas serait le défaut qu'on corrige
 *   depuis le round 198 : confondre « déposée » et « reçue ».
 */
export function libelleDeLecture(n) {
  const luePar = Number(n?.lue_par ?? 0)
  const total = Number(n?.administrateurs ?? 0)

  if (total <= 0) {
    return { texte: 'Aucun administrateur actif autorisé à lire dans cette entreprise', ton: 'attention' }
  }
  if (luePar <= 0) {
    return { texte: 'Personne ne l’a encore lue', ton: 'attention' }
  }
  if (n?.lu_par_tous === true || luePar >= total) {
    return {
      texte: `Lue par les ${total} administrateur${total > 1 ? 's' : ''}`,
      ton: 'normal',
    }
  }
  return {
    texte: `Lue par ${luePar} administrateur${luePar > 1 ? 's' : ''} sur ${total}`,
    ton: 'attention',
  }
}

/**
 * @param {object} props
 * @param {Array} props.notifications
 * @param {boolean} [props.estSuperAdmin]  ⚠️ l'écran n'a de sens que pour lui
 * @param {string} [props.erreur]
 */
export default function TraceNotifications({
  notifications = [],
  estSuperAdmin = false,
  erreur = null,
}) {
  const [filtre, setFiltre] = useState(FILTRE.TOUTES)

  const affichees = useMemo(
    () => filtrerNotifications(notifications, filtre),
    [notifications, filtre],
  )

  /*  ⚠️ UN ADMINISTRATEUR D'ENTREPRISE NE DOIT PAS VOIR CET ÉCRAN.
      La base le lui refuserait (la fonction rend zéro ligne), mais un écran
      vide sans explication se lit comme une panne. On dit pourquoi. */
  if (!estSuperAdmin) {
    return (
      <div className="ot-rules-section">
        <h3>Trace des notifications</h3>
        <p className="ot-aide">
          <Info size={13} aria-hidden="true" /> Cet écran est réservé au
          superadministrateur : il montre ce que chaque entreprise a reçu et qui
          l’a lu.
        </p>
      </div>
    )
  }

  if (erreur) {
    return (
      <div className="ot-rules-section">
        <h3>Trace des notifications</h3>
        <p className="ot-aide" role="status">
          <AlertTriangle size={13} aria-hidden="true" /> La trace n’a pas pu être
          lue ({erreur}). Elle n’est pas vide pour autant : c’est la lecture qui a
          échoué.
        </p>
      </div>
    )
  }

  const nonLues = (Array.isArray(notifications) ? notifications : [])
    .filter((n) => n.lu_par_tous === false).length

  return (
    <div className="ot-rules-section">
      <h3>Trace des notifications</h3>

      {/*  ⚠️ LE RÉSUMÉ DIT LA CHOSE UTILE, PAS LE TOTAL.
          « 12 notifications » n'apprend rien ; « 3 n'ont pas atteint tous leurs
          destinataires » désigne un travail à faire. */}
      <p className="ot-aide">
        {notifications.length === 0
          ? 'Aucune notification déposée pour l’instant.'
          : `${notifications.length} notification${notifications.length > 1 ? 's' : ''} déposée${notifications.length > 1 ? 's' : ''}`
            + (nonLues > 0
              ? `, dont ${nonLues} n’${nonLues > 1 ? 'ont' : 'a'} pas atteint tous ses destinataires.`
              : ', toutes lues par l’ensemble de leurs destinataires.')}
      </p>

      <p className="ot-aide">
        {Object.values(FILTRE).map((f) => (
          <button
            key={f}
            type="button"
            className="contrat-action"
            aria-pressed={filtre === f}
            onClick={() => setFiltre(f)}
          >
            {LIBELLE_FILTRE[f]}
          </button>
        ))}
      </p>

      {affichees.length === 0 ? (
        <p className="ot-aide">
          {notifications.length === 0
            ? ''
            : 'Aucune notification ne correspond à ce filtre.'}
        </p>
      ) : (
        <ul className="ot-aide" style={{ listStyle: 'none', paddingLeft: 0 }}>
          {affichees.map((n) => {
            const Icone = ICONE[n.gravite] || Info
            const lecture = libelleDeLecture(n)
            return (
              <li key={n.id} style={{ marginBottom: 8 }}>
                <Icone size={13} aria-hidden="true" />{' '}
                <strong>{n.titre}</strong>
                {n.entreprise_nom ? ` — ${n.entreprise_nom}` : ''}
                {n.creee_le ? ` · ${String(n.creee_le).slice(0, 10)}` : ''}
                {' · '}
                {lecture.ton === 'normal'
                  ? <Check size={12} aria-hidden="true" />
                  : <Clock size={12} aria-hidden="true" />}{' '}
                <em>{lecture.texte}</em>
              </li>
            )
          })}
        </ul>
      )}

      {/*  ⚠️ ON EXPLIQUE CE QUE LE DÉCOMPTE COMPTE VRAIMENT.
          Il ne compte pas les lectures individuelles : il compte les
          administrateurs ACTIFS de l'entreprise. Un administrateur désactivé
          ne doit pas empêcher une notification d'être « lue par tous ». */}
      {/*  ⚠️ CE PARAGRAPHE RESTE VISIBLE, ET J'AVAIS TORT DE VOULOIR LE PLIER.
          Je l'avais classé « méthode » : qui compte-t-on dans le décompte ?
          Un test a dit non, et il a raison. Ce n'est pas une explication du
          produit, c'est la CORRECTION D'UN PIÈGE DE LECTURE : un
          superadministrateur qui ignore que le décompte exclut les comptes
          désactivés peut lire « 2 sur 2 » et croire l'entreprise prévenue
          alors qu'un administrateur actif n'a rien vu.
          Une phrase qui empêche une mauvaise décision ne se déplie pas. */}
      <p className="ot-aide">
        Le décompte porte sur les administrateurs actifs de l’entreprise autorisés à
        lire ces notifications. Les comptes désactivés et les rôles personnalisés
        non autorisés ne sont pas comptés.{' '}
        <EnSavoirPlusDoc
          entree={AIDE.NOTIFICATIONS_LECTURE}
          quand="partiel"
          titre="Ce que « reçue » veut dire ici"
          documentation={false}
        />
      </p>
    </div>
  )
}
