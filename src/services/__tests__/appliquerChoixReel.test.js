/**
 * « CES CHOIX S'APPLIQUENT AUX BULLETINS SUIVANTS » — est-ce vrai ?
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * L'écran du simulateur l'affirme. Mesure du 09/12/2026 : c'était FAUX.
 *
 *   - `payroll_rule_choices` n'était lu par AUCUN service de paie ;
 *   - la paie réelle ne lit qu'une chose pour la base ITS :
 *     `payroll_settings.custom_tax_rules.charges_deductibles`
 *     (TaxationService, l. 157 : `posees.charges_deductibles`).
 *
 * Un choix enregistré dans `payroll_rule_choices` ne changeait donc aucun
 * bulletin à venir. L'écran promettait un effet qu'il n'avait pas.
 *
 * CE QUE CES TESTS EXIGENT
 * ------------------------
 *   1. choisir une base ITS écrit VRAIMENT dans `custom_tax_rules`, par
 *      l'écrivain unique (`saveCustomTaxRules`), jamais en direct ;
 *   2. les charges écrites sont les codes RÉELS de l'entreprise ;
 *   3. un choix laissé à la recommandation n'écrit RIEN ;
 *   4. la promesse affichée dépend de ce qui a réellement été écrit — une
 *      phrase, pas un espoir.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

const ecrits = []
let reglesActuelles = { charges_deductibles: [] }
let echecEcriture = null

vi.mock('../payrollService', () => ({
  default: {
    saveCustomTaxRules: async (entrepriseId, rules, expected) => {
      if (echecEcriture) throw echecEcriture
      ecrits.push({ entrepriseId, rules, expected })
      return true
    },
  },
}))
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: () => {
      const c = {
        select: () => c, eq: () => c, in: () => c, update: () => c,
        insert: async () => ({ error: null }),
        maybeSingle: async () => ({ data: null, error: null }),
        then: (r) => Promise.resolve({ data: [], error: null }).then(r),
      }
      return c
    },
  },
}))

const { conserverChoixPaiement } = await import('../appliquerChoixPaiement')

const COTISATIONS_EN_NOUS = [
  { contribution_code: 'CNSS', rate_employee: 3.6 },
  { contribution_code: 'VPS', rate_employee: 0 },
]

beforeEach(() => {
  ecrits.length = 0
  reglesActuelles = { charges_deductibles: [] }
  echecEcriture = null
})

describe('1. Choisir « brut − CNSS » écrit vraiment dans la paie', () => {
  it('les charges écrites sont le code RÉEL, pas un code inventé', async () => {
    const r = await conserverChoixPaiement({
      entrepriseId: 'ent',
      choix: { its_base: { valeur: 'brut_cnss' } },
      reglesActuelles,
      contributions: COTISATIONS_EN_NOUS,
    })

    expect(ecrits).toHaveLength(1)
    expect(ecrits[0].rules.charges_deductibles).toEqual(['CNSS'])
    expect(ecrits[0].rules.charges_deductibles).not.toContain('CNSS_SAL')
    expect(r.ecrit).toBe(true)
  })

  it('le reste des règles actuelles est PRÉSERVÉ, pas écrasé', async () => {
    reglesActuelles = { charges_deductibles: [], abattement_percent: 20, impots: ['x'] }
    await conserverChoixPaiement({
      entrepriseId: 'ent',
      choix: { its_base: { valeur: 'brut_cnss' } },
      reglesActuelles,
      contributions: COTISATIONS_EN_NOUS,
    })
    expect(ecrits[0].rules.abattement_percent).toBe(20)
    expect(ecrits[0].rules.impots).toEqual(['x'])
  })

  it('l’écrivain reçoit l’instantané de départ (garde de concurrence)', async () => {
    reglesActuelles = { charges_deductibles: [], abattement_percent: 20 }
    await conserverChoixPaiement({
      entrepriseId: 'ent',
      choix: { its_base: { valeur: 'brut_cnss' } },
      reglesActuelles,
      contributions: COTISATIONS_EN_NOUS,
    })
    expect(ecrits[0].expected).toBe(reglesActuelles)
  })
})

describe('2. Ce qui ne doit PAS écrire', () => {
  it('« brut » (la recommandation, donc D1) n’écrit rien quand c’est déjà le cas', async () => {
    const r = await conserverChoixPaiement({
      entrepriseId: 'ent',
      choix: { its_base: { valeur: 'brut' } },
      reglesActuelles: { charges_deductibles: [] },
      contributions: COTISATIONS_EN_NOUS,
    })
    expect(ecrits).toHaveLength(0)
    expect(r.ecrit).toBe(false)
  })

  it('un choix absent n’écrit rien', async () => {
    const r = await conserverChoixPaiement({
      entrepriseId: 'ent', choix: {}, reglesActuelles, contributions: COTISATIONS_EN_NOUS,
    })
    expect(ecrits).toHaveLength(0)
    expect(r.ecrit).toBe(false)
  })

  it('une entreprise sans cotisation CNSS n’écrit pas une déduction vide', async () => {
    //  Écrire `charges_deductibles: []` alors que l'utilisateur a choisi
    //  « brut − CNSS » serait lui faire croire que le choix s'applique.
    const r = await conserverChoixPaiement({
      entrepriseId: 'ent',
      choix: { its_base: { valeur: 'brut_cnss' } },
      reglesActuelles: { charges_deductibles: [] },
      contributions: [{ contribution_code: 'PVID' }],
    })
    expect(ecrits).toHaveLength(0)
    expect(r.ecrit).toBe(false)
    expect(r.avertissement).toMatch(/aucune cotisation/i)
  })

  it('la vapeur oscille : écrire deux fois la même chose n’écrit qu’une fois', async () => {
    reglesActuelles = { charges_deductibles: ['CNSS'] }
    const r = await conserverChoixPaiement({
      entrepriseId: 'ent',
      choix: { its_base: { valeur: 'brut_cnss' } },
      reglesActuelles,
      contributions: COTISATIONS_EN_NOUS,
    })
    expect(ecrits).toHaveLength(0)
    expect(r.ecrit).toBe(false)
  })
})

describe('3. Une variante « usage » ne devient pas la loi en silence', () => {
  it('choisir « brut − CNSS » (usage, non sourcé) écrit ET avertit', async () => {
    const r = await conserverChoixPaiement({
      entrepriseId: 'ent',
      choix: { its_base: { valeur: 'brut_cnss', ecart: { ecartIts: -1441 } } },
      reglesActuelles,
      contributions: COTISATIONS_EN_NOUS,
    })
    //  Elle s'applique vraiment — c'est le but d'a2. Mais elle se déclare.
    expect(r.ecrit).toBe(true)
    expect(r.avertissement).toMatch(/pas sourcée/i)
    //  ⚠️ Et elle CHIFFRE : un usage sans montant ne dit rien.
    expect(r.avertissement).toMatch(/-1441 F/)
  })

  it('la base « brut » (sourcée, CGI art. 122-123) n’avertit pas', async () => {
    //  On part d'une CNSS déduite pour forcer une ÉCRITURE, puis on revient
    //  à « brut » : c'est le retour à la base sourcée qui doit être silencieux.
    const r = await conserverChoixPaiement({
      entrepriseId: 'ent',
      choix: { its_base: { valeur: 'brut' } },
      reglesActuelles: { charges_deductibles: ['CNSS'] },
      contributions: COTISATIONS_EN_NOUS,
    })
    expect(r.ecrit).toBe(true)
    expect(r.avertissement).toBeNull()
  })

  it('l’état « sourcé » se lit dans le catalogue, pas dans ce que le client envoie', async () => {
    //  Le client prétend que sa variante est sourcée : on ne le croit pas.
    const r = await conserverChoixPaiement({
      entrepriseId: 'ent',
      choix: { its_base: { valeur: 'brut_cnss', etat: 'sourcee' }, },
      reglesActuelles,
      contributions: COTISATIONS_EN_NOUS,
    })
    expect(r.avertissement).toMatch(/pas sourcée/i)
  })
})

describe('4. La promesse affichée dit ce qui s’est passé', () => {
  it('si rien n’a été écrit, la phrase ne promet RIEN', async () => {
    const r = await conserverChoixPaiement({
      entrepriseId: 'ent',
      choix: { its_base: { valeur: 'brut' } },
      reglesActuelles: { charges_deductibles: [] },
      contributions: COTISATIONS_EN_NOUS,
    })
    //  ⚠️ La phrase peut MENTIONNER les bulletins suivants (pour dire
    //     qu'ils ne changent pas). Ce qu'elle ne doit pas faire, c'est
    //     ANNONCER une application : « s'appliquent aux bulletins SUIVANTS ».
    expect(r.message).not.toMatch(/s’appliquent aux bulletins/i)
    expect(r.message).not.toMatch(/s'appliquent aux bulletins/i)
    expect(r.message).toMatch(/aucun changement|déjà|rien/i)
  })

  it('si l’écriture a eu lieu, la phrase peut promettre les bulletins suivants', async () => {
    const r = await conserverChoixPaiement({
      entrepriseId: 'ent',
      choix: { its_base: { valeur: 'brut_cnss' } },
      reglesActuelles,
      contributions: COTISATIONS_EN_NOUS,
    })
    expect(r.message).toMatch(/bulletins SUIVANTS/i)
    //  La phrase « aucun bulletin remis » n'est PAS portée par ce module :
    //  elle est toujours vraie, donc l'écran la dit dans tous les cas.
    //  Ce que ce module doit garantir ici, c'est que la promesse est là.
    expect(r.message).toMatch(/enregistrée/i)
  })

  it('un échec d’écriture ne se déguise pas en succès', async () => {
    echecEcriture = new Error('conflit de version')
    await expect(conserverChoixPaiement({
      entrepriseId: 'ent',
      choix: { its_base: { valeur: 'brut_cnss' } },
      reglesActuelles,
      contributions: COTISATIONS_EN_NOUS,
    })).rejects.toThrow(/conflit de version/)
  })
})
