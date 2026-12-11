import { useMemo } from 'react'
import { AlertTriangle, Check, ShieldQuestion } from 'lucide-react'
import { fichePays } from '../data/pays'
import { couverturePays } from '../lib/moteurObligations'
import './CouverturePays.css'

/**
 * CE QUE LE PRODUIT SAIT FAIRE POUR CE PAYS — ET CE QU'IL NE SAIT PAS.
 *
 * ⚠️ POURQUOI CE PANNEAU EXISTE.
 *
 *    `couverturePays()` était écrite, testée, et affichée nulle part. Le
 *    produit savait donc, en interne, que le Bénin couvre 12 domaines sur 13
 *    et que le Congo n'en couvre aucun — et l'utilisateur, lui, voyait des
 *    écrans qui avaient l'air de fonctionner.
 *
 * ⚠️ C'EST LE PANNEAU LE PLUS UTILE DU PRODUIT, ET LE PLUS INCONFORTABLE.
 *
 *    Il dit à un dirigeant congolais que RIEN n'est vérifié chez lui. Ce n'est
 *    pas une panne : c'est une absence de texte lu, et le produit refuse de
 *    faire semblant. Le cacher reviendrait à laisser croire qu'un calcul est
 *    fondé alors qu'il ne l'est pas.
 *
 * @param {string} pays  code du pays de l'entreprise
 */
export default function CouverturePays({ pays }) {
  const couverture = useMemo(() => {
    if (!pays) return null
    const fiche = fichePays(pays)
    if (!fiche) return null
    //  ⚠️ Le résolveur reçoit (pays, clé) — l'ordre compte : `source()` prend
    //     (clé, code). Les inverser rend zéro source partout et fait croire
    //     qu'aucun pays n'est couvert.
    const resolv = (code, cle) =>
      (fichePays(code)?.sources || []).find((s) => s.cle === cle) || null
    return couverturePays(fiche, resolv)
  }, [pays])

  if (!pays) {
    return (
      <section className="couverture couverture--neutre">
        <ShieldQuestion size={18} />
        <div>
          <strong>Pays de l’entreprise inconnu</strong>
          <p>
            Sans pays, le produit ne peut rien vérifier. Renseignez-le : c’est
            lui qui décide quelles règles s’appliquent.
          </p>
        </div>
      </section>
    )
  }

  if (!couverture) {
    return (
      <section className="couverture couverture--alerte">
        <AlertTriangle size={18} />
        <div>
          <strong>Aucune fiche pour « {pays} »</strong>
          <p>
            Ce pays n’a pas de fiche juridique dans le produit. Aucune règle
            n’est vérifiée, aucun calcul n’est fondé — et le produit ne
            l’inventera pas.
          </p>
        </div>
      </section>
    )
  }

  const { totaux, detail, domaines_manquants: manquants, verdict } = couverture
  const complet = totaux.utilisables === totaux.obligations && totaux.obligations > 0
  const partiel = totaux.utilisables > 0 && !complet
  const ton = complet ? 'ok' : partiel ? 'partiel' : 'alerte'

  return (
    <section className={`couverture couverture--${ton}`}>
      <div className="couverture__entete">
        {complet ? <Check size={18} /> : <AlertTriangle size={18} />}
        <div>
          <strong>
            {couverture.nom || pays} — {totaux.utilisables} domaine
            {totaux.utilisables > 1 ? 's' : ''} sur {totaux.obligations} vérifié
            {totaux.utilisables > 1 ? 's' : ''}
          </strong>
          <p className="couverture__verdict">{verdict}</p>
        </div>
      </div>

      {/*  ⚠️ Les domaines NON utilisables sont nommés un par un. Un « 12/13 »
           sans la liste laisse croire que le trou est mineur ; ici on sait
           lequel, et pourquoi. */}
      {totaux.utilisables < totaux.obligations && (
        <details className="couverture__detail">
          <summary>Voir ce qui n’est pas vérifié</summary>
          <ul>
            {detail
              .filter((d) => !d.utilisable)
              .map((d) => (
                <li key={d.domaine}>
                  <strong>{d.libelle}</strong> — {d.motif}
                </li>
              ))}
          </ul>
        </details>
      )}

      {manquants?.length > 0 && (
        <p className="couverture__manquants">
          Domaines entièrement absents de la fiche : {manquants.join(', ')}.
        </p>
      )}
    </section>
  )
}
