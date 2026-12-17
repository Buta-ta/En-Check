// Raccordement réservé au mode de recette interne de Planning. Les RPC restent
// privées ; aucune écriture vers les anciennes tables ne sert de secours.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import ModaleSemaine from './ModaleSemaine'
import { semaineVide } from './semaine'
import { chargerEditeurSemaine, enregistrerSemaine, utiliserSemaineGenerale } from '../../../../supabase/preparations/horaires/editeurSemaine'

function convertirJours(jours) {
  return jours.map(j => ({ ...j, debut: j.debut ?? '', fin: j.fin ?? '', pauseDebut: j.pauseDebut ?? '', pauseFin: j.pauseFin ?? '' }))
}

export default function ModaleSemaineConnectee({ client, enterpriseId, employeeId = null, onClose, onEnregistre }) {
  const [lecture, setLecture] = useState(null)
  const cle = `${enterpriseId || ''}:${employeeId || ''}`
  const courant = useRef(null)
  useLayoutEffect(() => {
    const cycle = { actif: true }
    courant.current = cycle
    return () => { cycle.actif = false }
  }, [cle, client])
  useEffect(() => {
    let actif = true
    chargerEditeurSemaine(client, { enterpriseId, employeeId }).then(resultat => {
      if (!actif) return
      const jours = resultat.version?.jours
      setLecture({ cle, client, resultat, initiale: jours ? convertirJours(jours) : null, erreur: false })
    }).catch(() => { if (actif) setLecture({ cle, client, erreur: true }) })
    return () => { actif = false }
  }, [client, enterpriseId, employeeId, cle])

  // Éviter qu'un changement d'entreprise réutilise un ancien brouillon pendant
  // que la nouvelle lecture est en cours.
  const etat = lecture?.cle === cle && lecture.client === client ? lecture : null
  if (!etat || etat.erreur || !etat.initiale) return <div className="sem-voile">
    <section className="sem-feuille" role="dialog" aria-modal="true" aria-label="Semaine personnalisable">
      <header className="sem-entete"><h2>Semaine personnalisable</h2><button type="button" className="sem-fermer" aria-label="Fermer" onClick={onClose}>×</button></header>
      <div className="sem-contenu">
        {!etat ? <p>Chargement du planning…</p> : etat.erreur ? <p role="alert">Le planning est indisponible. Fermez puis réessayez.</p> : <>
          <p>{etat.resultat.version?.mode === 'herite'
            ? 'Cet horaire hérite du planning général. Vous pouvez créer une semaine personnelle vide, sans modifier le planning général.'
            : etat.resultat.version?.mode === 'modele'
              ? 'Cet horaire utilise un modèle. Vous pouvez créer une semaine personnelle vide, sans modifier le modèle.'
              : 'Aucune semaine versionnée n’a encore été enregistrée. Vous pouvez partir d’une semaine vide.'}</p>
          <button type="button" onClick={() => setLecture(l => ({ ...l, initiale: semaineVide() }))}>Créer une semaine vide</button>
        </>}
      </div>
    </section>
  </div>

  const sauvegarder = async ({ effet, jours }, general = false) => {
    const cycle = courant.current
    const donnees = { enterpriseId, employeeId, effet, jours, version: etat.resultat.version?.id ?? null }
    if (general) await utiliserSemaineGenerale(client, donnees)
    else await enregistrerSemaine(client, donnees)
    if (!cycle?.actif) return
    // Une notification qui échoue ne doit pas faire croire que l'écriture a
    // échoué, ni encourager une deuxième sauvegarde de la même décision.
    onClose()
    if (onEnregistre) {
      try { Promise.resolve(onEnregistre()).catch(() => {}) } catch { /* la sauvegarde est déjà effectuée */ }
    }
  }
  return <ModaleSemaine
    titre={employeeId ? 'Semaine du collaborateur' : 'Semaine générale'}
    initialSemaine={etat.initiale} dateMinimale={etat.resultat.dateMinimale}
    onClose={onClose} onSave={sauvegarder}
    onUseGeneral={employeeId ? donnees => sauvegarder(donnees, true) : undefined}
  />
}
