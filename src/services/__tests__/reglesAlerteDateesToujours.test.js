// src/services/__tests__/reglesAlerteDateesToujours.test.js
// ═══════════════════════════════════════════════════════════════════════════
//  FAILLE N°3 — LE MOTEUR D'ALERTE INTERROGEAIT LES RÈGLES SANS DIRE « QUAND »
//
//  Deux chargeurs coexistaient dans `hoursCalculator.js` :
//
//    chargerReglesAlerte(entrepriseId)                     ← SANS employé, SANS date
//    chargerReglesAlerteParSemaine(ent, emp, lundis)       ← complet, correct
//
//  Le premier alimentait `seuilsAlerteHebdo` ET `seuilsFixes` (le repli).
//  Or la RPC filtre sur `date_effet <= p_date` : avec `p_date = NULL`, TOUTE
//  comparaison rend NULL, donc AUCUNE règle ne remonte.
//
//  ⚠️ MESURÉ, pas supposé. Sur une vraie base, avec une activation posée
//  au 01/10/2026 :
//      activation avec date 2026-10-15  -> { active: true,  depuis: 01/10 }
//      activation avec date 2026-12-15  -> { active: true,  depuis: 01/10 }
//      activation avec date NULL        -> { active: null,  etat: 'jamais_decidee' }
//
//  Une entreprise qui coche la case dans le système versionné obtient donc,
//  côté moteur, « personne n'a jamais décidé ». Et côté écran, qui a la date,
//  « activée ». Deux vérités pour la même question.
//
//  ⚠️ CONTRE-ÉPREUVE EXIGÉE avant de coder : le test « la règle de décembre est
//  invisible sans date » doit échouer sur la version fautive, et passer après.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect, beforeEach, vi } from 'vitest'

// ── Doublures de la couche Supabase ────────────────────────────────────────
//  `resoudre` et `activationAlerte` sont espionnés pour deux raisons :
//   1. vérifier QUELLE date est transmise (le cœur du défaut) ;
//   2. simuler la base réelle, où `p_date = null` ne rend jamais de ligne.

const appelsResolution = []
const appelsActivation = []

const REGLES = {
  //  Une activation posée au 1er octobre 2026 : elle vaut pour toute date
  //  postérieure, et pour AUCUNE date nulle.
  alerte_hebdo_activee: [{ dateEffet: '2026-10-01', active: true }],
  alerte_hebdo_heures: [{ dateEffet: '2026-12-01', valeur: 50 }],
  alerte_hebdo_niveau2_heures: [],
}

vi.mock('../reglesTempsTravail', () => ({
  resoudre: vi.fn(async ({ entrepriseId, employeId, cle, date }) => {
    appelsResolution.push({ cle, date, employeId: employeId ?? null })
    //  ⚠️ Réplique fidèle du SQL : `date_effet <= NULL` n'est jamais vrai.
    if (date === null || date === undefined) {
      return { valeur: null, origine: 'aucune', dateEffet: null, majPar: null, majLe: null, verrouille: false, regleId: null }
    }
    const versions = (REGLES[cle] || []).filter((v) => v.dateEffet <= date)
    if (versions.length === 0) {
      return { valeur: null, origine: 'aucune', dateEffet: null, majPar: null, majLe: null, verrouille: false, regleId: null }
    }
    const v = versions[versions.length - 1]
    return {
      valeur: v.valeur ?? null,
      origine: v.active !== undefined ? 'entreprise' : 'entreprise',
      dateEffet: v.dateEffet,
      majPar: null,
      majLe: null,
      verrouille: false,
      regleId: 'r-' + cle,
    }
  }),
  activationAlerte: vi.fn(async ({ entrepriseId, date }) => {
    appelsActivation.push({ date })
    //  ⚠️ Réplique fidèle du SQL : sans date, « jamais décidée ».
    if (date === null || date === undefined) {
      return { active: null, etat: 'jamais_decidee', depuis: null, majPar: null, majLe: null, regleId: null }
    }
    const versions = (REGLES.alerte_hebdo_activee || []).filter((v) => v.dateEffet <= date)
    if (versions.length === 0) {
      return { active: null, etat: 'jamais_decidee', depuis: null, majPar: null, majLe: null, regleId: null }
    }
    return {
      active: true,
      etat: 'activee',
      depuis: versions[versions.length - 1].dateEffet,
      majPar: null,
      majLe: null,
      regleId: 'r-act',
    }
  }),
  ecrire: vi.fn(),
  ecrireActivationAlerte: vi.fn(),
  informations: vi.fn(),
  historique: vi.fn(),
  validerValeur: vi.fn(),
  BORNES: {},
  CLES: {},
  CLES_PERSONNALISABLES: [],
  libelleOrigine: vi.fn(),
}))

const { __internal } = await import('../hoursCalculator')
const { chargerReglesAlerte } = __internal

beforeEach(() => {
  appelsResolution.length = 0
  appelsActivation.length = 0
})

