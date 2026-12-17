import { describe, it, expect } from 'vitest'
import { trouverEspaceMessager } from '../espaceMessager'
const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height })
describe('espace libre du messager — aucune modification des cadres', () => {
  it('préfère une zone lisible avec texte si elle existe', () => {
    expect(trouverEspaceMessager(rect(0, 0, 600, 100), [])).toMatchObject({ width: 220, height: 80, texte: true })
  })
  it('réduit le dessin sans texte quand la hauteur manque', () => {
    expect(trouverEspaceMessager(rect(0, 0, 200, 60), [])).toMatchObject({ width: 72, height: 52, texte: false })
  })
  it('ne dessine rien si le cadre est trop petit ou rempli', () => {
    expect(trouverEspaceMessager(rect(0, 0, 60, 48), [])).toBeNull()
    expect(trouverEspaceMessager(rect(0, 0, 600, 100), [rect(0, 0, 600, 100)])).toBeNull()
  })
  it('ne recouvre ni textes ni commandes, y compris avec des coordonnées négatives', () => {
    for (const dx of [-150, 0, 300]) {
      const bounds = rect(dx, 20, 600, 100)
      const blocks = [rect(dx, 20, 180, 100), rect(dx + 430, 20, 170, 100)]
      const copie = JSON.stringify([bounds, blocks])
      const space = trouverEspaceMessager(bounds, blocks)
      expect(space).not.toBeNull()
      expect(space.left).toBeGreaterThanOrEqual(dx + 185)
      expect(space.left + space.width).toBeLessThanOrEqual(dx + 425)
      expect(JSON.stringify([bounds, blocks])).toBe(copie)
    }
  })
  it('refuse le fragment qui dépasserait du bord', () => {
    expect(trouverEspaceMessager(rect(0, 0, 100, 64), [rect(0, 0, 40, 64)])).toBeNull()
  })
})
