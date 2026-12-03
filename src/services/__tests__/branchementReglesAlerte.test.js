// src/services/__tests__/branchementReglesAlerte.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🔌 LOT 2b — LE SEUIL D'ALERTE LIT LA TABLE VERSIONNÉE
//
// La règle du branchement, et c'est elle qu'on teste :
//   · une règle versionnée fait AUTORITÉ dès qu'elle existe ;
//   · sans règle, on retombe EXACTEMENT sur le comportement d'avant — pas de
//     « petite amélioration » glissée dans une bascule ;
//   · si la migration n'est pas installée, rien ne casse : repli silencieux ;
//   · la PAIE ne dépend pas de cette lecture : mêmes réglages, mêmes montants.
//
// ⚠️ Valeurs FICTIVES (45 h, 48 h, 50 h). Aucune n'est une règle légale.
// ═══════════════════════════════════════════════════════════════════════════

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const resoudre = vi.fn()
const activationAlerte = vi.fn()

vi.mock('../reglesTempsTravail', () => ({
  resoudre: (...args) => resoudre(...args),
  activationAlerte: (...args) => activationAlerte(...args),
}))

//  Par défaut : aucune décision d'activation. « Jamais décidée » n'est pas
//  « désactivée » — c'est ce `null` qui autorise le repli sur la case d'avant.
const JAMAIS_DECIDEE = { active: null, etat: 'jamais_decidee', dateEffet: null }

const activation = (active, dateEffet = '2026-11-03') => ({
  active,
  etat: active ? 'activee' : 'desactivee',
  dateEffet,
})

const FeatureService = (await import('../featureService')).default
const { __internal } = await import('../hoursCalculator')
const { evaluerSeuilsHebdo } = await import('../plafondHebdomadaire')

const { seuilsAlerteHebdo, chargerReglesAlerte, loadOvertimeContext } = __internal

const H = (h) => h * 3600

const reglage = (valeur, activee = true, majeur = null) => ({
  settings: {
    ...FeatureService.getDefaultOvertimeSettings(),
    weekly_threshold: valeur,
    weekly_threshold_major: majeur,
    alerte_hebdo_activee: activee,
  },
  provenance: { origine: 'entreprise', motif: 'test' },
})

const regle = (valeur, origine = 'entreprise', dateEffet = '2026-09-01') => ({
  valeur, origine, dateEffet, majPar: 'admin-1', majLe: '2026-09-01T10:00:00Z', verrouille: false, regleId: 'r1',
})

const aucune = { valeur: null, origine: 'aucune', dateEffet: null }

beforeEach(() => {
  resoudre.mockReset()
  resoudre.mockResolvedValue({ ...aucune })
  activationAlerte.mockReset()
  activationAlerte.mockResolvedValue({ ...JAMAIS_DECIDEE })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Sans règle versionnée : le comportement d’avant, à l’identique', () => {
  it('case cochée + réglage 48 h : seuil 48, alerte active — comme avant le lot', () => {
    const seuils = seuilsAlerteHebdo(reglage(48, true), { seuil: aucune, niveau2: aucune })

    expect(seuils.actif).toBe(true)
    expect(seuils.seuil).toBe(48)
    expect(seuils.sourceValeur).toBe('reglage_entreprise')
  })

  it('case décochée : toujours muet, malgré un seuil présent', () => {
    const seuils = seuilsAlerteHebdo(reglage(48, false), { seuil: aucune, niveau2: aucune })
    expect(seuils.actif).toBe(false)
    expect(seuils.seuil).toBeNull()
  })

  it('sans contexte de règles du tout, on ne casse rien', () => {
    const seuils = seuilsAlerteHebdo(reglage(45, true), null)
    expect(seuils.actif).toBe(true)
    expect(seuils.seuil).toBe(45)
  })
})

