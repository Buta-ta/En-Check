// src/components/BandeauEcheances.jsx
// ═══════════════════════════════════════════════════════════════════════════
// ⏰ ROUGE 6 — LE BANDEAU QUI RASSEMBLE CE QUI VA TOMBER
// ═══════════════════════════════════════════════════════════════════════════
//
// POURQUOI UN BANDEAU ET PAS SEULEMENT LA CARTE DE LA FICHE 360
//   La fiche 360 répond à « ce salarié » ; elle ne répond pas à « qui, dans
//   l'entreprise, arrive au terme ce mois-ci ? ». Un employeur qui gère vingt
//   CDD ne va pas ouvrir vingt fiches pour le savoir. Le bandeau donne la
//   liste, dans l'ordre où les décisions se prennent.
//
// ⚠️ LES TROIS SILENCES DU BANDEAU, ET CE QU'ILS VEULENT DIRE
//   · `null` (pas de tableau)      → le parent n'a pas encore calculé : le
//     bandeau ne s'affiche pas, il ne dit pas « rien à signaler ».
//   · tableau VIDE                 → le calcul a eu lieu, et il n'y a
//     réellement rien. Le bandeau s'affiche avec une phrase, pas une carte
//     vide : un parent peut avoir oublié de calculer, et « aucune ligne » se
//     lirait pareil.
//   · lignes présentes             → on les montre, la plus urgente d'abord.
//
// ⚠️ AUCUN ORDRE. Le bandeau nomme des dates ; il ne dit pas quoi faire.
// ═══════════════════════════════════════════════════════════════════════════

import { Link } from 'react-router-dom'
import { AlertTriangle, CalendarClock, ArrowRight } from 'lucide-react'

const TON = { passee: 'manque', proche: 'attention', inconnue: 'manque', a_venir: 'ok' }

/**
 * @param {object} props
 * @param {Array|null} props.lignes
 *        `[{ employeeId, nom, genre, libelle, etat, joursRestants, texte }]`
 * @param {'toutes'|'urgentes'} [props.portee]  filtre appliqué par le parent
 */
export default function BandeauEcheances({ lignes = null, portee = 'toutes' }) {
  //  Pas encore calculé : on ne dit RIEN. Un bandeau qui dirait « aucune
  //  échéance » avant d'avoir regardé serait un mensonge par défaut.
  if (!Array.isArray(lignes)) return null

  const urgentes = lignes.filter((l) => l.etat === 'passee' || l.etat === 'proche' || l.etat === 'inconnue')
  const affichees = portee === 'urgentes' ? urgentes : lignes

  if (affichees.length === 0) {
    return (
      <section className="contrat-bandeau" aria-label="Échéances des contrats">
        <p className="contrat-bandeau-vide">
          <CalendarClock size={15} aria-hidden="true" />
          <span>
            Aucune échéance à signaler sur les contrats lus : aucun terme de CDD
            ni fin d’essai dans les cent vingt prochains jours.
          </span>
        </p>
      </section>
    )
  }

  return (
    <section className="contrat-bandeau" aria-label="Échéances des contrats">
      <header className="contrat-bandeau-entete">
        <h2 className="contrat-bandeau-titre">
          Échéances proches
          <span className="contrat-bandeau-compte">{urgentes.length}</span>
        </h2>
        <p className="contrat-bandeau-aide">
          Le terme d’un CDD et la fin d’un essai, quand ils tombent dans les
          cent vingt prochains jours ou sont déjà passés.
        </p>
      </header>

      <ul className="contrat-bandeau-liste">
        {affichees.map((l, i) => {
          const ton = TON[l.etat] || 'ok'
          const Icone = l.etat === 'a_venir' ? CalendarClock : AlertTriangle
          return (
            <li key={`${l.employeeId}-${l.genre}-${i}`} data-ton={ton}>
              <span className="contrat-bandeau-icone">
                <Icone size={14} aria-hidden="true" />
              </span>
              <div className="contrat-bandeau-corps">
                {/*  ⚠️ L'ÉTAT EN MOTS, TOUJOURS. La teinte ne fait que
                    souligner ; une impression en noir et blanc doit rester
                    lisible. */}
                <p className="contrat-bandeau-ligne">
                  <strong>{l.nom}</strong>
                  {' — '}
                  {l.libelle}
                  {' · '}
                  <span className="contrat-bandeau-etat">
                    {l.etat === 'passee' ? 'passée'
                      : l.etat === 'proche' ? 'proche'
                        : l.etat === 'inconnue' ? 'non calculable'
                          : 'à venir'}
                  </span>
                </p>
                <p className="contrat-bandeau-texte">{l.texte}</p>
              </div>
              <Link
                className="contrat-bandeau-lien"
                to={`/contrat/${l.employeeId}`}
                aria-label={`Voir le contrat de ${l.nom}`}
              >
                Voir <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
