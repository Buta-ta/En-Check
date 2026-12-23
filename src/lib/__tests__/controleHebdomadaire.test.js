import { describe, expect, it } from 'vitest'
import { evaluerControleSemaine } from '../controleHebdomadaire'

const resoudre = (debut, seuil = 60, source = 'entreprise') => ({
  lundi_regle: debut,
  seuil,
  source,
  resolu: true,
})

const semaine = (debut, fin, options = {}) => ({
  debut,
  fin,
  lundi_regle: debut,
  heures: 42,
  depasse: false,
  depassement_heures: 0,
  joursEchues: 7,
  joursDansLaPeriode: 7,
  partielle: false,
  a_venir: false,
  regle_resolue: true,
  seuil_applique: 60,
  seuil_source: 'entreprise',
  ...options,
})

const controle = (sem, extra = {}) => evaluerControleSemaine({
  semaine: sem,
  plafond: {
    aujourd_hui: '2026-12-23',
    seuils_par_semaine: [resoudre(sem.lundi_regle || sem.debut)],
    ...extra,
  },
})

describe('contrôle des heures supplémentaires par semaine', () => {
  it('ne confirme une semaine passée que si la semaine, la règle et les données concordent', () => {
    const sem = semaine('2026-12-14', '2026-12-20')
    const resultat = controle(sem)

    expect(resultat).toMatchObject({
      etat: 'verifie_sans_depassement',
      libelle: 'Vérifié',
      heures: 42,
      seuil: 60,
      depassement: 0,
    })
    expect(resultat.resume).toContain('aucun dépassement du seuil d’alerte')
    expect(resultat.details).toContain('ne prouve ni leur exhaustivité ni une conformité juridique')
  })

  it('garde une semaine en cours « Non vérifié » quand aucun dépassement n’est encore constaté', () => {
    const sem = semaine('2026-12-21', '2026-12-27', {
      heures: 18,
      joursEchues: 2,
      partielle: true,
    })
    const resultat = controle(sem)

    expect(resultat).toMatchObject({
      etat: 'non_verifie',
      libelle: 'Non vérifié',
      resume: 'Vérification en fin de semaine.',
      seuil: 60,
      heures: 18,
    })
  })

  it('ne transforme pas une règle absente ou non résolue en résultat vérifié', () => {
    const sansResolution = semaine('2026-12-14', '2026-12-20', { regle_resolue: false })
    expect(controle(sansResolution).etat).toBe('non_verifie')

    const resolutionAbsente = semaine('2026-12-14', '2026-12-20')
    expect(controle(resolutionAbsente, { seuils_par_semaine: [] }).etat).toBe('non_verifie')
  })

  it('refuse un seuil non appliqué, même si une valeur globale est proposée', () => {
    const sansSeuil = semaine('2026-12-14', '2026-12-20', { seuil_applique: null })
    const resultat = controle(sansSeuil, {
      seuil: 60,
      seuils_par_semaine: [{ ...resoudre('2026-12-14'), seuil: null }],
    })

    expect(resultat.etat).toBe('non_verifie')
    expect(resultat.seuil).toBeNull()
    expect(resultat.resume).toContain('Aucun seuil d’alerte applicable')
  })

  it('refuse une règle datée pour un autre lundi que celui de la semaine affichée', () => {
    const sem = semaine('2026-12-14', '2026-12-20', { lundi_regle: '2026-12-07' })
    const resultat = controle(sem, {
      seuils_par_semaine: [{ ...resoudre('2026-12-07'), seuil: 60 }],
    })

    expect(resultat.etat).toBe('non_verifie')
    expect(resultat.resume).toContain('pas rattachée au lundi de cette semaine')
  })

  it('recalcule le dépassement et refuse des indicateurs contradictoires', () => {
    const resultatContradictoire = semaine('2026-12-14', '2026-12-20', {
      heures: 61,
      depasse: false,
      depassement_heures: 0,
    })
    expect(controle(resultatContradictoire).etat).toBe('non_verifie')
  })

  it('reconnaît un dépassement déjà établi sans prétendre que la semaine en cours est terminée', () => {
    const sem = semaine('2026-12-21', '2026-12-27', {
      heures: 64,
      depasse: true,
      depassement_heures: 4,
      joursEchues: 3,
      partielle: true,
    })
    const resultat = controle(sem)

    expect(resultat).toMatchObject({
      etat: 'depassement_en_cours',
      libelle: 'Dépassement constaté',
      depassement: 4,
    })
    expect(resultat.resume).toContain('La semaine n’est pas terminée')
  })

  it('ne prononce aucun verdict sur une semaine à venir', () => {
    const sem = semaine('2026-12-28', '2027-01-03', {
      heures: 0,
      joursEchues: 0,
      partielle: true,
      a_venir: true,
    })
    expect(controle(sem).etat).toBe('a_venir')
  })

  it('ne déclare pas vérifiée une semaine passée partiellement couverte', () => {
    const sem = semaine('2026-12-07', '2026-12-13', {
      joursEchues: 5,
      partielle: true,
    })
    expect(controle(sem).etat).toBe('non_verifie')
  })
})