describe('Avec une règle versionnée : elle fait autorité', () => {
  it('la règle de 45 h l’emporte sur le réglage de 48 h', () => {
    const seuils = seuilsAlerteHebdo(reglage(48, true), { seuil: regle(45), niveau2: aucune })

    expect(seuils.seuil).toBe(45)
    expect(seuils.sourceValeur).toBe('table_versionnee')
    expect(seuils.source).toBe('entreprise')
    expect(seuils.dateEffetRegle).toBe('2026-09-01')
  })

  it('une règle personnelle est nommée comme telle, pas comme une règle d’entreprise', () => {
    const seuils = seuilsAlerteHebdo(reglage(48, true), {
      seuil: regle(38, 'employe'),
      niveau2: aucune,
    })
    expect(seuils.seuil).toBe(38)
    expect(seuils.source).toBe('employe')
  })

  it('le second niveau vient aussi de la table quand il y existe', () => {
    const seuils = seuilsAlerteHebdo(reglage(48, true, 50), {
      seuil: regle(45),
      niveau2: regle(52),
    })
    expect(seuils.seuilMajeur).toBe(52)
  })

  it('la case reste la preuve : une règle sans activation n’alerte pas', () => {
    const seuils = seuilsAlerteHebdo(reglage(48, false), { seuil: regle(45), niveau2: aucune })
    expect(seuils.actif).toBe(false)
    expect(seuils.seuil).toBeNull()
    expect(seuils.seuilPropose).toBe(45)
  })

  it('une semaine de 50 h déclenche sur la règle de 45 h, pas sur le 48 h hérité', () => {
    const seuils = seuilsAlerteHebdo(reglage(48, true), { seuil: regle(45), niveau2: aucune })
    const semaines = [{ debut: '2026-10-05', fin: '2026-10-11', secondes: H(50), joursTravailles: 5, joursDansLaPeriode: 7 }]

    //  La primitive qui décide, pas une réimplémentation dans le test.
    const evaluation = evaluerSeuilsHebdo({ semaines, ...seuils })
    expect(evaluation.seuil).toBe(45)
    expect(evaluation.nb_depassees).toBe(1)
    expect(evaluation.semaines[0].depassement_heures).toBe(5)
  })
})

describe('Si la migration n’est pas installée', () => {
  it('la lecture échoue SANS BRUIT, et l’échec est NOMMÉ (faille n°3)', async () => {
    resoudre.mockRejectedValue(new Error('PGRST202 function not found'))
    //  ⚠️ Avant, la fonction rendait `null` : impossible de distinguer
    //  « aucune règle » d'« une lecture a échoué ». Ces deux-là ne se
    //  corrigent pas de la même façon, donc on ne les confond plus.
    const ctx = await chargerReglesAlerte('ent-fictive', null, ['2026-11-02'])
    expect(ctx.echecs).toHaveLength(1)
    expect(ctx.echecs[0].lundi).toBe('2026-11-02')
    expect(String(ctx.echecs[0].message)).toMatch(/PGRST202/)
    //  Et aucune règle n'est inventée pour autant.
    expect(ctx.parSemaine.get('2026-11-02')).toBeNull()
  })

  it('le calcul retombe alors sur le réglage existant', async () => {
    resoudre.mockRejectedValue(new Error('PGRST202'))
    vi.spyOn(FeatureService, 'hasFeature').mockResolvedValue(false)
    vi.spyOn(FeatureService, 'getOvertimeSettingsAvecOrigine').mockResolvedValue(reglage(48, true))
    vi.spyOn(FeatureService, 'loadSchedules').mockResolvedValue([])

    //  `loadOvertimeContext` ne lit PLUS les règles (faille n°3) : la date
    //  n'est pas connue à ce stade. Les réglages de paie, eux, sont inchangés.
    const ctx = await loadOvertimeContext('ent-fictive')
    expect(ctx.reglageHebdo).toBeTruthy()
    expect(ctx).not.toHaveProperty('reglesAlerte')

    const seuils = seuilsAlerteHebdo(ctx.reglageHebdo, null)
    expect(seuils.actif).toBe(true)
    expect(seuils.seuil).toBe(48)
  })
})

describe('La paie ne dépend pas de cette lecture', () => {
  it('les réglages de paie sont identiques avec ou sans règle versionnée', async () => {
    vi.spyOn(FeatureService, 'hasFeature').mockResolvedValue(true)
    vi.spyOn(FeatureService, 'getOvertimeSettingsAvecOrigine').mockResolvedValue(reglage(48, true))
    vi.spyOn(FeatureService, 'loadSchedules').mockResolvedValue([])

    resoudre.mockResolvedValue({ ...aucune })
    const sansRegle = await loadOvertimeContext('ent-fictive')
    const reglesSans = await chargerReglesAlerte('ent-fictive', null, ['2026-11-02'], { resume: true })

    resoudre.mockImplementation(({ cle }) =>
      Promise.resolve(cle === 'alerte_hebdo_heures' ? regle(45) : { ...aucune }),
    )
    const avecRegle = await loadOvertimeContext('ent-fictive')
    const reglesAvec = await chargerReglesAlerte('ent-fictive', null, ['2026-11-02'], { resume: true })

    //  La paie voit la MÊME chose ; seule l'alerte change de source.
    expect(avecRegle.overtimeSettings).toEqual(sansRegle.overtimeSettings)
    expect(seuilsAlerteHebdo(avecRegle.reglageHebdo, reglesAvec).seuil).toBe(45)
    expect(seuilsAlerteHebdo(sansRegle.reglageHebdo, reglesSans).seuil).toBe(48)
  })

  it('la règle est lue AVEC une date et l’employé demandé (faille n°3)', async () => {
    //  ⚠️ Ce test disait l'inverse : « sans employé inventé », et surtout
    //  SANS DATE. C'était le défaut reproduit en test : `date_effet <= NULL`
    //  ne rend jamais rien, donc la règle versionnée était invisible.
    resoudre.mockResolvedValue({ ...aucune })
    await chargerReglesAlerte('ent-42', 'emp-7', ['2026-11-02'])

    const appels = resoudre.mock.calls.map(([arg]) => arg)
    expect(appels).toEqual([
      { entrepriseId: 'ent-42', employeId: 'emp-7', cle: 'alerte_hebdo_heures', date: '2026-11-02' },
      { entrepriseId: 'ent-42', employeId: 'emp-7', cle: 'alerte_hebdo_niveau2_heures', date: '2026-11-02' },
    ])
    //  L'activation est lue à la MÊME date. Sans elle, la RPC rend
    //  « jamais décidée » alors qu'une activation existe.
    expect(activationAlerte).toHaveBeenCalledWith({ entrepriseId: 'ent-42', date: '2026-11-02' })
  })
})