// ═══════════════════════════════════════════════════════════════════════════
describe('faille n°3 — toute lecture de règle porte une date', () => {
  it('CONTRE-ÉPREUVE — sans date, la case cochée est INVISIBLE (le défaut mesuré)', async () => {
    //  On appelle le chargeur à l'ANCIENNE manière : un seul argument.
    //  C'est exactement ce que faisait `loadOvertimeContext`.
    const ctx = await chargerReglesAlerte('ent-1')

    //  La base dit « jamais décidée » alors qu'une activation existe au 01/10.
    expect(ctx.activation.active).toBe(null)
    expect(ctx.activation.etat).toBe('jamais_decidee')

    //  Et le seuil de décembre n'est pas vu non plus.
    expect(ctx.seuil.valeur).toBe(null)
    expect(ctx.seuil.origine).toBe('aucune')

    //  La preuve du défaut : la date transmise est nulle.
    expect(appelsActivation.every((a) => a.date === null || a.date === undefined)).toBe(true)
  })

  it('avec des dates, la MÊME base rend l’activation et le seuil', async () => {
    //  `resume: true` = la lecture PONCTUELLE (« quel seuil s'applique ? »),
    //  celle que `loadOvertimeContext` a besoin de garder pour `seuilsAlerteHebdo`.
    const ctx = await chargerReglesAlerte('ent-1', 'emp-1', ['2026-12-14'], { resume: true })

    expect(ctx.activation.active).toBe(true)
    expect(ctx.activation.etat).toBe('activee')
    expect(ctx.activation.depuis).toBe('2026-10-01')

    expect(ctx.seuil.valeur).toBe(50)
    expect(ctx.seuil.dateEffet).toBe('2026-12-01')
  })

  it('aucune lecture ne part sans date — c’est l’invariant de la correction', async () => {
    await chargerReglesAlerte('ent-1', 'emp-1', ['2026-11-02', '2026-11-09'])

    expect(appelsResolution.length).toBeGreaterThan(0)
    expect(appelsActivation.length).toBeGreaterThan(0)
    //  Toutes les lectures portent une date, seuils ET activation.
    for (const a of appelsResolution) expect(a.date).toBeTruthy()
    for (const a of appelsActivation) expect(a.date).toBeTruthy()
    //  Et l'employé est transmis : une valeur personnelle verrouillée doit
    //  pouvoir primer sur celle de l'entreprise.
    expect(appelsResolution.every((a) => a.employeId === 'emp-1')).toBe(true)
  })

  it('un lundi par semaine demandée, pas une seule résolution globale', async () => {
    const ctx = await chargerReglesAlerte('ent-1', 'emp-1', ['2026-11-02', '2026-11-30'])

    expect(ctx.parSemaine).toBeInstanceOf(Map)
    expect([...ctx.parSemaine.keys()].sort()).toEqual(['2026-11-02', '2026-11-30'])
    //  Deux semaines avant décembre : le seuil de décembre n'est pas encore là.
    expect(ctx.parSemaine.get('2026-11-02').seuil.valeur).toBe(null)
    //  L'activation, elle, vaut depuis octobre : visible les deux semaines.
    expect(ctx.parSemaine.get('2026-11-02').activation.active).toBe(true)
  })

  it('les lundis sont dédoublonnés et triés : pas de requête en double', async () => {
    await chargerReglesAlerte('ent-1', 'emp-1', ['2026-11-30', '2026-11-02', '2026-11-02'])
    const dates = appelsActivation.map((a) => a.date)
    expect(dates).toEqual(['2026-11-02', '2026-11-30'])
  })

  it('un échec de lecture est SIGNALÉ, pas avalé en silence', async () => {
    //  Avant : un `catch` total rendait `null`, et le repli vide s'appliquait
    //  sans que personne ne sache qu'une lecture avait échoué.
    const { resoudre } = await import('../reglesTempsTravail')
    resoudre.mockRejectedValueOnce(new Error('réseau indisponible'))

    const ctx = await chargerReglesAlerte('ent-1', 'emp-1', ['2026-11-02', '2026-11-30'])
    //  La semaine fautive n'a pas de verdict…
    expect(ctx.parSemaine.get('2026-11-02')).toBe(null)
    //  …les autres non plus ne sont pas inventées…
    expect(ctx.echecs.length).toBeGreaterThan(0)
    //  …et l'échec est nommé.
    expect(ctx.echecs[0]).toMatchObject({ lundi: '2026-11-02' })
    expect(String(ctx.echecs[0].message)).toMatch(/réseau indisponible/)
  })

  it('sans aucun lundi, on ne lance AUCUNE requête', async () => {
    const ctx = await chargerReglesAlerte('ent-1', 'emp-1', [])
    expect(appelsResolution).toHaveLength(0)
    expect(appelsActivation).toHaveLength(0)
    expect(ctx.parSemaine.size).toBe(0)
    //  Et l'absence de règle est un fait, pas une erreur.
    expect(ctx.echecs).toEqual([])
  })
})
