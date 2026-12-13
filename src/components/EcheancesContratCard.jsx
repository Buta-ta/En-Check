// src/components/EcheancesContratCard.jsx
// ═══════════════════════════════════════════════════════════════════════════
// ⏰ ROUGE 6 — L'ÉCHÉANCE QU'ON N'AURAIT PAS VUE
// ═══════════════════════════════════════════════════════════════════════════
//
// CE QUE CETTE CARTE REND
//   Le terme d'un CDD et la fin d'un essai, quand ils existent, avec le nombre
//   de jours et un état en MOTS : « passée », « dans N jours », « fixée au ».
//
// ⚠️ ELLE EST MUETTE QUAND IL N'Y A RIEN À DIRE — un CDI confirmé, sans essai.
//    Mais elle n'est PAS muette quand la donnée manque : un CDD sans terme ou
//    un essai sans date d'embauche produisent une ligne « inconnue » qui dit
//    quoi renseigner. Le silence ne doit jamais ressembler à « tout va bien ».
//
// ⚠️ ELLE NE DIT JAMAIS QU'IL FAUT ROMPRE, RENOUVELER OU CONFIRMER.
//    C'est une décision d'employeur, pas une règle de droit. La carte donne la
//    date ; elle ne donne pas l'ordre.
//
// ⚠️ LES COULEURS DOUBLENT LE MOT, ELLES NE LE REMPLACENT PAS (D-009).
//    Un lecteur daltonien, ou une capture en noir et blanc, doit pouvoir lire
//    l'état sans la teinte : il est écrit dans le texte.
// ═══════════════════════════════════════════════════════════════════════════

import { AlertTriangle, CalendarClock, CheckCircle2 } from 'lucide-react'

const ETATS = {
  passee: { libelle: 'Passée', icone: AlertTriangle, ton: 'manque' },
  proche: { libelle: 'Proche', icone: CalendarClock, ton: 'attention' },
  a_venir: { libelle: 'À venir', icone: CalendarClock, ton: 'ok' },
  inconnue: { libelle: 'Non calculable', icone: AlertTriangle, ton: 'manque' },
}

export default function EcheancesContratCard({ echeances = [], aSignaler = false }) {
  //  Rien à signaler : pas de carte. C'est le cas d'un CDI sans essai.
  if (!aSignaler || (echeances || []).length === 0) return null

  //  Le plus urgent d'abord : une échéance passée, puis une proche, puis une
  //  inconnue (elle demande une saisie, pas une décision), puis le reste.
  const ordre = { passee: 0, proche: 1, inconnue: 2, a_venir: 3 }
  const triees = [...echeances].sort(
    (a, b) => (ordre[a.etat] ?? 9) - (ordre[b.etat] ?? 9),
  )

  return (
    <section className="e360-carte" aria-label="Échéances du contrat">
      <h3 className="e360-carte-titre">
        Échéances du contrat
        {triees.some((e) => e.etat === 'proche' || e.etat === 'passee') && (
          <span className="e360-alerte-hebdo-compte">
            {triees.filter((e) => e.etat === 'proche' || e.etat === 'passee').length}
          </span>
        )}
      </h3>

      <ul className="e360-liste e360-echeances">
        {triees.map((e, i) => {
          const etat = ETATS[e.etat] || ETATS.inconnue
          const Icone = e.etat === 'a_venir' ? CheckCircle2 : etat.icone
          return (
            <li key={`${e.genre}-${i}`} data-ton={etat.ton}>
              <span className="e360-liste-icone">
                <Icone size={14} aria-hidden="true" />
              </span>
              <span className="e360-liste-val">
                {/*  ⚠️ L'ÉTAT EN MOTS, AVANT LA PHRASE.
                    Une pastille de couleur seule ne dirait rien à l'impression. */}
                <strong>{e.libelle}</strong>
                {' — '}
                <span className="e360-echeance-etat">{etat.libelle}</span>
                <span className="e360-echeance-texte">{e.texte}</span>
                {e.article && (
                  <span className="e360-echeance-article">{e.article}</span>
                )}
              </span>
            </li>
          )
        })}
      </ul>

      {/*  ⚠️ LA PHRASE QUI EMPÊCHE DE LIRE UN ORDRE DANS LA CARTE. */}
      <p className="e360-alerte-hebdo-note">
        Ces dates sont des faits, pas des consignes : renouveler, requalifier
        ou confirmer reste votre décision.
      </p>
    </section>
  )
}
