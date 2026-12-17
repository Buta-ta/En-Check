import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'

vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {} }))
vi.mock('../../lib/db', () => ({ db: () => ({ from: () => ({}) }) }))

import FeatureService from '../featureService'
import PayrollService from '../payrollService'

// ═══════════════════════════════════════════════════════════════════════════
//  LE DÉFAUT EST LE PLANCHER DU PAYS — décision du fondateur, 24/10/2026
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ CE QUI ÉTAIT FAUX AVANT CE ROUND.
//
//     Une entreprise béninoise qui n'avait jamais enregistré de réglages
//     recevait `rate_normal: 25`, `rate_major: 50`. Aucun texte béninois ne
//     prévoit ces chiffres : le code du travail donne 12 % de la 41e à la
//     48e heure, puis 35 % (art. 147).
//
//     Le plancher du pays existait déjà — mais seulement comme CONTRÔLE au
//     moment d'ENREGISTRER un réglage. Jamais comme valeur APPLIQUÉE. Une
//     paie pouvait donc tourner sur un taux inventé sans que rien ne le dise.

describe('1. Le défaut des heures supplémentaires suit le pays', () => {
  it('⚠️ le Bénin donne 12 / 35 / 50 / 50, pas 25 / 50', () => {
    const { settings, provenance } = FeatureService.getDefautsOvertimePourPays('BJ')

    expect(settings.rate_normal).toBe(12)
    expect(settings.rate_major).toBe(35)
    //  ⚠️ Dimanche et férié de JOUR : 50 % (art. 147). Le 100 % du code ne
    //     vaut que la NUIT d'un dimanche ou d'un férié. Les inverser aurait
    //     payé un dimanche de jour au double du légal.
    expect(settings.rate_sunday).toBe(50)
    expect(settings.rate_holiday).toBe(50)

    expect(provenance.origine).toBe('plancher_pays')
    expect(provenance.plancher_applique).toBe(true)
    //  La source est citée : un taux légal sans son article n'est pas vérifiable.
    expect(provenance.source).toBeTruthy()
  })

  it('un pays sans règle garde le défaut produit, et le DIT', () => {
    //  ⚠️ Un pays non tranché ne justifie pas d'inventer un plancher. On
    //     retombe sur le défaut du produit — mais `plancher_applique: false`
    //     empêche de le présenter comme un taux légal.
    const { settings, provenance } = FeatureService.getDefautsOvertimePourPays('ZZ')

    expect(settings.rate_normal).toBe(25)
    expect(provenance.origine).toBe('defaut_produit')
    expect(provenance.plancher_applique).toBe(false)
    expect(provenance.motif).toBeTruthy()
  })

  it('sans pays du tout, le repli est le défaut produit', () => {
    const { settings, provenance } = FeatureService.getDefautsOvertimePourPays(null)
    expect(settings.rate_normal).toBe(25)
    expect(provenance.plancher_applique).toBe(false)
  })

  it('⚠️ un plancher ABSENT ne devient jamais 0 %', () => {
    //  ⚠️ C'est le piège de ce genre de fonction : `p.dimanche` vaut `null`
    //     quand le pays ne fixe pas le dimanche. Écrire 0 % supprimerait la
    //     majoration pour cause de silence du texte. On garde le repli.
    const { settings } = FeatureService.getDefautsOvertimePourPays('BJ')
    for (const cle of ['rate_normal', 'rate_major', 'rate_sunday', 'rate_holiday']) {
      expect(settings[cle]).toBeGreaterThan(0)
    }
  })

  it('elle ne touche à RIEN d’autre que les quatre taux', () => {
    //  Les seuils d'alerte ne sont pas des taux légaux : la décision du
    //  24/10/2026 sur les 48 h tient toujours.
    const { settings } = FeatureService.getDefautsOvertimePourPays('BJ')
    expect(settings.weekly_threshold).toBe(48)
    expect(settings.weekly_threshold_major).toBeNull()
    expect(settings.alerte_hebdo_activee).toBe(false)
    expect(settings.calculation_mode).toBe('daily')
  })
})

describe('2. Un réglage enregistré n’est jamais écrasé', () => {
  it('⚠️ 25 % CHOISI reste 25 % : seul le défaut change', () => {
    //  ⚠️ C'est la difference entre « défaut » et « plancher obligatoire ».
    //     Le fondateur a demandé que le DÉFAUT soit le plancher du pays, pas
    //     qu'on réécrive les réglages existants — ce serait modifier une paie
    //     passée sans le dire.
    const code = readFileSync(new URL('../featureService.js', import.meta.url), 'utf8')
    //  Le défaut pays est fusionné AVANT les données enregistrées.
    expect(code).toContain('...defauts.settings, ...(data || {})')
  })
})

describe('3. Le bulletin peut dire d’où vient son taux', () => {
  it('sans réglages connus, l’origine est déclarée inconnue, jamais inventée', () => {
    const o = PayrollService.origineTaux({ rate_normal: 12 })
    expect(o.origine).toBe('inconnue')
    expect(o.source).toBeNull()
  })

  it('le plancher du pays est tracé, avec sa source', () => {
    const o = PayrollService.origineTaux({
      rate_normal: 12,
      __defauts: { origine: 'plancher_pays', plancher_applique: true, source: 'Code du travail, art. 147', pays: 'BJ' },
    })
    expect(o.origine).toBe('plancher_pays')
    expect(o.source).toContain('art. 147')
    expect(o.pays).toBe('BJ')
  })

  it('⚠️ chaque ligne d’heure supplémentaire porte son origine', () => {
    //  ⚠️ Un taux de 12 % parce que la loi le dit et un taux de 25 % parce
    //     que c'est le défaut d'usine ne s'affichent pas de la même façon.
    //     Une ligne sans `source_taux` rend le bulletin inexpliquable.
    const code = readFileSync(new URL('../payrollService.js', import.meta.url), 'utf8')
    const bloc = code.slice(code.indexOf('static calculateOvertimePay'), code.indexOf('static calculateHourlySalary('))
    const lignes = bloc.match(/(?:lines|lignes)\.push\(\{/g) || []
    const origines = bloc.match(/source_taux: origine,/g) || []
    expect(lignes.length).toBeGreaterThan(0)
    expect(origines.length).toBe(lignes.length)
  })
})
