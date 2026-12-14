// Les calculs du modèle existant restent inchangés ; l’interface est testée
// dans joursFeriesLesotho.test.jsx selon la nouvelle maquette choisie.
import { describe, it, expect } from 'vitest'
import { paques, deuxiemeVendrediDeJanvier, MODELES_FERIES, modeleFeries, paysAvecModele, feriesDuModele, feriesAAjouter } from '../modelesFeries'
import { SUPPORTED_COUNTRIES } from '../holidayService'
import { fichePays } from '../../data/pays'
const leJour = date => date && date.toISOString().slice(0, 10)

it('le modèle est la même donnée que le calendrier de la fiche pays', () => {
  expect(modeleFeries('BEN')).toBe(fichePays('BJ').joursFeries)
})

describe('1. le Bénin existe là où l’écran le lit', () => {
  it('il est au catalogue des pays, avec son drapeau', () => {
    const benin = SUPPORTED_COUNTRIES.find(c => c.code === 'BJ')
    expect(benin).toBeTruthy()
    expect(benin.name).toBe('Bénin')
    expect(benin.flag).toBe('🇧🇯')
  })

  it('il a un modèle, et c’est le seul pour l’instant', () => {
    expect(paysAvecModele().map(m => m.code)).toContain('BJ')
    expect(modeleFeries('BJ')).toBe(MODELES_FERIES.BJ)
    //  la casse ne doit pas faire perdre le modèle
    expect(modeleFeries('bj')).toBe(MODELES_FERIES.BJ)
  })

  it('un pays sans modèle ne rend rien, sans casser', () => {
    expect(modeleFeries('FR')).toBeNull()
    expect(modeleFeries('')).toBeNull()
    expect(modeleFeries(undefined)).toBeNull()
    expect(feriesDuModele(null, 2026)).toEqual([])
  })

  it('le modèle cite sa source légale', () => {
    expect(MODELES_FERIES.BJ.source).toContain('90-019')
    expect(MODELES_FERIES.BJ.source).toContain('2024-32')
  })
})

describe('2. Pâques tombe juste', () => {
  //  les dates publiées, recoupées sur plusieurs sources
  const attendus = {
    2024: '2024-03-31',
    2025: '2025-04-20',
    2026: '2026-04-05',
    2027: '2027-03-28',
    2028: '2028-04-16',
    2030: '2030-04-21',
    2038: '2038-04-25', //  le dimanche le plus tardif possible
  }

  it('les années de référence donnent le dimanche de Pâques', () => {
    for (const [annee, attendu] of Object.entries(attendus)) {
      expect(leJour(paques(Number(annee))), annee).toBe(attendu)
    }
  })

  it('Pâques tombe toujours un dimanche, entre le 22 mars et le 25 avril', () => {
    for (let annee = 1990; annee <= 2060; annee += 1) {
      const jour = paques(annee)
      expect(jour.getUTCDay(), String(annee)).toBe(0)
      const mois = jour.getUTCMonth()
      const quantieme = jour.getUTCDate()
      expect(mois === 2 ? quantieme >= 22 : mois === 3, String(annee)).toBe(true)
      expect(mois === 3 ? quantieme <= 25 : mois === 2, String(annee)).toBe(true)
    }
  })

  it('aucune année ne peut sortir de sa propre année', () => {
    for (let annee = 2000; annee <= 2040; annee += 1) {
      expect(paques(annee).getUTCFullYear()).toBe(annee)
    }
  })
})

describe('3. la fête des religions traditionnelles', () => {
  it('c’est le deuxième vendredi de janvier, jamais le premier', () => {
    //  2026 : le 1er janvier est un jeudi, les vendredis sont les 2, 9, 16…
    expect(leJour(deuxiemeVendrediDeJanvier(2026))).toBe('2026-01-09')
    //  2025 : vendredis 3, 10, 17 → le deuxième est le 10
    expect(leJour(deuxiemeVendrediDeJanvier(2025))).toBe('2025-01-10')
    //  2027 : vendredis 1, 8, 15 → le deuxième est le 8
    expect(leJour(deuxiemeVendrediDeJanvier(2027))).toBe('2027-01-08')
  })

  it('c’est toujours un vendredi, toujours dans la première quinzaine', () => {
    for (let annee = 2000; annee <= 2060; annee += 1) {
      const date = deuxiemeVendrediDeJanvier(annee)
      expect(date.getUTCDay(), String(annee)).toBe(5)
      expect(date.getUTCDate(), String(annee)).toBeGreaterThanOrEqual(8)
      expect(date.getUTCDate(), String(annee)).toBeLessThanOrEqual(14)
    }
  })

  it('la veille est le jeudi qui précède', () => {
    const fetes = feriesDuModele(MODELES_FERIES.BJ, 2026)
    const veille = fetes.find(f => f.nom.startsWith('Veille de la fête des religions'))
    const fete = fetes.find(f => f.nom === 'Fête annuelle des religions traditionnelles')
    expect(veille.date).toBe('2026-01-08')
    expect(fete.date).toBe('2026-01-09')
    expect(new Date(`${veille.date}T12:00:00`).getDay()).toBe(4) //  jeudi
  })
})

