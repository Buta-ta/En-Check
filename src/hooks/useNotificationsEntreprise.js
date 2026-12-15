import { useEffect, useState } from 'react'
import {
  notificationsNonLues,
  EVENEMENT_LECTURE_NOTIFICATION,
  CLE_LECTURE_NOTIFICATION,
} from '../services/notificationsEntrepriseService'

const VIDE = []
const DELAI_LECTURE_MS = 10000

// La RPC répond pour l'utilisateur courant et limite sa liste à 50. Aucun
// compteur local ni statut partagé entre administrateurs ne fait foi.
export default function useNotificationsEntreprise(entrepriseId, utilisateurId) {
  const [etat, setEtat] = useState(null)

  useEffect(() => {
    if (!entrepriseId || !utilisateurId) return undefined
    let actif = true
    let generation = 0
    const minuteries = new Set()
    const relire = async () => {
      const demande = ++generation
      let minuterie
      try {
        const resultat = await Promise.race([
          notificationsNonLues({ entrepriseId }),
          new Promise((_, rejeter) => {
            minuterie = window.setTimeout(() => rejeter(new Error('Délai de lecture dépassé')), DELAI_LECTURE_MS)
            minuteries.add(minuterie)
          }),
        ])
        if (!actif || demande !== generation) return
        setEtat({ entrepriseId, utilisateurId, disponible: resultat.ok, notifications: resultat.ok ? resultat.notifications : VIDE })
      } catch {
        if (actif && demande === generation) {
          setEtat({ entrepriseId, utilisateurId, disponible: false, notifications: VIDE })
        }
      } finally {
        window.clearTimeout(minuterie)
        minuteries.delete(minuterie)
      }
    }
    const auRetour = () => { if (document.visibilityState === 'visible') relire() }
    const autreOnglet = (event) => { if (event.key === CLE_LECTURE_NOTIFICATION) relire() }
    relire()
    const intervalle = window.setInterval(() => {
      if (document.visibilityState === 'visible') relire()
    }, 30000)
    window.addEventListener(EVENEMENT_LECTURE_NOTIFICATION, relire)
    window.addEventListener('storage', autreOnglet)
    window.addEventListener('focus', auRetour)
    document.addEventListener('visibilitychange', auRetour)
    return () => {
      actif = false
      window.clearInterval(intervalle)
      for (const minuterie of minuteries) window.clearTimeout(minuterie)
      minuteries.clear()
      window.removeEventListener(EVENEMENT_LECTURE_NOTIFICATION, relire)
      window.removeEventListener('storage', autreOnglet)
      window.removeEventListener('focus', auRetour)
      document.removeEventListener('visibilitychange', auRetour)
    }
  }, [entrepriseId, utilisateurId])

  if (!entrepriseId || !utilisateurId || etat?.entrepriseId !== entrepriseId || etat?.utilisateurId !== utilisateurId) {
    return { notifications: VIDE, disponible: null }
  }
  return etat
}
