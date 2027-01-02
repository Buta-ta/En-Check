import { describe, it, expect } from 'vitest'
import { validerRappel, contenuRappel, autoriserLivraison } from './politique.js'

const maintenant = Date.parse('2026-12-08T12:00:00Z')
const bon = { accidentId: 'accident-1', demarche: 'les_deux', date: '2026-12-08T14:30:00+01:00', canaux: ['email', 'push'] }
describe('prototype de rappel accident privé', () => {
  it('accepte une date manuelle future et conserve son instant en UTC', () => {
    expect(validerRappel(bon, maintenant)).toEqual({ ok: true, dateUtc: '2026-12-08T13:30:00.000Z' })
  })
  it('refuse dates sans fuseau ou passées, canal inconnu et démarche inconnue', () => {
    for (const variation of [{ date: '2026-12-08T14:30' }, { date: '2020-01-01T00:00:00Z' }, { date: '2027-02-30T10:00:00Z' }, { canaux: [] }, { canaux: ['email', 'email'] }, { canaux: ['sms'] }, { demarche: 'autre' }, { accidentId: '' }]) {
      expect(validerRappel({ ...bon, ...variation }, maintenant).ok).toBe(false)
    }
  })
  it('produit un contenu générique sans identité, accident ni faits médicaux', () => {
    const message = JSON.stringify(contenuRappel('les_deux'))
    expect(message).toContain('CNSS et inspection')
    expect(message).not.toMatch(/accident-1|salarié|circonstances|médical/i)
    expect(() => contenuRappel('autre')).toThrow()
  })
  it('refuse un autre destinataire, une autre entreprise ou des droits révoqués', () => {
    const ok = { createurId: 'a', destinataireId: 'a', entrepriseId: 'e', entrepriseRappelId: 'e', adminActif: true, lienActif: true, canalChoisi: true }
    expect(autoriserLivraison(ok)).toBe(true)
    for (const variation of [{ destinataireId: 'b' }, { entrepriseRappelId: 'f' }, { createurId: '' }, { adminActif: false }, { lienActif: false }, { canalChoisi: false }]) expect(autoriserLivraison({ ...ok, ...variation })).toBe(false)
  })
})
