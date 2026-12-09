// ══════════════════════════════════════════════════════════════════════════════════
// 🏢 ENTREPRISE ACTIVE — le choix d'entreprise, mémorisé et partagé partout
//
// Quand l'administrateur choisit une entreprise dans la sidebar, cet ID est
// écrit dans localStorage (« last_enterprise_id »). Toutes les pages qui
// utilisent useEntrepriseActive() le lisent et chargent les données de cette
// entreprise — plus besoin de la resélectionner d'une page à l'autre.
// ══════════════════════════════════════════════════════════════════════════════════

import { createContext, useContext, useEffect, useState } from 'react'

const CLE_LOCALSTORAGE = 'last_enterprise_id'

const EntrepriseActiveContext = createContext(null)

/*  ⚠️ `children`, PAS `enfants` : ne lire que `enfants` faisait rendre
    l'application entière vide, sans la moindre erreur (09/12). */
export function EntrepriseActiveProvider({ children }) {
  const [entrepriseId, setEntrepriseIdEtat] = useState(() => {
    if (typeof window === 'undefined') return null
    return localStorage.getItem(CLE_LOCALSTORAGE) || null
  })

  const setEntrepriseId = (id) => {
    localStorage.setItem(CLE_LOCALSTORAGE, id || '')
    setEntrepriseIdEtat(id)
    // Notifie toutes les pages ouvertes qu'elles doivent recharger leurs données
    window.dispatchEvent(
      new CustomEvent('entreprise-active-changee', { detail: { entrepriseId: id } })
    )
  }

  const valeur = { entrepriseId, setEntrepriseId }

  return (
    <EntrepriseActiveContext.Provider value={valeur}>
      {children}
    </EntrepriseActiveContext.Provider>
  )
}

/*  LA VARIANTE TOLÉRANTE, pour les composants qui doivent marcher DEHORS
    comme dedans. La barre latérale est de ceux-là : elle est montée par des
    écrans qui ne passent pas encore par le contexte (et par des tests qui
    montent une page seule). Sans elle, faire du contexte la source de vérité a
    cassé 267 suites le 09/12 — et, en production, toute page oubliée.
    Elle ne remplace pas `useEntrepriseActive` : celui-là continue de lever,
    pour qu'une page qui COMPTE sur le contexte ne se taise pas si on l'oublie. */
export function useEntrepriseActiveOptionnel() {
  return useContext(EntrepriseActiveContext) || { entrepriseId: null, setEntrepriseId: null }
}

export function useEntrepriseActive() {
  const contexte = useContext(EntrepriseActiveContext)
  if (!contexte) {
    throw new Error('useEntrepriseActive doit être utilisé dans un EntrepriseActiveProvider')
  }
  return contexte
}
