import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import VoyantCloche from '../VoyantCloche'
import { classesVoyant } from '../../utils/voyantCloche'

it('annonce les trois états sans présenter la couleur comme seul indicateur accessible', () => {
  expect(renderToStaticMarkup(<VoyantCloche etat="rouge" />)).toContain('Notifications non lues')
  expect(renderToStaticMarkup(<VoyantCloche etat="vert" />)).toContain('Aucune notification à lire')
  expect(renderToStaticMarkup(<VoyantCloche etat="neutre" />)).toContain('indisponible')
  expect(classesVoyant({ etat: 'rouge', clignote: false })).toContain('voyant-cadre--fixe')
})
it('conserve deux ombres dures et respecte le mouvement réduit et le choix fixe', () => {
  const css = readFileSync(new URL('../VoyantCloche.css', import.meta.url), 'utf8')
  expect(css).toContain('3px 3px 0 var(--voyant-couleur), 5px 5px 0 var(--charte-sable), 7px 7px 0 var(--voyant-couleur)')
  expect(css).toContain('prefers-reduced-motion: reduce')
  expect(css).toContain('voyant-cadre--fixe { animation: none; }')
  expect(css).not.toContain('!important')
})
it('le mode personnage conserve le cadre d’origine, sans classe colorée ni clignotement', () => {
  const classes = classesVoyant({ etat: 'rouge', clignote: true, mode: 'personnage' })
  expect(classes).not.toContain('voyant-cadre')
  expect(classes).toBe('voyant-mode-personnage')
  expect(renderToStaticMarkup(<VoyantCloche mode="personnage" etat="vert" />)).not.toContain('messager')
  expect(renderToStaticMarkup(<VoyantCloche mode="personnage" etat="neutre" />)).not.toContain('messager')
})
