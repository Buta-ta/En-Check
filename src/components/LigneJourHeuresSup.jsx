// ═══════════════════════════════════════════════════════════════════════════
//  🗓️ UNE LIGNE PAR JOUR — quatre chiffres, deux signes, aucun paragraphe
//
//  ⚠️ LE DÉFAUT QUE CE COMPOSANT FERME (13/12/2026).
//
//     La liste des jours répétait, sur CHAQUE journée, deux phrases qui ne
//     parlent pas de la journée :
//
//        « Semaine du 07/12 au 13/12 · 66 h 46 travaillées — semaine
//          incomplète : 5 jours chargés sur 7. »                      (27 mots)
//        « Seuil de 8 h appliqué — Horaires personnalisés incomplets :
//          … Renseignez le début et la fin de journée. »               (34 mots)
//
//     Mesuré sur les cinq jours collés par le responsable : 351 mots, dont
//     244 (70 %) sont ces deux phrases recopiées. Elles parlent de la SEMAINE
//     et de l'ENTREPRISE, pas du jour : leur place est dans une bande, une
//     seule fois.
//
//  ⚠️ LE PRINCIPE : UN FAIT, UN ENDROIT.
//     La semaine  → la bande au-dessus (`BandeSemaine`).
//     Les horaires incomplets → un avertissement, une fois, avec le lien.
//     Le calcul d'un jour → l'horloge ⏱️ de SA ligne.
//     La règle de droit → la balance ⚖️, même en l’absence d’alerte.
//
//  ⚠️ CE QUI RESTE EN CLAIR, ET NE PASSE PAS DERRIÈRE UN SIGNE.
//     « Plafond dépassé ». Un pictogramme ne dit pas qu'une journée est hors
//     cadre légal — et la charte (C7) interdit de porter un état par la seule
//     couleur. Le mot reste ; la balance explique.
// ═══════════════════════════════════════════════════════════════════════════

import { ArrowRight } from 'lucide-react'
import { Horloge } from './MarqueurCalcul'
import { Balance } from './MarqueurDroit'
import ControleTravailNuit from './ControleTravailNuit'
import './LigneJour.css'

/**  « 2026-12-07 » → « 07/12/2026 ». Les bornes d'une semaine se lisent en
 *  français, pas en ISO : la bande les écrit telles qu'un bulletin les porte. */
export function jourCourt(iso) {
  if (!iso) return '—'
  const [a, m, j] = String(iso).slice(0, 10).split('-')
  return j && m && a ? `${j}/${m}/${a}` : '—'
}

/** Affiche les secondes quand elles existent, pour ne pas fausser les sommes. */
export function hhmm(secondes) {
  const total = Math.max(0, Math.round(Number(secondes) || 0))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  if (total === 0) return '—'
  const s = total % 60
  return `${h} h ${String(m).padStart(2, '0')}${s ? ` min ${String(s).padStart(2, '0')} s` : ''}`
}

