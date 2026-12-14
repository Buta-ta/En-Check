// src/components/BandeauNotifications.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 🔔 ROUND 198 — CE QUE L'ENTREPRISE VOIT EN ARRIVANT
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ UNE NOTIFICATION QU'ON N'AFFICHE PAS N'EST PAS UNE NOTIFICATION.
//   La table la garde, la preuve existe, mais si personne ne la voit, on a
//   seulement déplacé le silence : d'une messagerie non lue vers une base
//   jamais interrogée.
//
// ⚠️ ET ELLE NE SE FERME PAS TOUTE SEULE.
//   Pas de disparition au bout de dix secondes, pas de fermeture au clic
//   ailleurs. Une règle de paie changée sans accord se ferme parce qu'on l'a
//   lue, pas parce que le temps a passé.
//
// ⚠️ LA GRAVITÉ N'EST PAS UNE COULEUR DÉCORATIVE.
//   `critique` = une règle s'applique et vous ne l'avez pas acceptée. Ce n'est
//   pas la même chose qu'une information, et les afficher pareil apprendrait
//   à ne plus lire ni l'une ni l'autre.
// ═══════════════════════════════════════════════════════════════════════════

import { useMemo, useState } from 'react'
import { AlertTriangle, Bell, Check, Info } from 'lucide-react'
import EnSavoirPlusDoc from './EnSavoirPlusDoc'
import { AIDE } from '../data/aide'

const ICONE = {
  critique: AlertTriangle,
  attention: Bell,
  information: Info,
}

const MOT_DE_GRAVITE = {
  critique: 'à traiter',
  attention: 'à lire',
  information: 'information',
}

/**
 * @param {object} props
 * @param {Array} props.notifications  `{ id, type, titre, corps, gravite, creee_le }`
 * @param {(notification: object) => Promise<void>} [props.onMarquerLue]
 * @param {(notification: object) => void} [props.onOuvrir]
 * @param {boolean} [props.desactive]
 */
