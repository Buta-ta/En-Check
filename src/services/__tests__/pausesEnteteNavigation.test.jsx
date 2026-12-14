import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { entrepriseNavigationPauses } from '../pausesNavigation'
import { sectionsNavAdmin } from '../../components/coque/sectionsNavAdmin'
import { PausesCulturalHero } from '../../components/PausesAfroTechSections'

const admin = { role: 'admin', enterprise_id: 'ent1' }
function planningVisible(a, lignes, selection) {
  const entreprise = entrepriseNavigationPauses(a, lignes, selection)
  const sections = sectionsNavAdmin({ admin: a, moduleActif: (champ) => a?.role === 'super_admin' || Boolean(entreprise?.[champ]) })
  return sections.flatMap((s) => s.items).find((i) => i.path === '/planning').show
}

describe('Pauses — entreprise de navigation', () => {
  it('montre Planning pour un admin dont l’entreprise a le module activé', () => {
    expect(planningVisible(admin, [{ id: 'ent1', module_planning: true }], 'ent1')).toBe(true)
  })
  it('utilise le cache de la même entreprise pendant sa lecture', () => {
    const a = { ...admin, selectedEnterprise: { id: 'ent1', module_planning: true } }
    expect(planningVisible(a, [], 'ent1')).toBe(true)
  })
  it('une désactivation fraîche prime sur un cache activé', () => {
    const a = { ...admin, selectedEnterprise: { id: 'ent1', module_planning: true } }
    expect(planningVisible(a, [{ id: 'ent1', module_planning: false }], 'ent1')).toBe(false)
  })
  it('ne prend jamais les modules d’une autre entreprise pour un non-super', () => {
    expect(entrepriseNavigationPauses(admin, [{ id: 'ent2', module_planning: true }], 'ent2')).toBeNull()
    expect(planningVisible(admin, [{ id: 'ent2', module_planning: true }], 'ent2')).toBe(false)
  })
  it('garde un module absent ou désactivé masqué', () => {
    expect(planningVisible(admin, [{ id: 'ent1' }], 'ent1')).toBe(false)
    expect(planningVisible(admin, [{ id: 'ent1', module_planning: false }], 'ent1')).toBe(false)
  })
  it('conserve la règle super_admin et le choix d’entreprise du sélecteur', () => {
    const a = { role: 'super_admin' }
    expect(planningVisible(a, [], 'all')).toBe(true)
    expect(entrepriseNavigationPauses(a, [{ id: 'ent2' }], 'ent2')).toEqual({ id: 'ent2' })
    expect(entrepriseNavigationPauses(a, [{ id: 'ent2' }], 'all')).toBeNull()
  })
  it('charge la ligne non-super et alimente la sidebar avec la même entreprise', () => {
    const page = readFileSync('src/pages/Pauses.jsx', 'utf8')
    expect(page).toContain("supabase.from('enterprises').select('*').eq('id', entrepriseId).maybeSingle()")
    expect(page).toContain('entrepriseActive={entrepriseNavigation}')
    expect(page).toContain('return Boolean(entrepriseNavigation?.[champ])')
    expect(page).not.toContain('<PageCulturalBand')
  })
})

describe('Pauses — logo actuel et cadre bogolan', () => {
  it('remplace le pied par la tablette partagée et conserve les commandes', () => {
    const html = renderToStaticMarkup(<PausesCulturalHero selectedDate="2026-10-15" onBackDashboard={() => {}} onExportCsv={() => {}} onToggleAddForm={() => {}} />)
    expect(html).toContain('pauses-v2-logo-actuel')
    expect(html).toContain('ec-marque-boite')
    expect(html).not.toContain('pauses-v2-pied')
    expect(html).toContain('data-cultural-motif="bogolan"')
    expect(html).not.toContain('data-cultural-motif="benin"')
    for (const libelle of ['Choisir une date', 'Période précédente', 'Période suivante', 'Ajouter une pause', 'CSV']) expect(html).toContain(libelle)
  })
  it('réutilise le tissu existant sur les quatre côtés sans étirer les motifs', () => {
    const css = readFileSync('src/components/PausesHero.css', 'utf8')
    expect(css).toContain('paie-bogolan-haut.webp')
    expect(css).toContain('bogolan-vertical.webp')
    expect(css).toContain('background-repeat: repeat-x, repeat-x, repeat-y, repeat-y')
    expect(css).not.toMatch(/#[\da-f]{3,8}\b|rgba?\(/i)
    expect(css).toContain('max-width: 650px')
  })
})
