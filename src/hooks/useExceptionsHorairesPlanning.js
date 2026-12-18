import { useEffect, useMemo, useState } from 'react'
import { chargerExceptionsHoraireDatees } from '../services/exceptionsHoraireDatees'

// Le périmètre est une VALEUR, pas l'identité des tableaux reconstruits par
// les filtres, les équipes ou un rafraîchissement des pointages.
export default function useExceptionsHorairesPlanning({ client, personnes = [], debut, fin, actif = true, revision = 0 }) {
  const perimetre = JSON.stringify([...new Set(personnes
    .filter(p => p?.id && p.enterprises?.module_planning !== false)
    .map(p => JSON.stringify([p.id, p.enterprise_id ?? null])))].sort())
  const employes = useMemo(() => JSON.parse(perimetre).map(p => {
    const [id, enterprise_id] = JSON.parse(p)
    return { id, enterprise_id }
  }), [perimetre])
  const cle = JSON.stringify([perimetre, debut, fin, revision])
  const requete = useMemo(() => ({ client, cle, actif }), [client, cle, actif])
  const [lecture, setLecture] = useState(null)

  useEffect(() => {
    if (!actif || !employes.length) return undefined
    let vivant = true
    chargerExceptionsHoraireDatees(client, employes, debut, fin)
      .then(resultat => {
        if (!vivant) return
        const parEmploye = {}
        const erreurs = []
        for (const employe of employes) {
          const personne = resultat.parEmploye?.[employe.id]
          if (personne?.statut === 'disponible') {
            parEmploye[employe.id] = personne
          } else {
            const erreur = personne?.erreur || new Error('Lecture des horaires de ce collaborateur incomplète')
            parEmploye[employe.id] = { statut: 'indisponible', jours: {}, erreur }
            erreurs.push({ employeeId: employe.id, erreur })
          }
        }
        for (const erreur of erreurs) console.error('[planning] lecture des exceptions horaires impossible', erreur)
        // La requête est terminée ; la disponibilité reste contrôlée PAR
        // PERSONNE. Un échec ne doit ni se cacher ni verrouiller les autres.
        setLecture({ requete, statut: 'disponible', parEmploye, erreurs })
      })
      .catch(erreur => {
        if (!vivant) return
        console.error('[planning] lecture des exceptions horaires impossible', erreur)
        setLecture({ requete, statut: 'indisponible', parEmploye: {}, erreurs: [{ erreur }] })
      })
    return () => { vivant = false }
  }, [client, employes, debut, fin, requete, actif])

  if (!actif) return { statut: 'inactif', parEmploye: {}, erreurs: [] }
  if (!employes.length) return { statut: 'disponible', parEmploye: {}, erreurs: [] }
  // Ne jamais exposer une ancienne plage/entreprise, même le rendu précédant
  // l'effet, ni réutiliser un succès antérieur après un réessai explicite.
  if (lecture?.requete !== requete) return { statut: 'chargement', parEmploye: {}, erreurs: [] }
  return lecture
}