export default function LigneJourHeuresSup({
  jour,
  onCalcul,
  onDroit,
  analyseTravailNuit,
  employe,
}) {
  const o = jour.overtime || {}
  const depasse = Boolean(o.depassementPlafond)
  const sup = Number(o.overtimeSeconds) || 0
  const majore = Number(o.overtimeMajorSeconds) || 0
  const calculAverifier = o.refus === true

  return (
    <article className={`lj${depasse ? ' lj--hors-cadre' : ''}`}>
      <h3 className="lj-date">
        {/*  ⚠️ LA MÊME ÉCRITURE QUE LA BANDE. Le champ arrive en ISO
            (« 2026-12-07 ») ; une liste qui écrit « 07/12/2026 » en haut et
            « 2026-12-07 » en dessous oblige à convertir de tête. */}
        {jourCourt(jour.dateStr)}
        {jour.isHoliday && (
          <span className="lj-ferie"> · {jour.holidayName || 'Jour férié'}</span>
        )}
      </h3>

      <dl className="lj-chiffres">
        <div>
          <dt>Travaillé</dt>
          <dd>{hhmm(jour.totalSecondes)}</dd>
        </div>
        <div>
          <dt>Seuil</dt>
          <dd>{calculAverifier ? 'À vérifier' : hhmm(o.contractualSeconds)}</dd>
        </div>
        <div>
          <dt>Sup. · {calculAverifier ? 'à vérifier' : o.rateApplied == null ? 'taux inconnu' : `${o.rateApplied} %`}</dt>
          <dd>{calculAverifier ? 'À vérifier' : sup ? hhmm(sup) : '—'}</dd>
        </div>
        <div>
          <dt>Majoré · {calculAverifier ? 'à vérifier' : o.rateMajorApplied == null ? 'taux inconnu' : `${o.rateMajorApplied} %`}</dt>
          <dd>{calculAverifier ? 'À vérifier' : majore ? hhmm(majore) : '—'}</dd>
        </div>
      </dl>

      {/*  ⚠️ LE MOT RESTE. Le droit applicable à une infraction ne se met pas
          derrière un pictogramme : on doit pouvoir lire « hors cadre » sans
          cliquer. La balance explique POURQUOI. */}
      {depasse && (
        <p className="lj-alerte">
          <strong>Plafond dépassé</strong>
        </p>
      )}

      <div className="lj-signes">
        {/*  ⏱️ Toujours là : chaque jour a un calcul à expliquer. */}
        <button
          type="button"
          className="lj-signe"
          onClick={() => onCalcul(jour)}
          aria-label={`Comment le ${jourCourt(jour.dateStr)} est calculé`}
          aria-haspopup="dialog"
        >
          <Horloge taille={15} epaisseur={2} />
        </button>

        {/* La règle existe aussi quand le plafond n'est pas dépassé. */}
        <button
          type="button"
          className="lj-signe lj-signe--droit"
          onClick={() => onDroit(jour)}
          aria-label={`La règle de droit applicable au ${jourCourt(jour.dateStr)}`}
          aria-haspopup="dialog"
        >
          <Balance taille={15} epaisseur={2} />
        </button>
        <ControleTravailNuit employe={employe} date={jour.dateStr} analyse={analyseTravailNuit} ferie={jour.isHoliday} compact className="lj-signe" />
      </div>
    </article>
  )
}

/**
 * La bande de la semaine — UNE fois, au-dessus de la liste.
 *
 * ⚠️ Elle ne dépend pas du jour : c'est justement pour cela qu'elle n'a rien à
 * faire dans chaque ligne. Ce qu'elle dit est vrai pour les cinq.
 */
export function BandeSemaine({ cumul, onOuvrir }) {
  if (!cumul) return null
  return (
    <div className="lj-bande">
      <div className="lj-bande-corps">
        <span className="lj-bande-titre">
          Semaine du {jourCourt(cumul.debut)} au {jourCourt(cumul.fin)}
        </span>
        <strong className="lj-bande-total">{hhmm(cumul.cumulSemaine)}</strong>
        <span className="lj-bande-note">
          {cumul.partiel
            ? `semaine incomplète · ${cumul.joursFournis} jour${cumul.joursFournis > 1 ? 's' : ''} couvert${cumul.joursFournis > 1 ? 's' : ''} sur 7`
            : '7 jours couverts · pointages clôturés'}
        </span>
      </div>
      {/*  ⚠️ La mention « le décompte porte sur la semaine entière en paie »
          n'est PAS supprimée : elle devient ce qu'elle a toujours été — une
          explication de la règle, donc derrière la balance du décompte. */}
      <button type="button" className="lj-bande-lien" onClick={onOuvrir}>
        Voir la semaine de cet employé
        <ArrowRight size={14} aria-hidden="true" />
      </button>
    </div>
  )
}
