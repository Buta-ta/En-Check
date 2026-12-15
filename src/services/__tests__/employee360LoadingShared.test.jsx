import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { parse } from '@babel/parser'
import { renderToStaticMarkup } from 'react-dom/server'
import EmployesLoadingScreen from '../../components/EmployesLoadingScreen'
import { ETAPES_CHARGEMENT_FICHE } from '../../constants/employee360LoadingSteps'

function loaders(path) {
  const source = readFileSync(path, 'utf8')
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] })
  const found = []
  function visit(node) {
    if (!node || typeof node !== 'object') return
    if (node.type === 'JSXOpeningElement' && node.name.name === 'EmployesLoadingScreen') {
      found.push(Object.fromEntries(node.attributes.filter(a => a.type === 'JSXAttribute').map(a => [
        a.name.name, a.value === null ? true : source.slice(a.value.start, a.value.end),
      ])))
    }
    Object.values(node).forEach(value => Array.isArray(value) ? value.forEach(visit) : visit(value))
  }
  visit(ast)
  return found
}

const render = (props) => renderToStaticMarkup(<EmployesLoadingScreen
  carteGeographique
  darkMode
  etapes={ETAPES_CHARGEMENT_FICHE}
  legende="Chargement de la fiche du collaborateur"
  titre="Chargement de la fiche…"
  titrePret="La fiche est prête"
  statutPret="Toutes les données du collaborateur sont à jour."
  onSkip={() => {}}
  {...props}
/>)

describe('Fiche collaborateur — même chargement que l’annuaire', () => {
  it('branche les deux pages sur la même variante existante, sans nouvelle scène', () => {
    const fiche = loaders('src/pages/Employee360.jsx')
    const annuaire = loaders('src/pages/Employes.jsx')
    expect(fiche).toHaveLength(1)
    expect(annuaire).toHaveLength(1)
    expect(fiche[0].carteGeographique).toBe(true)
    expect(fiche[0].carteGeographique).toBe(annuaire[0].carteGeographique)
    expect(fiche[0].darkMode).toBe('{darkMode}')
    expect(fiche[0].imageScene).toBeUndefined()
    expect(fiche[0].dossierImages).toBeUndefined()
  })

  it('conserve les étapes réelles et les callbacks de la fiche', () => {
    const [fiche] = loaders('src/pages/Employee360.jsx')
    expect(fiche.etapes).toBe('{ETAPES_CHARGEMENT_FICHE}')
    expect(fiche.progression).toBe('{progressionChargement}')
    expect(fiche.dataReady).toBe('{!chargement}')
    expect(fiche.dureeMin).toBe('{dejaVueRef.current ? 0 : EMPLOYES_INTRO_MS}')
    expect(fiche.onSkip).toBe('{() => setPlancherFait(true)}')
    expect(fiche.onIntroDone).toBe('{() => setPlancherFait(true)}')
  })

  it.each([1, 2, 3, 4])('affiche la carte et la scène validées à l’étape %s, dans les deux thèmes', etape => {
    for (const darkMode of [true, false]) {
      const html = render({ etape, progression: 42, darkMode })
      expect(html).toContain('emp-loading-shell--map')
      expect(html).toContain('loading-coverage-map')
      expect(html).toContain(`/images/employes-loading-approved.webp`)
      expect(html).toContain(`data-theme="${darkMode ? 'dark' : 'light'}"`)
      expect(html).toContain(`Étape ${etape}/4`)
      expect(html).toContain('42 %')
      expect(html).toContain('Passer l’animation')
      for (const { court } of ETAPES_CHARGEMENT_FICHE) expect(html).toContain(court)
    }
  })

  it('annonce la fiche prête et 100 % seulement après le chargement', () => {
    expect(render({ dataReady: false, progression: 100 })).toContain('99 %')
    const html = render({ dataReady: true })
    expect(html).toContain('100 %')
    expect(html).toContain('La fiche est prête')
    expect(html).toContain('aria-busy="false"')
  })
})