describe('4. ce que le modèle date pour une année', () => {
  const fetes = feriesDuModele(MODELES_FERIES.BJ, 2026)

  it('quatorze fêtes datées : six fixes, deux règles, trois mobiles et trois annoncées', () => {
    expect(fetes).toHaveLength(14)
    expect(fetes.filter(f => f.nature === 'fixe')).toHaveLength(6)
    expect(fetes.filter(f => f.nature === 'regle')).toHaveLength(2)
    expect(fetes.filter(f => f.nature === 'mobile')).toHaveLength(3)
    expect(fetes.filter(f => f.nature === 'lunaire')).toHaveLength(3)
  })

  it('la liste sort dans l’ordre du calendrier', () => {
    const dates = fetes.map(f => f.date)
    expect([...dates].sort()).toEqual(dates)
    expect(dates[0]).toBe('2026-01-01')
    expect(dates.at(-1)).toBe('2026-12-25')
  })

  it('les fêtes mobiles suivent Pâques de 2026', () => {
    //  Pâques le 5 avril 2026
    const parNom = Object.fromEntries(fetes.map(f => [f.nom, f.date]))
    expect(parNom['Lundi de Pâques']).toBe('2026-04-06')
    expect(parNom.Ascension).toBe('2026-05-14')
    expect(parNom['Lundi de Pentecôte']).toBe('2026-05-25')
  })

  it('les fêtes fixes portent leur date, et se répètent chaque année', () => {
    const parNom = Object.fromEntries(fetes.map(f => [f.nom, f]))
    expect(parNom['Fête du Nouvel An'].date).toBe('2026-01-01')
    expect(parNom['Fête du Travail'].date).toBe('2026-05-01')
    expect(parNom['Fête Nationale'].date).toBe('2026-08-01')
    expect(parNom.Assomption.date).toBe('2026-08-15')
    expect(parNom.Toussaint.date).toBe('2026-11-01')
    expect(parNom.Noël.date).toBe('2026-12-25')
    //  seules les fixes sont récurrentes : les autres se recalculent
    for (const fete of fetes) {
      expect(fete.recurrent, fete.nom).toBe(fete.nature === 'fixe')
    }
  })

  it('le 26 octobre et le 30 novembre ne sont pas fériés au Bénin', () => {
    //  abrogés par la loi 90-019 ; plusieurs sites les listent encore
    const dates = fetes.map(f => f.date)
    expect(dates).not.toContain('2026-10-26')
    expect(dates).not.toContain('2026-11-30')
    expect(fetes.some(f => /arm[eé]es/i.test(f.nom))).toBe(false)
    //  et pas de lendemain de Noël : le 26 décembre n'est pas férié
    expect(dates).not.toContain('2026-12-26')
    //  ni le dimanche de Pâques, seulement le lundi
    expect(dates).not.toContain('2026-04-05')
  })

  it('une autre année décale les mobiles et les règles, pas les fixes', () => {
    const an2027 = feriesDuModele(MODELES_FERIES.BJ, 2027)
    const parNom = Object.fromEntries(an2027.map(f => [f.nom, f.date]))
    expect(parNom['Lundi de Pâques']).toBe('2027-03-29')
    expect(parNom.Ascension).toBe('2027-05-06')
    expect(parNom['Lundi de Pentecôte']).toBe('2027-05-17')
    expect(parNom['Fête du Nouvel An']).toBe('2027-01-01')
    expect(parNom['Fête Nationale']).toBe('2027-08-01')
  })
})

