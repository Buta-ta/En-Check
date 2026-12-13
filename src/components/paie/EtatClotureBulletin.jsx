// src/components/paie/EtatClotureBulletin.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 187 — « CE BULLETIN EST-IL DÉFINITIF ? »
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ LE DÉFAUT QUE CE BADGE CORRIGE.
//
//    Un bulletin de juin calculé alors que la semaine du 29 juin court encore
//    n'est pas un solde : c'est un acompte sur une semaine inconnue. Rien ne le
//    disait. L'employeur croyait avoir payé juin ; le salarié aussi. Le mois
//    suivant, un « rappel » apparaissait sans explication, et passait pour une
//    erreur de calcul — ou pour un retard de paiement, ce que l'article 222
//    interdit justement.
//
// ⚠️ TROIS ÉTATS, ET ILS NE SE CONFONDENT PAS.
//
//    · `provisoire` — une semaine déborde : le total peut encore bouger ;
//    · `inconnu`    — le calcul n'a pas pu être fait : on ne prétend rien ;
//    · `complet`    — rien à dire, donc on n'affiche RIEN. Un badge « tout va
//                     bien » sur chaque bulletin est du bruit.

const COULEURS = {
  provisoire: { fond: 'rgba(180, 130, 20, 0.07)', bordure: 'rgba(180, 130, 20, 0.30)', texte: '#7c5a10' },
  inconnu: { fond: 'rgba(180, 130, 20, 0.12)', bordure: 'rgba(180, 130, 20, 0.40)', texte: '#7c5a10' },
}

export default function EtatClotureBulletin({ etatCloture = null, style = null }) {
  //  ⚠️ Un bulletin complet n'a rien à déclarer : pas de badge. Et un bulletin
  //     sans état (service plus ancien) ne doit pas être présenté comme complet
  //     — c'est le silence, pas une affirmation.
  if (!etatCloture || !etatCloture.etat || etatCloture.etat === 'complet') return null

  const provisoire = etatCloture.etat === 'provisoire'
  const couleurs = COULEURS[etatCloture.etat] || COULEURS.inconnu
  const semaines = Array.isArray(etatCloture.semainesEnAttente)
    ? etatCloture.semainesEnAttente
    : []

  return (
    <div
      data-testid="etat-cloture-bulletin"
      data-etat={etatCloture.etat}
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 8,
        padding: '10px 12px',
        marginTop: 10,
        borderRadius: 10,
        background: couleurs.fond,
        border: `1px solid ${couleurs.bordure}`,
        color: couleurs.texte,
        fontSize: 12,
        lineHeight: 1.45,
        ...(style || {}),
      }}
    >
      <span aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }}>⚠️</span>
      <span>
        <strong>
          {provisoire
            ? 'Bulletin provisoire — une semaine déborde sur le mois suivant'
            : 'État de clôture inconnu'}
        </strong>
        <br />
        {etatCloture.motif || 'Le produit ne peut pas dire si ce bulletin est définitif.'}
        {semaines.length > 0 && (
          <>
            <br />
            <span data-testid="semaines-en-attente">
              Semaine{semaines.length > 1 ? 's' : ''} à solder le mois prochain :{' '}
              {semaines.map((s) => `du ${s.lundi} au ${s.dimanche}`).join(' · ')}
            </span>
          </>
        )}
      </span>
    </div>
  )
}
