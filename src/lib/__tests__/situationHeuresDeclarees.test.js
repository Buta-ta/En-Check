import { describe, expect, it } from 'vitest'
import { examinerSituationHeures, pistesSituation, totalHeuresDeclarees } from '../situationHeuresDeclarees'

describe('somme isolée des heures déclarées', () => {
  it('additionne sept journées, y compris les jours sans travail', () => {
    expect(totalHeuresDeclarees(['8', '8', '8', '8', '8', '4', '0'])).toEqual({ ok: true, total: 44 })
    expect(totalHeuresDeclarees(['1,5', '1.25', '0', '0', '0', '0', '0']).total).toBe(2.75)
  })
  it('ne convertit pas les inconnues ou les saisies erronées en zéro', () => {
    for (const valeur of ['', ' ', '-1', '25', '1h30', '1,234', 'Infinity']) {
      expect(totalHeuresDeclarees([valeur, '0', '0', '0', '0', '0', '0']).ok).toBe(false)
    }
    expect(totalHeuresDeclarees(['8']).ok).toBe(false)
  })
})

describe('récapitulatif sans qualification', () => {
  const base = { debut: '2025-12-29', valeurs: ['8', '8', '8', '8', '8', '4', '0'], reponses: { nuit: 'oui', partiel: 'non' } }
  it('garde les faits déclarés et les inconnues distincts, même à cheval sur deux années', () => {
    const r = examinerSituationHeures(base)
    expect(r).toMatchObject({ ok: true, debut: '2025-12-29', fin: '2026-01-04', total: 44 })
    expect(r.points.find((p) => p.cle === 'nuit').reponse).toBe('oui')
    expect(r.points.find((p) => p.cle === 'partiel').reponse).toBe('non')
    expect(r.points.find((p) => p.cle === 'ferie').reponse).toBe('non_renseigne')
    expect(r).not.toHaveProperty('majoration')
    const pistes = pistesSituation(r.points)
    expect(pistes.find((p) => p.cle === 'nuit')).toMatchObject({ statut: 'Déclaré : à documenter' })
    expect(pistes.find((p) => p.cle === 'ferie')).toMatchObject({ statut: 'À préciser : réponse manquante' })
    expect(pistes.find((p) => p.cle === 'partiel')).toBeUndefined()
    expect(pistes).toHaveLength(4)
  })
  it('refuse les dates absentes, invalides ou autres qu’un lundi et les heures inconnues', () => {
    for (const debut of ['', '2025-02-30', '2025-12-30']) expect(examinerSituationHeures({ ...base, debut }).ok).toBe(false)
    expect(examinerSituationHeures({ ...base, valeurs: ['', '0', '0', '0', '0', '0', '0'] }).ok).toBe(false)
  })
})