describe('G5-bis : l’activation versionnée fait autorité', () => {
  it('activée dans la table : elle allume l’alerte même si la case d’avant est décochée', () => {
    const seuils = seuilsAlerteHebdo(reglage(48, false), {
      seuil: regle(45),
      niveau2: aucune,
      activation: activation(true),
    })

    expect(seuils.actif).toBe(true)
    expect(seuils.seuil).toBe(45)
    expect(seuils.alerteActivee).toBe(true)
    expect(seuils.sourceActivation).toBe('table_versionnee')
    expect(seuils.dateEffetActivation).toBe('2026-11-03')
    expect(seuils.activationJamaisDecidee).toBe(false)
  })

  it('désactivée dans la table : elle éteint l’alerte même si la case d’avant est cochée', () => {
    const seuils = seuilsAlerteHebdo(reglage(48, true), {
      seuil: regle(45),
      niveau2: aucune,
      activation: activation(false),
    })

    expect(seuils.actif).toBe(false)
    expect(seuils.seuil).toBeNull()
    //  Le motif dit la vérité : ce n'est pas « la case n'est pas cochée »,
    //  c'est une décision enregistrée. Deux choses différentes.
    expect(seuils.motif).toMatch(/décision enregistrée/)
    expect(seuils.sourceActivation).toBe('table_versionnee')
  })

  it('jamais décidée : repli EXACT sur la case d’avant, et c’est dit', () => {
    const seuils = seuilsAlerteHebdo(reglage(48, true), {
      seuil: aucune,
      niveau2: aucune,
      activation: null,
    })

    expect(seuils.actif).toBe(true)
    expect(seuils.seuil).toBe(48)
    expect(seuils.sourceActivation).toBe('reglage_entreprise')
    expect(seuils.activationJamaisDecidee).toBe(true)
    expect(seuils.dateEffetActivation).toBeNull()
  })

  it('une activation d’entreprise sans seuil n’allume rien : le seuil reste la condition de fond', () => {
    const seuils = seuilsAlerteHebdo(
      { settings: { ...FeatureService.getDefaultOvertimeSettings(), weekly_threshold: null, alerte_hebdo_activee: false }, provenance: { origine: 'defaut_produit' } },
      { seuil: aucune, niveau2: aucune, activation: activation(true) },
    )
    expect(seuils.actif).toBe(false)
    expect(seuils.motif).toMatch(/aucun seuil/)
  })

  it('une panne de la RPC d’activation ne prive pas du seuil lisible', async () => {
    resoudre.mockResolvedValue(regle(45))
    activationAlerte.mockRejectedValue(new Error('réseau indisponible'))

    const ctx = await chargerReglesAlerte('ent-42', null, ['2026-11-02'], { resume: true })
    //  Le seuil reste lisible : une panne d'activation ne l'emporte pas.
    expect(ctx.seuil.valeur).toBe(45)
    //  L'activation, elle, est absente — et l'échec est nommé, pas silencieux.
    expect(ctx.echecs).toHaveLength(1)
    //  Le moteur retombe alors sur le réglage d'entreprise : 48.
    const seuils = seuilsAlerteHebdo(reglage(48, true), ctx)
    expect(seuils.seuil).toBe(45)
  })

  it('la lecture de l’activation porte la DATE, pas l’employé', async () => {
    //  L'activation est une décision d'ENTREPRISE (`encheck_regle_ecrire`
    //  refuse de la personnaliser). Elle n'a donc pas d'employé — mais elle
    //  a une date, et c'est elle qui manquait.
    await chargerReglesAlerte('ent-7', 'emp-1', ['2026-11-09'])
    expect(activationAlerte).toHaveBeenCalledWith({ entrepriseId: 'ent-7', date: '2026-11-09' })
  })
})
