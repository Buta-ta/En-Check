import AssistantSearchSlot from './AssistantSearchSlot'
import { ArrowRight, Building2, CalendarDays, CalendarClock, FileText, Globe2 } from 'lucide-react'
import './JoursFeriesInfo.css'

/** Le contenu reste sur la feuille, jamais sur le tissu des quatre côtés. */
export default function JoursFeriesInfo({ enterpriseName, countryName, year, next, loading, error, ready, onCountry }) {
  const placeholder = loading ? 'Chargement…' : error ? 'Indisponible' : 'À sélectionner'
  const nextDate = next ? new Date(`${next.date}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' }) : null
  return <><div className="jfr-info-slot"><section className="jfr-info" data-cultural-motif="bogolan" aria-label="Informations du calendrier de l’entreprise" aria-busy={loading}>
    <div className="jfr-info-paper">
      <div className="jfr-info-main">
        <div className="jfr-info-brand"><span className="jfr-info-seal" aria-hidden="true"><CalendarDays size={36} strokeWidth={1.5} /></span>
          <div><h1>Jours fériés</h1><p>Le calendrier de votre entreprise.</p></div>
        </div>
        <dl className="jfr-info-facts">
          <div><dt><Building2 aria-hidden="true" size={22} /> Entreprise</dt><dd>{ready ? enterpriseName : placeholder}</dd></div>
          <div><dt><Globe2 aria-hidden="true" size={22} /> Pays de référence</dt><dd>{ready ? countryName || 'Non renseigné' : placeholder}</dd></div>
          <div><dt><CalendarDays aria-hidden="true" size={22} /> Année</dt><dd>{year}</dd></div>
          <div className="jfr-info-upcoming"><dt><CalendarClock aria-hidden="true" size={22} /> Prochain jour</dt><dd>{ready ? nextDate ? <><time dateTime={next.date}>{nextDate}</time><small>{next.name}</small></> : <><span>Aucun à venir</span><small>Enregistré pour {year}</small></> : placeholder}</dd></div>
        </dl>
      </div>
      <footer className="jfr-info-footer"><p><FileText aria-hidden="true" size={20} /><span>Fériés du pays et jours ajoutés par votre entreprise</span></p>
        <button type="button" onClick={onCountry} disabled={!ready}>Voir la fiche pays <ArrowRight aria-hidden="true" size={18} /></button></footer>
    </div>
  </section></div><AssistantSearchSlot /></>
}
