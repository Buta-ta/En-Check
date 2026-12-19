import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const page = readFileSync(new URL('../Planning.jsx', import.meta.url), 'utf8')
const partages = readFileSync(new URL('../../components/planning/ModalesPlanning.jsx', import.meta.url), 'utf8')
const exceptionDatee = readFileSync(new URL('../../components/planning/ModaleExceptionDatee.jsx', import.meta.url), 'utf8')
const css = readFileSync(new URL('../PlanningPostIt.css', import.meta.url), 'utf8')
// Ne pas inclure les sections indépendantes ajoutées après le défilement.
const ajout = css.slice(css.indexOf('/* Défilement uniquement')).split('/* ── Lisibilité sombre :')[0]

describe('Planning — défilement des fenêtres de formulaire et de confirmation', () => {
  it('marque les formulaires concernés, les retours de publication et l’exception datée', () => {
    expect(page).toContain('<ModaleHoraireCollaborateur')
    // Dans la page : fenêtre collaborateur et deux confirmations de publication.
    expect(page.match(/sk-modal-box--defilable/g)).toHaveLength(3)
    expect(partages.match(/sk-modal-box--defilable/g)).toHaveLength(1)
    expect(exceptionDatee.match(/sk-modal-box--defilable/g)).toHaveLength(1)
    expect(partages).toContain('Ajuster le planning du collaborateur')
    expect(exceptionDatee).toContain('Ajuster cette date')
    expect(exceptionDatee).toContain('Où appliquer cette modification ?')
    expect(page).toContain('Nouveau modèle En-Check')
  })

  it('borne la hauteur même quand le décalage du bandeau n’est pas hérité', () => {
    expect(ajout).toContain('max-height: calc(100vh - var(--plq-decalage, 3px) * 2 - 48px);')
    expect(ajout).toContain('max-height: calc(100dvh - var(--plq-decalage, 3px) * 2 - 48px);')
  })

  it('fait défiler le corps plutôt que comprimer ses champs ou ses actions', () => {
    expect(ajout).toMatch(/> \.sk-modal-head,\s*[^{}]+> \.sk-modal-foot\s*\{\s*flex-shrink: 0;/)
    expect(ajout).toContain('flex: 1 1 auto;')
    expect(ajout).toContain('min-height: 0;')
    expect(ajout).toContain('overflow-y: auto;')
    expect(ajout).toContain('overscroll-behavior-y: contain;')
    expect(ajout).toMatch(/> \.sk-modal-body > \*\s*\{\s*flex-shrink: 0;/)
  })

  it('prévoit le défilement de toute la fenêtre sur les écrans extrêmement bas', () => {
    const paysage = ajout.slice(ajout.indexOf('@media (max-height: 360px)'))
    expect(paysage).toMatch(/\.sk-modal-box--defilable\s*\{\s*overflow-y: auto;/)
    expect(paysage).toContain('flex: 0 0 auto;')
    expect(paysage).toContain('overflow-y: visible;')
    // Aucun changement de couleurs, dimensions des champs ou typographie.
    expect(ajout).not.toMatch(/(?:font-size|background|color|width|padding):/)
  })
})
