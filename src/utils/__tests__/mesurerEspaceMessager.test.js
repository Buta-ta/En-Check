// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { mesurerEspaceMessager } from '../espaceMessager'

const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height })
afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks() })
function enTete() {
  const host = document.createElement('header')
  host.innerHTML = '<button aria-label="Titre et commandes de gauche"></button><button aria-label="Commandes de droite"></button>'
  document.body.append(host)
  host.getBoundingClientRect = () => rect(0, 0, 500, 76)
  const [gauche, droite] = host.children
  gauche.getBoundingClientRect = () => rect(0, 16, 200, 32)
  droite.getBoundingClientRect = () => rect(350, 16, 150, 32)
  const original = window.getComputedStyle.bind(window)
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
    if (el !== host) return original(el)
    if (pseudo) return pseudo === '::after'
      ? { content: '""', position: 'absolute', left: '0px', right: '0px', bottom: '0px', top: 'auto', width: '500px', height: '14px' }
      : { content: 'none' }
    return { position: 'relative', borderLeftWidth: '0px', borderTopWidth: '0px', paddingTop: '16px' }
  })
  return host
}
it('retrouve le personnage dans le bandeau bas des heures sans toucher la colle ni les commandes', () => {
  const host = enTete()
  const avant = host.outerHTML
  expect(mesurerEspaceMessager(host)).toBeNull()
  const espace = mesurerEspaceMessager(host, { respecterPadding: false })
  expect(espace).toMatchObject({ width: 64, height: 44, texte: false })
  expect(espace.top).toBeGreaterThanOrEqual(8)
  expect(espace.top + espace.height).toBeLessThanOrEqual(57) // strip starts at 62, plus 5px safety
  expect(espace.left).toBeGreaterThanOrEqual(205)
  expect(espace.left + espace.width).toBeLessThanOrEqual(345)
  expect(host.outerHTML).toBe(avant)
})
it('ne force pas une apparition si les commandes occupent le papier disponible', () => {
  const host = enTete()
  host.children[1].getBoundingClientRect = () => rect(250, 8, 250, 54)
  expect(mesurerEspaceMessager(host, { respecterPadding: false })).toBeNull()
})
it('continue de masquer le personnage quand un panneau du bandeau est ouvert', () => {
  const host = enTete()
  host.children[0].setAttribute('aria-expanded', 'true')
  expect(mesurerEspaceMessager(host, { respecterPadding: false })).toBeNull()
})
