import { describe, expect, it } from 'vitest'
import { composerEmailRappel } from '../../../supabase/functions/_shared/email-rappel-accident.js'

describe('modèle e-mail personnel', () => {
  it('respecte la maquette sans données de santé ni promesse de dépôt', () => {
    const email = composerEmailRappel({ demarche: 'les_deux', echeance: '2027-01-01T08:30:00Z', appUrl: 'https://en-check.vercel.app' })
    expect(email.html).toContain('RAPPEL PERSONNEL')
    expect(email.html).toContain('CNSS et inspection du travail')
    expect(email.html).toContain('Aucun dépôt')
    expect(email.html).toContain('heure du Bénin')
    expect(email.texte).toContain('heure du Bénin')
    expect(email.html).not.toMatch(/salarié|médical|circonstances/i)
    expect(email.html).toContain('https://en-check.vercel.app/accidents-travail')
  })
  it('refuse les champs non prévus, date sans fuseau ou lien non sûr', () => {
    const bon = { demarche: 'cnss', echeance: '2027-01-01T08:30:00Z', appUrl: 'https://en-check.vercel.app' }
    expect(composerEmailRappel({ ...bon, demarche: '<script>' })).toBeNull()
    expect(composerEmailRappel({ ...bon, echeance: '2027-01-01T08:30' })).toBeNull()
    expect(composerEmailRappel({ ...bon, appUrl: 'javascript:alert(1)' })).toBeNull()
  })
})
