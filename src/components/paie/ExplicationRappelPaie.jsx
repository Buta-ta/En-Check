// src/components/paie/ExplicationRappelPaie.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 187 — L'ÉCRAN QUI EXPLIQUE LE RAPPEL
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ À QUOI SERT CET ÉCRAN, ET POURQUOI UNE LIGNE DE BULLETIN NE SUFFIT PAS.
//
//    Un bulletin qui porte « Rappel heures sup — semaine du 29/06 : 12 400 F »
//    ne répond pas à la question que l'employeur ET le salarié vont poser :
//    « pourquoi je paie encore quelque chose sur juin ? ».
//
//    Sans cette réponse, le rappel ressemble à une erreur de calcul, ou pire,
//    à un paiement en retard — ce que l'article 222 interdit. L'écran doit
//    montrer la mécanique : ce qui a été payé, ce que la semaine a produit, et
//    la soustraction qui donne le solde.
//
// ⚠️ LA MENTION « INTERPRÉTATION » EST OBLIGATOIRE ICI.
//
//    Le fondateur l'a exigée. Ce n'est pas une précaution de style : les
//    articles 147 et 222 ne peuvent pas être satisfaits ensemble sur une
//    semaine à cheval, et le produit a choisi. Il doit dire qu'il a choisi.

import { INTERPRETATION, calculerRappel } from '../../lib/rappelCloturePaie'

const formatHeures = (valeur) => {
  const n = Number(valeur)
  if (!Number.isFinite(n)) return '—'
  const signe = n < 0 ? '−' : ''
  const abs = Math.abs(n)
  const h = Math.floor(abs)
  const m = Math.round((abs - h) * 60)
  return `${signe}${h} h ${String(m).padStart(2, '0')}`
}

export default function ExplicationRappelPaie({ rappel = null, style = null }) {
  //  ⚠️ Pas de rappel : on ne rend RIEN. Un cadre « aucun rappel cette
  //     période » sur chaque bulletin apprendrait à ne plus le lire.
  if (!rappel) return null

  const difference = Number(rappel.difference)
  const aUnEcart = Number.isFinite(difference) && difference !== 0

  //  ⚠️ Si le service nous a déjà livré le calcul complet, on l'utilise ; sinon
  //     on le refait depuis la semaine, pour que l'écran ne dépende pas de la
  //     forme exacte du rappel qu'on lui passe.
  const detail = rappel.nature && rappel.heuresSuppComplete !== undefined
    ? rappel
    : calculerRappel({
      semaine: {
        lundi: rappel.semaineDu,
        dimanche: rappel.semaineAu,
        heuresSuppComplete: rappel.heuresSuppComplete,
      },
      dejaPaye: rappel.dejaPaye,
    }) || rappel

  const complete = Number(detail.heuresSuppComplete)
  const dejaPaye = Number(detail.dejaPaye)
  const solde = Number(detail.difference)

  const lignes = [
    ['Ce que la semaine entière a produit', formatHeures(complete),
      `semaine du ${detail.semaineDu || '—'} au ${detail.semaineAu || '—'}`],
    ['Déjà payé sur le bulletin précédent', formatHeures(dejaPaye),
      'au titre du provisoire du mois précédent'],
    ['Solde à verser sur ce bulletin', formatHeures(solde),
      aUnEcart ? null : 'rien à régulariser'],
  ]

  return (
    <section
      data-testid="explication-rappel-paie"
      data-nature={detail.nature || 'solde'}
      style={{
        border: '1px solid #cbd5e1',
        borderRadius: '8px',
        padding: '14px 16px',
        margin: '12px 0',
        background: '#f8fafc',
        fontSize: '13px',
        lineHeight: 1.55,
        ...(style || {}),
      }}
    >
      <h4 style={{ margin: '0 0 8px', fontSize: '14px' }}>
        Heures supplémentaires d’une semaine à cheval sur deux mois
      </h4>

      <table style={{ borderCollapse: 'collapse', width: '100%', margin: '8px 0' }}>
        <tbody>
          {lignes.map(([libelle, valeur, precision]) => (
            <tr key={libelle} data-testid="ligne-rappel">
              <td style={{ padding: '4px 8px 4px 0', verticalAlign: 'top' }}>
                {libelle}
                {precision && (
                  <span style={{ display: 'block', color: '#64748b', fontSize: '11px' }}>
                    {precision}
                  </span>
                )}
              </td>
              <td
                data-testid={`valeur-${libelle.split(' ')[0].toLowerCase()}`}
                style={{ padding: '4px 0', textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}
              >
                {valeur}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {detail.nature === 'retenue' && (
        <p data-testid="mention-retenue" style={{ margin: '8px 0', color: '#b91c1c' }}>
          ⚠️ Le provisoire du mois précédent a payé <strong>plus</strong> que ce
          que la semaine justifie. La différence est reprise sur ce bulletin, et
          non versée : c’est une retenue, pas un rappel.
        </p>
      )}

      {!aUnEcart && (
        <p data-testid="mention-solde-nul" style={{ margin: '8px 0', color: '#475569' }}>
          La semaine a été entièrement payée le mois précédent : aucune
          régularisation n’est due.
        </p>
      )}

      {/*  ⚠️ LA MENTION EXIGÉE PAR LE FONDATEUR. Elle est en clair, dans le
             corps de l'écran — pas dans une infobulle qu'on n'ouvre jamais. */}
      <p
        data-testid="mention-interpretation"
        style={{ margin: '8px 0 0', fontSize: '11px', color: '#64748b', fontStyle: 'italic' }}
      >
        {INTERPRETATION}
      </p>
    </section>
  )
}
