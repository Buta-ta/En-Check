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

import { useCallback, useEffect, useRef, useState } from 'react'
import { chargerLibellesNavigation } from '../services/libellesNavigation'

export function useLibellesNavigation(entrepriseId) {
  const [libelles, setLibelles] = useState({})
  const [chargement, setChargement] = useState(false)

  /*  ⚠️ APRÈS UNE ÉCRITURE, LA RELECTURE DOIT GAGNER.
      Depuis que le crayon vit dans la barre (5/12), on écrit et on relit
      DEPUIS la même barre : la lecture de montage peut répondre APRÈS la
      relecture qui suit l'enregistrement, et reposer l'ANCIEN mot par-dessus
      le nouveau. Le client verrait son renommage s'appliquer puis
      disparaître. Un compteur suffit : seule la réponse la plus récente a le
      droit d'écrire l'état. */
  const derniere = useRef(0)

  const relire = useCallback(async () => {
    if (!entrepriseId) {
      setLibelles({})
      return {}
    }
    const mien = ++derniere.current
    setChargement(true)
    try {
      const lus = await chargerLibellesNavigation(entrepriseId)
      if (mien === derniere.current) setLibelles(lus)
      return lus
    } finally {
      if (mien === derniere.current) setChargement(false)
    }
  }, [entrepriseId])

  useEffect(() => {
    let vivant = true
    if (!entrepriseId) {
      setLibelles({})
      return undefined
    }
    const mien = ++derniere.current
    setChargement(true)
    chargerLibellesNavigation(entrepriseId).then((lus) => {
      //  Deux courses à fermer, pas une :
      //  · la réponse d'une entreprise qu'on a DÉJÀ QUITTÉE ne doit pas
      //    écraser celle de l'entreprise courante ;
      //  · la réponse d'un chargement ANTÉRIEUR (montage) ne doit pas
      //    écraser une relecture plus récente (après un enregistrement).
      if (vivant && mien === derniere.current) { setLibelles(lus); setChargement(false) }
    })
    return () => { vivant = false }
  }, [entrepriseId])

  return { libelles, chargement, relire, setLibelles }
}
