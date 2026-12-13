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
 * @param {{avecTerme?: number, sansType?: number, total?: number}} [props.resume]
 *        ce que le parent a réellement lu : combien de contrats portent un
 *        terme, et combien de salariés n'ont AUCUN type — donc rien à lire.
 *        Sans lui, le bandeau dit seulement qu'il n'a rien à signaler, et
 *        c'est justement ce qui trompait.
 */
export default function BandeauEcheances({ lignes = null, portee = 'toutes', resume = null }) {
  //  Pas encore calculé : on ne dit RIEN. Un bandeau qui dirait « aucune
  //  échéance » avant d'avoir regardé serait un mensonge par défaut.
  if (!Array.isArray(lignes)) return null

  const urgentes = lignes.filter((l) => l.etat === 'passee' || l.etat === 'proche' || l.etat === 'inconnue')
  const affichees = portee === 'urgentes' ? urgentes : lignes

  if (affichees.length === 0) {
    /*  ⚠️ « RIEN À SIGNALER » N'EST PAS UNE INFORMATION — c'est un silence.
        La phrase disait ce que le produit n'a PAS trouvé. Un employeur y lit
        « tout va bien », alors qu'elle peut vouloir dire « personne n'a
        renseigné de date ». Les deux se ressemblent à l'écran et n'ont rien
        à voir.

        On dit donc ce qui EST vrai, et on nomme les deux raisons possibles.
        `resume` est fourni par le parent, qui a lu les fiches : il sait
        combien de contrats portent un terme, et combien n'en portent pas. */
    return (
      <section className="contrat-bandeau contrat-bandeau--calme" aria-label="Échéances des contrats">
        <p className="contrat-bandeau-vide">
          <CalendarClock size={15} aria-hidden="true" />
          <span>
            Rien à décider dans les cent vingt prochains jours
            {resume?.avecTerme > 0
              ? ` — ${resume.avecTerme} contrat${resume.avecTerme > 1 ? 's' : ''} `
                + `porte${resume.avecTerme > 1 ? 'nt' : ''} un terme, et aucun ne tombe dans cette fenêtre.`
              : ''}
          </span>
        </p>
        {resume && resume.sansType > 0 && (
          <p className="contrat-bandeau-nuance">
            {resume.sansType === 1
              ? '1 salarié n’a aucun type de contrat renseigné'
              : `${resume.sansType} salariés n’ont aucun type de contrat renseigné`}
            {' '}: pour {resume.sansType === 1 ? 'lui' : 'eux'}, il n’y a ni terme
            ni fin d’essai à calculer. Ce n’est pas « rien à prévoir », c’est
            « rien à lire » — un contrat verbal reste valable (CCT 2005, art. 7).
          </p>
        )}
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
              {/*  ⚠️ CE LIEN MENAIT À UNE PAGE SUPPRIMÉE (13/12/2026).
                  `/contrat/:id` n'existe plus : la route joker renvoyait ici à
                  l'accueil, sans explication. Le contrat s'ouvre désormais dans
                  le modal de la liste, sur le salarié concerné. */}
              <Link
                className="contrat-bandeau-lien"
                to={`/contrats?salarie=${encodeURIComponent(l.employeeId)}`}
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
