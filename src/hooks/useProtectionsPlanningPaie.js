import { useEffect, useMemo, useState } from 'react'
import { chargerProtectionsPlanningPaie } from '../services/protectionsPlanningPaie'

export default function useProtectionsPlanningPaie({ client, personnes = [], debut, fin, actif = true, revision = 0 }) {
  const perimetre = JSON.stringify([...new Set((personnes || [])
    .filter(p => p?.id && p?.enterprise_id)
    .map(p => JSON.stringify([p.id, p.enterprise_id])))].sort())
  const employes = useMemo(() => JSON.parse(perimetre).map(value => {
    const [id, enterprise_id] = JSON.parse(value)
    return { id, enterprise_id }
  }), [perimetre])
  const [revisionLocale, setRevisionLocale] = useState(0)
  const cle = JSON.stringify([perimetre, debut, fin, revision, revisionLocale])
  const requete = useMemo(() => ({ client, cle, actif }), [client, cle, actif])
  const [lecture, setLecture] = useState(null)

  useEffect(() => {
    const signal = () => setRevisionLocale(v => v + 1)
    window.addEventListener('encheck:planning-protection-change', signal)
    return () => window.removeEventListener('encheck:planning-protection-change', signal)
  }, [])

  useEffect(() => {
    if (!actif || !employes.length || !debut || !fin) return undefined
    let vivant = true
    chargerProtectionsPlanningPaie(client, employes, debut, fin)
      .then(resultat => {
        if (!vivant) return
        const parEmploye = {}
        const erreurs = []
        for (const employe of employes) {
          const personne = resultat.parEmploye?.[employe.id]
          if (personne?.statut === 'disponible') parEmploye[employe.id] = personne
          else {
            const erreur = personne?.erreur || new Error('Protection de paie indisponible pour ce salarié')
            parEmploye[employe.id] = { statut: 'indisponible', jours: {}, erreur }
            erreurs.push({ employeeId: employe.id, erreur })
          }
        }
        setLecture({ requete, statut: erreurs.length ? 'partiel' : 'disponible', parEmploye, erreurs })
      })
      .catch(erreur => {
        if (!vivant) return
        setLecture({ requete, statut: 'indisponible', parEmploye: {}, erreurs: [{ erreur }] })
      })
    return () => { vivant = false }
  }, [client, employes, debut, fin, requete, actif])

  if (!actif) return { statut: 'inactif', parEmploye: {}, erreurs: [] }
  if (!employes.length) return { statut: 'disponible', parEmploye: {}, erreurs: [] }
  if (!debut || !fin) return { statut: 'indisponible', parEmploye: {}, erreurs: [] }
  if (lecture?.requete !== requete) return { statut: 'chargement', parEmploye: {}, erreurs: [] }
  return lecture
}
