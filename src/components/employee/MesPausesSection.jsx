// ═══════════════════════════════════════════════════════════════════════════
// 🕒 SECTION « MES PAUSES » — espace employé
//
// Ce que l'employé voit de ses pauses : quand, combien de temps, et si elle
// est encore en cours. Pas la cause de la fermeture — décision du fondateur.
//
// Elle est volontairement discrète : elle se glisse sous les heures
// supplémentaires sans changer la page. Si elle échoue à charger, elle
// n'affiche rien et ne casse pas l'écran.
// ═══════════════════════════════════════════════════════════════════════════
import { useEffect, useState } from 'react'
import { Coffee, Clock } from 'lucide-react'
import {
  chargerMesPauses,
  presenterMesPauses,
  totalMinutes,
  dureeLisible,
} from '../../services/mesPausesService'

function formaterJour (iso) {
  if (!iso) return '—'
  try {
    return new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    })
  } catch {
    return iso
  }
}

export default function MesPausesSection ({ fuseau }) {
  const [lignes, setLignes] = useState([])
  const [charge, setCharge] = useState(false)

  useEffect(() => {
    let vivant = true
    chargerMesPauses().then(({ pauses }) => {
      if (!vivant) return
      setLignes(presenterMesPauses(pauses, { fuseau }))
      setCharge(true)
    })
    return () => { vivant = false }
  }, [fuseau])

  //  Rien tant qu'on n'a pas de quoi parler : pas de cadre vide, pas de
  //  « chargement… » qui clignote sous une page déjà chargée.
  if (!charge || lignes.length === 0) return null

  const total = totalMinutes(lignes.map((l) => ({ ...l, ouverte: l.ouverte })))
  const enCours = lignes.filter((l) => l.ouverte).length

  return (
    <section className="eh-pauses" aria-label="Mes pauses">
      <div className="eh-pauses-titre"><Coffee size={18} aria-hidden="true" /><h2>Mes pauses</h2></div>
      <p className="eh-pauses-sous-titre">{lignes.length} pause{lignes.length > 1 ? 's' : ''} enregistrée{lignes.length > 1 ? 's' : ''}{total > 0 ? ` · ${dureeLisible(total)} au total` : ''}{enCours > 0 ? ` · ${enCours} en cours` : ''}</p>
      <div className="eh-pauses-table-conteneur" tabIndex="0" role="region" aria-label="Détail de mes pauses"><table className="eh-table eh-table--pauses"><thead><tr><th scope="col">Date</th><th scope="col">Début / fin</th><th scope="col">Durée</th></tr></thead><tbody>{lignes.map(l => <tr key={l.id}><th scope="row">{formaterJour(l.jour)}</th><td>{l.debut || '—'}{l.ouverte ? ' → en cours' : l.fin ? ` → ${l.fin}` : ''}</td><td>{l.anomalie && <span className="eh-badge">{l.anomalie}</span>}{l.duree || <><Clock size={14} aria-hidden="true" /> En cours</>}</td></tr>)}</tbody></table></div>
      <p className="eh-pauses-note">Les pauses sont enregistrées par la borne ou la tablette de pointage. Une correction se demande à votre administration.</p>
    </section>
  )
}
