import { describe, it, expect } from 'vitest'
import { explicationNotification, initialesEmploye, pourquoiNotification } from '../explicationNotification'

describe('explicationNotification', () => {
  it('explique une anomalie critique regroupée, avec ses éléments', () => {
    const e = explicationNotification({
      key: 'alertes_grp_critique_a_b',
      title: 'Urgent — 2 anomalies de pointage',
      subtitle: 'Chacha, Emma',
      timestamp: '2026-10-23T08:30:00.000Z',
      elements: [
        { titre: 'Entrée sans sortie', employe: 'Chacha', detail: 'Le 23/10', quand: '2026-10-23T08:30:00.000Z' },
      ],
    })
    expect(e.pourquoi).toMatch(/critiques/)
    expect(e.listeDisponible).toBe(true)
    expect(e.elements[0].employe).toBe('Chacha')
    expect(e.elements[0].quand).not.toBe('')
  })

  it('ne fabrique pas de liste quand la source ne la fournit pas', () => {
    const e = explicationNotification({ key: 'retards_2026-10-24', title: '2 retards', subtitle: 'Employés' })
    expect(e.listeDisponible).toBe(false)
    expect(e.elements).toEqual([])
    expect(e.pourquoi).toMatch(/tolérance/)
  })

  it('a un motif pour chaque famille connue, et un repli pour le reste', () => {
    expect(pourquoiNotification({ key: 'conflits_grp_1_2' })).toMatch(/absence déclarée/)
    expect(pourquoiNotification({ key: 'oublis_2026-10-24' })).toMatch(/entrée sans sortie/)
    expect(pourquoiNotification({ key: 'inconnue' })).toMatch(/point à examiner/)
  })
})

describe('radar « absence non déclarée »', () => {
  const n = { key: 'radar_1', title: 'Absence non déclarée : Emma BAYLE', subtitle: 'Aucun pointage enregistré ce jour (29/12/2026, fuseau Africa/Porto-Novo) et aucun congé/absence validé.', timestamp: '2026-12-28T23:00:00Z' }
  it('explique que le signal n’est attendu qu’après la fin prévue du poste', () => {
    const e = explicationNotification(n)
    expect(e.pourquoi).toMatch(/après l’heure de fin prévue au planning/)
    expect(e.pourquoi).toMatch(/jour travaillé non férié/)
    expect(e.pourquoi).toMatch(/Si elle arrive avant/)
    expect(e.pourquoi).not.toBe(n.subtitle)
  })
  it('nomme le salarié concerné', () => {
    const e = explicationNotification(n)
    expect(e.listeDisponible).toBe(true)
    expect(e.elements[0].employe).toBe('Emma BAYLE')
    expect(e.elements[0].detail).toMatch(/après la fin prévue/)
  })

  it('montre la photo du salarié concerné dans une annonce « absence non déclarée »', () => {
    const e = explicationNotification({
      key: 'radar_1',
      title: 'Absence non déclarée : Junior MANSTIAMINA',
      employePhotoUrl: 'https://example.test/photo.jpg',
    })
    expect(e.elements[0]).toMatchObject({ employe: 'Junior MANSTIAMINA', photoUrl: 'https://example.test/photo.jpg' })
  })

  it('sans photo, la ligne reste vide (le repli affiche les initiales)', () => {
    const e = explicationNotification({ key: 'radar_2', title: 'Absence non déclarée : Emma BAYLE' })
    expect(e.elements[0].photoUrl).toBe('')
  })
})

describe('initialesEmploye', () => {
  it('prend la première lettre des deux premiers mots', () => {
    expect(initialesEmploye('Junior MANSTIAMINA')).toBe('JM')
    expect(initialesEmploye('  emma  ')).toBe('E')
    expect(initialesEmploye('')).toBe('?')
  })
})
