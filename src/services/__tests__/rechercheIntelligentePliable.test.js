// The former permanent/collapsible dock is replaced by explicit navigation marks.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const lire = path => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('accès par le logo — remplacement du dock permanent', () => {
  it('retire barre, espace réservé et préférence historique de repli', () => {
    const dock = lire('../../components/AssistantDock.jsx')
    expect(dock).not.toMatch(/ec-assistant-space|ec-assistant-dock|RECHERCHE_REPLIEE_KEY|replierRecherche/)
    expect(lire('../../styles/assistantDock.css')).not.toMatch(/ec-assistant-space|ec-assistant-dock/)
  })
  it('active explicitement les logos de navigation sans rendre tous les SVG cliquables', () => {
    for (const file of ['SidebarRail', 'PageHeader', 'EnTeteBento', 'AbsencesChemise', 'RetardsPresentation', 'PointagesAfroTechSections', 'PausesAfroTechSections']) {
      expect(lire(`../../components/${file}.jsx`), file).toContain('<EnCheckSearchTrigger')
    }
    // Le logo de recherche ne doit plus occuper le haut du rail partagé :
    // cette place revient au sélecteur d’entreprise pour tous les rôles.
    const sidebar = lire('../../components/SidebarUnique.jsx')
    expect(sidebar).not.toContain('sb-rail-logo--search')
    expect(sidebar).toContain('<EnCheckSearchTrigger size={22} plaque />')
    expect(lire('../../pages/PaieFiscalite.jsx')).toContain('<EnCheckSearchTrigger')
    for (const file of ['EmployesLoadingScreen', 'AdminsLoadingScreen', 'RemunerationsLoading', 'BadgeEmploye', 'AssistantAnswer']) {
      expect(lire(`../../components/${file}.jsx`), file).not.toContain('EnCheckSearchTrigger')
    }
    for (const file of ['Login', 'en-check']) expect(lire(`../../pages/${file}.jsx`)).not.toContain('EnCheckSearchTrigger')
    expect(lire('../../components/EnCheckBrandMark.jsx')).not.toMatch(/onClick|<button|tabIndex/)
  })
})