export default function BandeauNotifications({
  notifications = [],
  onMarquerLue = null,
  onOuvrir = null,
  desactive = false,
}) {
  const [enCours, setEnCours] = useState(null)
  const [ouvertes, setOuvertes] = useState(() => new Set())
  /*  ⚠️ UN ÉCHEC DE MARQUAGE DOIT SE VOIR.
      Il y avait ici un `try/finally` sans `catch` : quand la lecture échouait,
      la promesse rejetée remontait en rejet non géré (le test le signalait
      depuis le round 198) et, à l'écran, le bouton reprenait simplement son
      libellé — comme si le clic n'avait rien fait. Or c'est le pire cas :
      l'administrateur CROIT avoir lu, la notification reste non lue pour
      l'entreprise, et le superadministrateur voit « personne ne l'a lue ».
      On dit donc l'échec, à côté de la notification concernée. */
  const [echec, setEchec] = useState(null)

  /*  ⚠️ L'ORDRE EST CELUI DE LA GRAVITÉ, PAS CELUI DE LA DATE.
      Une règle imposée il y a trois jours compte plus qu'une information
      d'hier : trier par date mettrait la plus urgente en troisième position
      sur une liste de trois. */
  const triees = useMemo(() => {
    const rang = { critique: 0, attention: 1, information: 2 }
    return [...(Array.isArray(notifications) ? notifications : [])]
      .sort((a, b) => {
        const d = (rang[a.gravite] ?? 3) - (rang[b.gravite] ?? 3)
        if (d !== 0) return d
        return String(b.creee_le || '').localeCompare(String(a.creee_le || ''))
      })
  }, [notifications])

  if (triees.length === 0) return null

  const lire = async (n) => {
    if (!onMarquerLue || enCours) return
    setEnCours(n.id)
    setEchec(null)
    try {
      await onMarquerLue(n)
      setOuvertes((s) => {
        const copie = new Set(s)
        copie.delete(n.id)
        return copie
      })
    } catch (e) {
      /*  ⚠️ ON NE RETIRE PAS LA NOTIFICATION, ET ON NE LA DIT PAS LUE.
          Le retrait optimiste ferait disparaître une information qui n'est
          pas enregistrée. */
      setEchec({ id: n.id, motif: e?.message || 'enregistrement impossible' })
    } finally {
      setEnCours(null)
    }
  }

  const basculer = (n) => {
    setOuvertes((s) => {
      const copie = new Set(s)
      if (copie.has(n.id)) copie.delete(n.id)
      else copie.add(n.id)
      return copie
    })
    if (onOuvrir) onOuvrir(n)
  }

  return (
    <div className="ot-rules-section" role="region" aria-label="Notifications">
      <h3>
        {triees.length >= 50 ? 'Au moins 50' : triees.length} information{triees.length > 1 ? 's' : ''} à lire
      </h3>

      <ul className="ot-aide" style={{ listStyle: 'none', paddingLeft: 0 }}>
        {triees.map((n) => {
          const Icone = ICONE[n.gravite] || Info
          const ouverte = ouvertes.has(n.id)
          return (
            <li key={n.id} style={{ marginBottom: 10 }}>
              <p style={{ margin: 0 }}>
                <Icone size={14} aria-hidden="true" />{' '}
                <strong>{n.titre}</strong>{' '}
                <span>— {MOT_DE_GRAVITE[n.gravite] || 'information'}</span>
                {n.creee_le && (
                  <span> · {String(n.creee_le).slice(0, 10)}</span>
                )}
                {' '}
                <button
                  type="button"
                  className="contrat-action"
                  onClick={() => basculer(n)}
                  aria-expanded={ouverte}
                >
                  {ouverte ? 'Réduire' : 'Lire'}
                </button>
                {onMarquerLue && (
                  <>
                    {' '}
                    <button
                      type="button"
                      className="contrat-action"
                      disabled={desactive || enCours === n.id}
                      onClick={() => lire(n)}
                    >
                      <Check size={12} aria-hidden="true" />{' '}
                      {enCours === n.id ? 'Enregistrement…' : 'J’ai lu'}
                    </button>
                  </>
                )}
              </p>
              {echec?.id === n.id && (
                <p className="ot-aide" role="status" style={{ margin: '4px 0 0 18px' }}>
                  <AlertTriangle size={12} aria-hidden="true" />{' '}
                  La lecture n’a pas été enregistrée ({echec.motif}) : cette
                  notification reste à lire pour votre entreprise. Réessayez.
                </p>
              )}
              {ouverte && (
                <p style={{ margin: '4px 0 0 18px' }}>{n.corps}</p>
              )}
            </li>
          )
        })}
      </ul>

      {/*  ⚠️ ON EXPLIQUE CE QUE « J'AI LU » FAIT, ET À QUI.
          Une entreprise a plusieurs administrateurs : marquer lu pour soi ne
          prive pas les autres de l'information. Le dire évite qu'on hésite à
          cliquer, ou qu'on croie avoir « fermé » un sujet pour tout le monde. */}
      {/*  ⚠️ CETTE PHRASE RESTE VISIBLE, ET CE N'EST PAS DE LA PARESSE.
          Elle répond à l'hésitation qui précède le clic : « est-ce que je
          ferme le sujet pour tout le monde ? ». Une réponse qu'il faut déplier
          ne répond pas au moment où la question se pose.
          Ce qui rejoint la documentation, c'est le POURQUOI du décompte — la
          distinction « déposée / reçue » qui décide d'une relance. */}
      <div className="ot-aide">
        <p>« J’ai lu » est enregistré pour votre compte uniquement : vos autres
        administrateurs verront encore cette information.</p>
        <EnSavoirPlusDoc
          entree={AIDE.NOTIFICATIONS_LECTURE}
          quand="partiel"
          titre="Pourquoi cela compte pour votre entreprise"
          documentation={false}
        />
      </div>
    </div>
  )
}
