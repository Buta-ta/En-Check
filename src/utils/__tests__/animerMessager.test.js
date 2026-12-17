import { describe, expect, it } from 'vitest'
import { DUREE_MESSAGER, poserMessager, reserverSequence, poserSalut, DUREE_SALUT } from '../animerMessager'

function scene() {
  const noms = ['corps', 'jambe-gauche', 'jambe-droite', 'bras-gauche', 'bras-droit', 'avant-bras', 'enveloppe', 'rabat', 'lettre', 'fermeture']
  const pieces = Object.fromEntries(noms.map(nom => [nom, { dataset: { piece: nom }, style: {}, setAttribute(cle, valeur) { this[cle] = valeur } }]))
  return { pieces, querySelector: selector => pieces[selector.match(/"(.*?)"/)[1]], querySelectorAll: () => Object.values(pieces) }
}
describe('séquence finie du messager', () => {
  it('marche, lève le bras, ouvre la lettre et garde la pose finale', () => {
    const svg = scene()
    poserMessager(svg, 0)
    expect(svg.pieces.corps.transform).toBe('translate(-135 0)')
    expect(svg.pieces.lettre.style.opacity).toBe('0')
    poserMessager(svg, 1000)
    expect(svg.pieces['jambe-gauche'].transform).not.toBe('rotate(0 351 593)')
    poserMessager(svg, DUREE_MESSAGER)
    expect(svg.pieces['avant-bras'].transform).toBe('rotate(-68 519 505)')
    expect(svg.pieces.lettre.style.opacity).toBe('1')
    expect(svg.pieces.fermeture.style.opacity).toBe('0')
    const fin = JSON.stringify(svg.pieces)
    poserMessager(svg, DUREE_MESSAGER + 30000)
    expect(JSON.stringify(svg.pieces)).toBe(fin)
  })
  it('ne rejoue pas un même signal mais distingue les périmètres', () => {
    expect(reserverSequence('compte-a/entreprise-a/test-notification')).toBe(true)
    expect(reserverSequence('compte-a/entreprise-a/test-notification')).toBe(false)
    expect(reserverSequence('compte-b/entreprise-a/test-notification')).toBe(true)
    expect(reserverSequence('compte-a/entreprise-b/test-notification')).toBe(true)
    expect(reserverSequence('')).toBe(false)
  })
})

it('le salut cache la lettre, agite le bras puis revient au repos sans boucle', () => {
 const svg = scene()
 poserSalut(svg, 400)
 expect(svg.pieces.enveloppe.style.opacity).toBe('0')
 const bras = svg.pieces['avant-bras'].transform
 poserSalut(svg, 600)
 expect(svg.pieces['avant-bras'].transform).not.toBe(bras)
 poserSalut(svg, DUREE_SALUT)
 expect(svg.pieces['avant-bras'].transform).toBe('rotate(0 519 505)')
 expect(svg.pieces.enveloppe.style.opacity).toBe('0')
})
