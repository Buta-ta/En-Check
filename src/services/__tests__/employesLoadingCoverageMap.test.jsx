import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import CarteCouvertureChargement from '../../components/loading/CarteCouvertureChargement'
import EmployesLoadingScreen from '../../components/EmployesLoadingScreen'
import { PAYS_CATALOGUE_CHARGEMENT } from '../../data/couvertureChargement'
import carte from '../../components/loading/carteMonde.json'

const css = readFileSync('src/components/loading/CarteCouvertureChargement.css', 'utf8')

describe('fond cartographique du chargement Employés', () => {
  it('ne change pas les autres pages qui empruntent le composant de chargement', () => {
    expect(renderToStaticMarkup(<EmployesLoadingScreen />)).not.toContain('loading-coverage-map')
    const page = readFileSync('src/pages/Employes.jsx', 'utf8')
    expect(page).toMatch(/<EmployesLoadingScreen\s+carteGeographique/)
  })

  it.each([false, true])('active le fond décoratif en thème sombre=%s, sans masquer le chargement réel', (darkMode) => {
    const html = renderToStaticMarkup(<EmployesLoadingScreen carteGeographique darkMode={darkMode} progression={55} etape={2} onSkip={() => {}} />)
    expect(html).toContain('emp-loading-shell--map')
    expect(html).toContain('data-testid="loading-coverage-map"')
    expect(html).toContain(`data-theme="${darkMode ? 'dark' : 'light'}"`)
    expect(html).toContain('55 %')
    expect(html).toContain('Étape 2/4')
    expect(html).toContain('employes-loading-approved.webp')
    expect(html).toContain('Passer l’animation')
  })

  it('montre exactement les 22 pays actifs vérifiés, sans confondre les autres catalogues', () => {
    const codes = PAYS_CATALOGUE_CHARGEMENT.map(({ code }) => code)
    expect(codes).toEqual(['BF', 'BJ', 'CD', 'CF', 'CG', 'CI', 'CM', 'CV', 'FR', 'GA', 'GH', 'GM', 'GN', 'GQ', 'GW', 'ML', 'NE', 'NG', 'SL', 'SN', 'TD', 'TG'])
    expect(carte.pays.map(({ code }) => code)).toEqual(codes)
    const html = renderToStaticMarkup(<CarteCouvertureChargement />)
    expect(html.match(/data-country=/g)).toHaveLength(22)
    for (const code of codes) expect(html).toContain(`data-country="${code}"`)
    // Le Maroc fait partie des jours fériés, mais pas du catalogue actif lu.
    expect(html).not.toContain('data-country="MA"')
  })

  it('conserve un repère pour les îles absentes de la géométrie simplifiée', () => {
    expect(carte.pays.find(({ code }) => code === 'CV').territoire).toBe('')
    for (const { x, y } of carte.pays) {
      expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true)
      expect(x).toBeGreaterThan(0)
      expect(x).toBeLessThan(1440)
      expect(y).toBeGreaterThan(0)
      expect(y).toBeLessThan(760)
    }
  })

  it('reste non interactif et silencieux pour les aides techniques', () => {
    const html = renderToStaticMarkup(<CarteCouvertureChargement />)
    expect(html).toContain('aria-hidden="true"')
    expect(html).toContain('focusable="false"')
    expect(html).not.toMatch(/<(button|a)\b/)
    expect(css).toContain('pointer-events: none;')
  })

  it('isole les identifiants SVG de deux écrans présents simultanément', () => {
    const html = renderToStaticMarkup(<><CarteCouvertureChargement /><CarteCouvertureChargement /></>)
    const ids = [...html.matchAll(/<pattern id="([^"]+)"/g)].map((match) => match[1])
    expect(ids).toHaveLength(4)
    expect(new Set(ids).size).toBe(4)
    for (const id of ids) expect(html).toContain(`url(#${id})`)
  })

  it('garde la même géographie à 25 et 100 %, sans animer la donnée métier', () => {
    const html = (progression) => renderToStaticMarkup(<EmployesLoadingScreen carteGeographique progression={progression} dataReady={progression === 100} />)
    const codes = (markup) => [...markup.matchAll(/data-country="([A-Z]+)"/g)].map((m) => m[1])
    expect(codes(html(25))).toEqual(codes(html(100)))
    expect(css).not.toContain('animation-delay')
    expect(css).toContain('prefers-reduced-motion: reduce')
    expect(css).toContain('animation: none;')
    expect(css).not.toMatch(/#[a-f\d]{3,8}\b|rgba?\(/i)
  })
})