describe('5. les fêtes lunaires sont annoncées, jamais calculées', () => {
  it('les trois dates publiées de 2026 sont non récurrentes et sourcées', () => {
    const fetes = feriesDuModele(MODELES_FERIES.BJ, 2026).filter(f => f.nature === 'lunaire')
    expect(fetes.map(f => [f.nom, f.date])).toEqual([
      ['Korité', '2026-03-20'], ['Tabaski', '2026-05-27'], ['Maouloud', '2026-08-25'],
    ])
    for (const fete of fetes) {
      expect(fete.recurrent).toBe(false)
      expect(fete.source).toMatch(/^https:\/\//)
      expect(['LU', 'RESUME_SEULEMENT']).toContain(fete.preuve)
    }
    expect(feriesAAjouter(MODELES_FERIES.BJ, 2026).nonCalculables).toEqual([])
  })

  it('aucune date lunaire ne fuit vers une année non documentée', () => {
    for (const annee of [2024, 2025, 2027, 2028, 2029, 2030]) {
      expect(feriesDuModele(MODELES_FERIES.BJ, annee).some(f => f.nature === 'lunaire')).toBe(false)
      const attente = feriesAAjouter(MODELES_FERIES.BJ, annee).nonCalculables
      expect(attente.map(f => f.nom)).toEqual(['Korité', 'Tabaski', 'Maouloud'])
      expect(attente.every(f => f.date === undefined)).toBe(true)
    }
  })

  it('complète le catalogue national de onze dates uniquement avec les trois absentes', () => {
    const existants = feriesDuModele(MODELES_FERIES.BJ, 2026)
      .filter(f => f.nature !== 'lunaire')
      .map(f => ({ name: f.nom, date: f.date, is_recurring: f.recurrent }))
    const plan = feriesAAjouter(MODELES_FERIES.BJ, 2026, existants)
    expect(plan.dejaPresents).toHaveLength(11)
    expect(plan.aCreer.map(f => f.nom)).toEqual(['Korité', 'Tabaski', 'Maouloud'])
  })
})

describe('6. on ne redouble jamais une fête déjà là', () => {
  it('sur un registre vide, tout est à créer', () => {
    const plan = feriesAAjouter(MODELES_FERIES.BJ, 2026, [])
    expect(plan.aCreer).toHaveLength(14)
    expect(plan.dejaPresents).toHaveLength(0)
    expect(plan.annee).toBe(2026)
  })

  it('une récurrente au bon jour et au bon mois est reconnue', () => {
    //  Noël est enregistré « 2024-12-25 », récurrent : elle vaut pour 2026
    const plan = feriesAAjouter(MODELES_FERIES.BJ, 2026, [
      { id: 'x', name: 'Noël', date: '2024-12-25', is_recurring: true },
    ])
    expect(plan.aCreer.map(f => f.nom)).not.toContain('Noël')
    expect(plan.dejaPresents.map(f => f.nom)).toContain('Noël')
    expect(plan.aCreer).toHaveLength(13)
  })

  it('une récurrente au mauvais jour ne couvre pas la fête', () => {
    const plan = feriesAAjouter(MODELES_FERIES.BJ, 2026, [
      { id: 'x', name: 'Fête Nationale', date: '1960-08-02', is_recurring: true },
    ])
    expect(plan.aCreer.map(f => f.nom)).toContain('Fête Nationale')
  })

  it('une fête datée pile au jour la couvre, même non récurrente', () => {
    const plan = feriesAAjouter(MODELES_FERIES.BJ, 2026, [
      { id: 'x', name: 'Ascension', date: '2026-05-14', is_recurring: false },
    ])
    expect(plan.aCreer.map(f => f.nom)).not.toContain('Ascension')
    expect(plan.dejaPresents.map(f => f.nom)).toContain('Ascension')
  })

  it('une fête calculée d’une autre année ne compte pas', () => {
    const plan = feriesAAjouter(MODELES_FERIES.BJ, 2026, [
      { id: 'x', name: 'Lundi de Pâques', date: '2025-04-21', is_recurring: false },
    ])
    expect(plan.aCreer.map(f => f.nom)).toContain('Lundi de Pâques')
  })

  it('chargé deux fois, le modèle ne propose plus rien la seconde fois', () => {
    const premier = feriesAAjouter(MODELES_FERIES.BJ, 2026, [])
    //  on rejoue ce que l’écran vient d’écrire en base
    const ecrites = premier.aCreer.map((f, i) => ({
      id: `n${i}`, name: f.nom, date: f.date, is_recurring: f.recurrent,
    }))
    const second = feriesAAjouter(MODELES_FERIES.BJ, 2026, ecrites)
    expect(second.aCreer).toHaveLength(0)
    expect(second.dejaPresents).toHaveLength(14)
  })

  it('un registre incomplet ne propose que le manque', () => {
    const plan = feriesAAjouter(MODELES_FERIES.BJ, 2026, [
      { id: 'a', name: 'Fête du Travail', date: '2020-05-01', is_recurring: true },
      { id: 'b', name: 'Toussaint', date: '2020-11-01', is_recurring: true },
    ])
    expect(plan.aCreer).toHaveLength(12)
    expect(plan.dejaPresents.map(f => f.nom).sort()).toEqual(['Fête du Travail', 'Toussaint'])
  })
})
