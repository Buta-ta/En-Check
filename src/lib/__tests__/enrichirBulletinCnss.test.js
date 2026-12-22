import { expect, it } from 'vitest'
import { enrichirBulletinCnss } from '../enrichirBulletinCnss'

it('ajoute les traces CNSS béninoises sans modifier la paie calculée', () => {
  const slip = { earnings: [{ source: 'profile', code: 'base_salary', amount: 100 }], sources: { origine: 'paie' } }
  const avant = structuredClone(slip)
  const result = enrichirBulletinCnss({ slip, employeeId: 's', profilObserve: {}, sourceData: { countryCode: 'BJ', lecturePointagesCnss: 'reussie', attendances: [], seuilsPointage: { chargement: 'base', appariementHeures: 20 } } })
  expect(result.earnings[0].cnss_rubrique).toBe('brut')
  expect(result.sources.cnss_qualite).toMatchObject({ origine_profil: 'profil_lu', profil_effectif_periode: 'non_verifie', diagnostic_pointages: { disponible: true } })
  expect(slip).toEqual(avant)
})

it('ne qualifie pas les gains hors Bénin et ne prétend pas lire les pointages', () => {
  const slip = { earnings: [{ source: 'profile', code: 'base_salary', amount: 100 }] }
  const result = enrichirBulletinCnss({ slip, employeeId: 's', sourceData: { countryCode: 'TG', lecturePointagesCnss: 'echec' } })
  expect(result.earnings[0].cnss_rubrique).toBeUndefined()
  expect(result.sources.cnss_qualite).not.toHaveProperty('diagnostic_pointages')
})
