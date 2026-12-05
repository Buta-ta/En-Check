// ═══════════════════════════════════════════════════════════════════════════
//  useLibellesNavigation — les noms d'onglets, lus UNE fois, partagés
//
//  Deux affichages lisent les mêmes libellés : la barre (SidebarUnique, sur
//  toutes les pages) et l'écran de réglages (« Mon entreprise »). Il ne doit
//  pas y avoir deux caches, deux chargements, et à terme deux vérités.
//
//  ⚠️ LE CHARGEMENT EST NON BLOQUANT, ET C'EST VOULU.
//  La barre s'affiche TOUT DE SUITE avec les noms du produit ; les noms
//  personnalisés arrivent quand la base répond. Faire attendre la navigation
//  entière pour un mot serait une régression — un renommage ne vaut pas un
//  écran blanc.
//
//  ⚠️ LE DÉFAUT EST L'OBJET VIDE, PAS `null`.
//  `{}` veut dire « aucun nom personnalisé », ce qui est le cas de toutes les
//  entreprises qui n'ont rien renommé. Un `null` obligerait chaque appelant à
//  traiter deux cas pour la même chose.
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useState } from 'react'
import { chargerLibellesNavigation } from '../services/libellesNavigation'

export function useLibellesNavigation(entrepriseId) {
  const [libelles, setLibelles] = useState({})
  const [chargement, setChargement] = useState(false)

  const relire = useCallback(async () => {
    if (!entrepriseId) {
      setLibelles({})
      return {}
    }
    setChargement(true)
    try {
      const lus = await chargerLibellesNavigation(entrepriseId)
      setLibelles(lus)
      return lus
    } finally {
      setChargement(false)
    }
  }, [entrepriseId])

  useEffect(() => {
    let vivant = true
    if (!entrepriseId) {
      setLibelles({})
      return undefined
    }
    setChargement(true)
    chargerLibellesNavigation(entrepriseId).then((lus) => {
      //  La réponse d'une entreprise qu'on a déjà quittée ne doit pas écraser
      //  celle de l'entreprise courante : c'est la course classique du
      //  changement de contexte, et elle afficherait les noms d'une autre.
      if (vivant) { setLibelles(lus); setChargement(false) }
    })
    return () => { vivant = false }
  }, [entrepriseId])

  return { libelles, chargement, relire, setLibelles }
}
