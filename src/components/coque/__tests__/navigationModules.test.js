import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CHAMPS_MODULES_NAVIGATION_ADMIN } from '../../../constants/navigationAdminModules'
import { fusionnerEntreprisesNavigationAdmin } from '../../../services/navigationAdminModules'
import { sectionsNavAdmin } from '../sectionsNavAdmin'

describe('colonnes modules de la navigation admin', () => {
  it('recense exactement les indicateurs consultés par les onglets conditionnels', () => {
    const observes = new Set()
    sectionsNavAdmin({
      admin: { role: 'admin' },
      moduleActif: (champ) => {
        observes.add(champ)
        return false
      },
    })

    expect([...observes].sort()).toEqual([...CHAMPS_MODULES_NAVIGATION_ADMIN].sort())
  })

  it('préfère la ligne Supabase complète au cache incomplet du profil', () => {
    const entreprises = fusionnerEntreprisesNavigationAdmin(
      [{ id: 'entreprise-1', name: 'Cache', module_planning: false }],
      { id: 'entreprise-1', name: 'Cache sélectionnée', module_planning: false },
      [{ id: 'entreprise-1', name: 'Base', module_planning: true, module_retards: false }],
    )

    expect(entreprises).toEqual([
      { id: 'entreprise-1', name: 'Base', module_planning: true, module_retards: false },
    ])
  })

  it('Pointages rend la sidebar partagée et préfère la ligne entreprise fraîche', () => {
    const source = readFileSync('src/pages/Pointages.jsx', 'utf8')

    expect(source).toContain('<CoqueAdmin sidebar={sidebarPointages}>')
    expect(source).toContain('<SidebarUnique')
    expect(source).toContain('sectionsNavAdmin({')
    expect(source).toContain("supabase.from('enterprises').select('*').eq('id', enterpriseId).maybeSingle()")
    expect(source).toContain('fusionnerEntreprisesNavigationAdmin')
  })

  it('les pages d’administration chargent les indicateurs dont la sidebar dépend', () => {
    for (const page of ['AccidentsTravail', 'DeclarationSociale', 'PaieFiscalite']) {
      const source = readFileSync(`src/pages/${page}.jsx`, 'utf8')
      expect(source).toContain('...CHAMPS_MODULES_NAVIGATION_ADMIN')
    }
  })
})
