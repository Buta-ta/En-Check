// Brouillon local pour une personne pas encore créée : aucune écriture serveur
// avant la création. La date minimale reste déterminée par le serveur.
import { useEffect, useState } from 'react'
import ModaleSemaine from './ModaleSemaine'
import { semaineVide } from './semaine'
import { chargerEditeurSemaine } from '../../../../supabase/preparations/horaires/editeurSemaine'

export default function ModaleSemaineBrouillon({ client, enterpriseId, brouillon, onClose, onDraft }) {
  const [lecture, setLecture] = useState(null)
  useEffect(() => {
    let actif = true
    chargerEditeurSemaine(client, { enterpriseId }).then(r => {
      if (actif) setLecture({ client, enterpriseId, dateMinimale: r.dateMinimale })
    }).catch(() => { if (actif) setLecture({ client, enterpriseId, erreur: true }) })
    return () => { actif = false }
  }, [client, enterpriseId])
  const etat = lecture?.client === client && lecture.enterpriseId === enterpriseId ? lecture : null
  if (!etat || etat.erreur) return <div className="sem-voile">
    <section className="sem-feuille" role="dialog" aria-modal="true" aria-label="Semaine de la personne">
      <header className="sem-entete"><h2>Semaine de la personne</h2><button type="button" className="sem-fermer" aria-label="Fermer" onClick={onClose}>×</button></header>
      <div className="sem-contenu">{etat?.erreur ? <p role="alert">Date d’effet indisponible. Fermez puis réessayez.</p> : <p role="status">Chargement du planning…</p>}</div>
    </section>
  </div>
  const courant = brouillon?.type === 'versionne' && brouillon.enterpriseId === enterpriseId ? brouillon : null
  const initiale = courant ? courant.jours.map(j => ({ ...j, debut: j.debut ?? '', fin: j.fin ?? '', pauseDebut: j.pauseDebut ?? '', pauseFin: j.pauseFin ?? '' })) : semaineVide()
  return <ModaleSemaine titre="Semaine de la personne" sousTitre="Ce choix sera enregistré avec la fiche." initialSemaine={initiale} initialEffet={courant?.effet || ''} dateMinimale={etat.dateMinimale}
    onClose={onClose} onSave={async ({ effet, jours }) => { onDraft({ type: 'versionne', enterpriseId, effet, jours }); onClose() }} />
}
