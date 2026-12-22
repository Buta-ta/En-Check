import { describe, expect, it } from 'vitest'
import { regrouperBulletinsPartielsCnss } from '../regroupementBulletinsCnss'

const bulletin = (id, debut, fin, brut, quantite) => ({ id, enterprise_id: 'e', employee_id: 's',
  period_start: debut, period_end: fin, is_deleted: false, est_vivant: true, is_rectification: false,
  status: 'sent', sent_at: '2026-12-01T00:00:00Z', version: 1, typeConfirme: 'monthly', sourceProfil: 'Contrat',
  gross_salary: brut, quantiteConfirmee: { valeur: quantite, source: 'Registre' },
  ventilation: { brut, rappel: 0, retraite: 0, licenciement: 0, autres: 0, periodeRappel: '' } })
const args = () => ({ enterpriseId: 'e', employeeId: 's', debut: '2026-11-01', fin: '2026-11-30',
  bulletins: [bulletin('a', '2026-11-01', '2026-11-15', 100000, 12), bulletin('b', '2026-11-16', '2026-11-30', 110000, 11)],
  confirmation: { confirmationEmployeur: true, source: 'Registre signé', auteurId: 'admin', date: '2026-12-02T10:00:00Z', bulletinIds: ['a', 'b'] } })
describe('calcul préalable des regroupements CNSS', () => {
  it('additionne les deux périodes confirmées en une ligne sans toucher aux bulletins', () => {
    const x = args(), avant = structuredClone(x)
    expect(regrouperBulletinsPartielsCnss(x)).toMatchObject({ bulletinIds: ['a', 'b'], quantite: 23, totalPaie: 210000, ventilation: { brut: 210000 }, confirmation: { confirmationEmployeur: true, source: 'Registre signé' } })
    expect(x).toEqual(avant)
  })
  it('refuse le chevauchement, les rectifications et les bulletins non remis', () => {
    for (const changement of [{ period_start: '2026-11-15' }, { is_rectification: true }, { status: 'draft' }]) {
      const x = args(); Object.assign(x.bulletins[1], changement)
      expect(() => regrouperBulletinsPartielsCnss(x)).toThrow()
    }
  })
  it('exige la confirmation exacte, la quantité et la ventilation de chaque bulletin', () => {
    const x = args(); x.confirmation.bulletinIds = ['a']
    expect(() => regrouperBulletinsPartielsCnss(x)).toThrow()
    const y = args(); y.bulletins[1].quantiteConfirmee = null
    expect(() => regrouperBulletinsPartielsCnss(y)).toThrow()
    const z = args(); z.bulletins[1].ventilation.brut = 1
    expect(() => regrouperBulletinsPartielsCnss(z)).toThrow()
  })
})
