import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import CarteCouvertureChargement from '../../components/loading/CarteCouvertureChargement'
import EmployesLoadingScreen from '../../components/EmployesLoadingScreen'
import PlanningLoadingScreen from '../../components/PlanningLoadingScreen'
import { PAYS_COUVERTS_CHARGEMENT } from '../../data/couvertureChargement'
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

  it.each([false, true])('Planning réutilise la même carte sans changer sa scène (prêt=%s)', (dataReady) => {
    const html = renderToStaticMarkup(<PlanningLoadingScreen dataReady={dataReady} nomEntreprise="Entreprise test" onSkip={() => {}} />)
    expect(html).toContain('emp-loading-shell--map')
    expect(html.match(/data-country=/g)).toHaveLength(4)
    for (const code of ['FR', 'BJ', 'CG', 'SN']) expect(html).toContain(`data-country="${code}"`)
    expect(html).not.toContain('data-country="CD"')
    expect(html).toContain('/images/planning-loading-scene.webp')
    expect(html).not.toContain('/images/employes-loading-approved.webp')
    expect(html).toContain('Passer l’animation')
    expect(html).toContain(dataReady ? '100 %' : '22 %')
    expect(html).toContain(dataReady ? 'Le planning de la semaine est prêt' : 'Chargement du planning de la semaine…')
    for (const label of ['Modèles', 'Collaborateurs', 'Horaires &amp; dispos', 'Grille de la semaine']) expect(html).toContain(label)
  })

  it('montre uniquement les quatre pays confirmés par le responsable', () => {
    const codes = PAYS_COUVERTS_CHARGEMENT.map(({ code }) => code)
    expect(codes).toEqual(['FR', 'BJ', 'CG', 'SN'])
    expect(carte.pays.map(({ code }) => code)).toEqual(codes)
    const html = renderToStaticMarkup(<CarteCouvertureChargement />)
    expect(html.match(/data-country=/g)).toHaveLength(4)
    for (const code of codes) expect(html).toContain(`data-country="${code}"`)
    for (const absent of ['CD', 'CI', 'MA', 'BF']) expect(html).not.toContain(`data-country="${absent}"`)
    expect(html).not.toContain('RD Congo')
    for (const nom of ['France', 'Bénin', 'Congo', 'Sénégal']) expect(html).toContain(nom)
  })

  it('positionne les quatre repères sur leur territoire, dont le Congo-Brazzaville', () => {
    expect(carte.pays.find(({ code }) => code === 'CG').x).toBeLessThan(800)
    expect(carte.pays.every(({ territoire }) => territoire.length > 0)).toBe(true)
    for (const { x, y } of carte.pays) {
      expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true)
      expect(x).toBeGreaterThan(0)
      expect(x).toBeLessThan(1440)
      expect(y).toBeGreaterThan(0)
      expect(y).toBeLessThan(760)
    }
  })

  it('anime aussi les continents neutres des deux côtés', () => {
    expect(css).not.toContain('translateX(')
    expect(css).toContain('animation: emp-carte-terres 5s ease-in-out infinite;')
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*\.emp-loading-map-land/)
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
