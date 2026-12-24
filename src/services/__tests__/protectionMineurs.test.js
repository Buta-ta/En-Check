import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { fenetrePointagesTransition } from '../../components/planning/preparation/pointagesTransition'
import ControleProtectionMineurs from '../../components/ControleProtectionMineurs'
import { ageAuJour, analyserProtectionMineurs, reglesProtectionMineurs } from '../protectionMineurs'

const badge = (jour, heure, check_type, id = 'e1') => ({ id: `${jour}-${heure}-${check_type}`, employee_id: id, check_type, check_time: `${jour}T${heure}:00+01:00` })

describe('protection des mineurs', () => {
  it('lit les seuils dans la fiche juridique béninoise et ne les extrapole pas', () => {
    expect(reglesProtectionMineurs('BJ')).toMatchObject({ reposMinimumHeures: 12, heureNuitDebut: 21, heureNuitFin: 5, articleRepos: 'art. 155', articleNuit: 'art. 153' })
    expect(reglesProtectionMineurs('FR')).toBeNull()
  })

  it('calcule l’âge au jour des faits, avec majorité à la date anniversaire', () => {
    expect(ageAuJour('2009-06-10', '2026-06-09')).toBe(16)
    expect(ageAuJour('2008-03-03', '2026-03-03')).toBe(18)
    expect(ageAuJour(null, '2026-01-01')).toBeNull()
  })

  it('signale le repos inférieur à 12 h et le travail de nuit sur les pointages', () => {
    const pointages = [
      badge('2026-03-02', '13:00', 'in'), badge('2026-03-02', '22:00', 'out'),
      badge('2026-03-03', '07:00', 'in'), badge('2026-03-03', '12:00', 'out'),
      badge('2026-03-04', '04:00', 'in'), badge('2026-03-04', '06:00', 'out'),
    ]
    const result = analyserProtectionMineurs({ pointages, dateNaissance: '2009-01-01', fuseau: 'Africa/Porto-Novo', ...reglesProtectionMineurs('BJ') })
    expect(result.reposCourts).toHaveLength(1)
    expect(result.reposCourts[0].reposHeures).toBe(9)
    expect(result.travailNuit).toHaveLength(1)
    expect(result.travailNuit[0].minutesNuit).toBe(60)
  })

  it('garde la bonne fenêtre de pointages versionnés pour analyser les journées voisines', () => {
    const fenetre = fenetrePointagesTransition('2026-03-03', '2026-03-03')
    expect(fenetre.debutBadges).toBe('2026-02-22')
    expect(fenetre.finBadgesExclusive).toBe('2026-03-13')
    const result = analyserProtectionMineurs({
      pointages: [badge('2026-03-02', '13:00', 'in'), badge('2026-03-02', '22:00', 'out'), badge('2026-03-03', '07:00', 'in'), badge('2026-03-03', '12:00', 'out')],
      dateNaissance: '2009-01-01', fuseau: 'Africa/Porto-Novo', jusqua: '2026-03-03', ...reglesProtectionMineurs('BJ'),
    })
    expect(result.reposCourts[0].reposHeures).toBe(9)
  })

  it('ne qualifie pas un salarié sans date de naissance comme mineur', () => {
    const result = analyserProtectionMineurs({
      pointages: [badge('2026-03-02', '22:00', 'in'), badge('2026-03-03', '01:00', 'out')],
      dateNaissance: null, fuseau: 'Africa/Porto-Novo', ...reglesProtectionMineurs('BJ'),
    })
    expect(result.reposCourts).toEqual([])
    expect(result.travailNuit).toEqual([])
  })

  it('signale des données incomplètes sans inventer une infraction ni une conformité', () => {
    const result = analyserProtectionMineurs({
      pointages: [badge('2026-03-02', '22:00', 'in')],
      dateNaissance: '2009-01-01', fuseau: 'Africa/Porto-Novo', jusqua: '2026-03-02', ...reglesProtectionMineurs('BJ'),
    })
    expect(result.reposCourts).toEqual([])
    expect(result.travailNuit).toEqual([])
    expect(result.incomplets).toContain('2026-03-02')
  })

  it('n’applique pas le contrôle après 18 ans et affiche le bouclier seulement au mineur', () => {
    const pointages = [badge('2026-03-03', '01:00', 'in'), badge('2026-03-03', '04:00', 'out')]
    expect(analyserProtectionMineurs({ pointages, dateNaissance: '2008-03-03', fuseau: 'Africa/Porto-Novo', jusqua: '2026-03-03', ...reglesProtectionMineurs('BJ') }).travailNuit).toEqual([])
    const props = { employe: { first_name: 'Awa', last_name: 'Test', date_of_birth: '2009-01-01', enterprises: { country_code: 'BJ' } }, date: '2026-03-03', analyse: { reposCourts: [], travailNuit: [], incomplets: [] } }
    const mineur = renderToStaticMarkup(createElement(ControleProtectionMineurs, props))
    const majeur = renderToStaticMarkup(createElement(ControleProtectionMineurs, { ...props, employe: { ...props.employe, date_of_birth: '2008-03-03' } }))
    expect(mineur).toContain('Protection des mineurs')
    expect(majeur).toBe('')
  })
})
