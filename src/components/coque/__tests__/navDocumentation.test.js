// src/components/coque/__tests__/navDocumentation.test.js
// ═══════════════════════════════════════════════════════════════════════════
//  📚 LA DOCUMENTATION A UNE PORTE D'ENTRÉE
//
//  ⚠️ Ce test paraît trivial. Il ne l'est pas : sans lui, la page existe et
//     personne ne la trouve. C'est exactement le défaut qu'a connu le moteur
//     de signaux du round 194 — « une bouteille à la mer ».
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { sectionsNavAdmin } from '../sectionsNavAdmin'

const TOUS_MODULES = () => true
const AUCUN_MODULE = () => false

const entree = (sections) => {
  for (const s of sections) {
    const item = (s.items || []).find((i) => i.path === '/documentation')
    if (item) return { section: s, item }
  }
  return null
}

describe('1. La documentation a sa porte, et elle est trouvable', () => {
  it('un administrateur d’entreprise la voit', () => {
    const sections = sectionsNavAdmin({ admin: { role: 'admin' }, moduleActif: TOUS_MODULES })
    expect(entree(sections)).not.toBeNull()
  })

  it('un superadministrateur aussi', () => {
    const sections = sectionsNavAdmin({ admin: { role: 'super_admin' }, moduleActif: TOUS_MODULES })
    expect(entree(sections)).not.toBeNull()
  })

  it('⚠️ elle reste visible même quand AUCUN module n’est actif', () => {
    //  Une explication qu'on ne peut pas lire sans avoir acheté l'écran
    //  qu'elle explique ne sert à personne.
    const sections = sectionsNavAdmin({ admin: { role: 'admin' }, moduleActif: AUCUN_MODULE })
    const e = entree(sections)
    expect(e).not.toBeNull()
    expect(e.item.show).toBe(true)
  })
})

describe('2. ⚠️ Elle n’est pas rangée dans « Réglages »', () => {
  it('elle a sa propre rubrique, et ce n’est pas un détail de mise en page', () => {
    // Un onglet de réglages se lit « quelque chose à configurer ». La
    // documentation n'a rien à configurer : elle explique ce que le produit
    // fait. La ranger là aurait dit le contraire de son rôle.
    const e = entree(sectionsNavAdmin({ admin: { role: 'admin' }, moduleActif: TOUS_MODULES }))
    expect(e.section.id).toBe('aide')
    expect(e.section.label).toBe('Aide')
  })

  it('la rubrique ne porte QUE la documentation — pas un fourre-tout', () => {
    const e = entree(sectionsNavAdmin({ admin: { role: 'admin' }, moduleActif: TOUS_MODULES }))
    expect(e.section.items).toHaveLength(1)
  })
})

describe('3. Elle ne dépend ni d’un rôle ni d’un module', () => {
  it('aucune rubrique « interne » ne la cache pour un administrateur', () => {
    const sections = sectionsNavAdmin({ admin: { role: 'admin' }, moduleActif: TOUS_MODULES })
    const interne = sections.find((s) => s.id === 'interne')
    expect(interne).toBeUndefined()
    expect(entree(sections)).not.toBeNull()
  })

  it('le libellé reste « Documentation », même sans renommage personnalisé', () => {
    const e = entree(sectionsNavAdmin({ admin: { role: 'admin' }, moduleActif: TOUS_MODULES }))
    expect(e.item.label).toBe('Documentation')
  })
})
