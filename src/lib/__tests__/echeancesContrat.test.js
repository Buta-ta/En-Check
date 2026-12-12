// src/lib/__tests__/echeancesContrat.test.js
// ═══════════════════════════════════════════════════════════════════════════
// ⏰ ROUGE 6 — LES ÉCHÉANCES DE CONTRAT
// ═══════════════════════════════════════════════════════════════════════════
// Ce module rend des dates et des états. Les tests portent sur trois choses :
//   · les jours calculés (au jour près, y compris les années bissextiles) ;
//   · les trois états, et le refus de confondre « loin » et « inconnu » ;
//   · l'absence de jugement — aucune phrase ne dit « en faute ».
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { echeancesDuContrat, SEUIL_PROCHE_JOURS } from '../echeancesContrat'

const AUJ = '2026-03-01'

describe('1. Le terme d’un CDD est compté au jour près', () => {
  it('un terme dans 10 jours est « proche »', () => {
    const { echeances } = echeancesDuContrat({
      contract_type: 'CDD', contract_end_date: '2026-03-11', aujourdhui: AUJ,
    })
    expect(echeances).toHaveLength(1)
    expect(echeances[0].etat).toBe('proche')
    expect(echeances[0].joursRestants).toBe(10)
    expect(echeances[0].texte).toContain('dans 10 jours')
  })

  it('un terme dans 90 jours est « a_venir »', () => {
    const { echeances } = echeancesDuContrat({
      contract_type: 'CDD', contract_end_date: '2026-05-30', aujourdhui: AUJ,
    })
    expect(echeances[0].etat).toBe('a_venir')
    expect(echeances[0].joursRestants).toBe(90)
  })

  it('un terme passé est « passee », et le dit', () => {
    const { echeances } = echeancesDuContrat({
      contract_type: 'CDD', contract_end_date: '2026-02-25', aujourdhui: AUJ,
    })
    expect(echeances[0].etat).toBe('passee')
    expect(echeances[0].joursRestants).toBe(-4)
    expect(echeances[0].texte).toContain('passé depuis 4 jours')
  })

  it(`la frontière de ${SEUIL_PROCHE_JOURS} jours est inclusive`, () => {
    const dedans = echeancesDuContrat({
      contract_type: 'CDD', contract_end_date: '2026-03-31', aujourdhui: AUJ,
    })
    const dehors = echeancesDuContrat({
      contract_type: 'CDD', contract_end_date: '2026-04-01', aujourdhui: AUJ,
    })
    expect(dedans.echeances[0].etat).toBe('proche')
    expect(dehors.echeances[0].etat).toBe('a_venir')
  })
})

describe('2. ⚠️ Un CDD sans terme n’est pas « rien à signaler »', () => {
  it('produit une échéance INCONNUE, avec son article', () => {
    const { echeances, aSignaler } = echeancesDuContrat({
      contract_type: 'CDD', contract_end_date: null, aujourdhui: AUJ,
    })
    expect(aSignaler).toBe(true)
    expect(echeances[0].etat).toBe('inconnue')
    expect(echeances[0].joursRestants).toBeNull()
    expect(echeances[0].article).toBe('loi 2017-05, art. 12')
    expect(echeances[0].texte).toContain('ne peut pas être surveillé')
  })

  it('⚠️ « inconnue » n’est jamais « a_venir »', () => {
    const { echeances } = echeancesDuContrat({
      contract_type: 'CDD', contract_end_date: null, aujourdhui: AUJ,
    })
    expect(echeances[0].etat).not.toBe('a_venir')
  })
})

describe('3. Un CDI n’a pas de terme — et on ne lui en invente pas', () => {
  it('aucune échéance de terme, même avec une date de fin traînante', () => {
    const { echeances } = echeancesDuContrat({
      contract_type: 'CDI', contract_end_date: '2026-06-01', aujourdhui: AUJ,
    })
    expect(echeances.find((e) => e.genre === 'terme')).toBeUndefined()
  })

  it('aucune échéance du tout pour un CDI sans essai', () => {
    const r = echeancesDuContrat({ contract_type: 'CDI', aujourdhui: AUJ })
    expect(r.echeances).toEqual([])
    expect(r.aSignaler).toBe(false)
  })
})

describe('4. La fin d’essai se calcule depuis l’embauche', () => {
  it('30 jours d’essai depuis le 1er mars finissent le 31 mars', () => {
    const { echeances } = echeancesDuContrat({
      contract_type: 'CDI', essai_jours: 30, hire_date: '2026-03-01', aujourdhui: AUJ,
    })
    const essai = echeances.find((e) => e.genre === 'essai')
    expect(essai.jour).toBe('2026-03-31')
    expect(essai.joursRestants).toBe(30)
    expect(essai.etat).toBe('proche')
  })

  it('un essai traversant février tient compte de l’année réelle', () => {
    //  2026 n'est pas bissextile : 1er février + 28 = 1er mars.
    const { echeances } = echeancesDuContrat({
      contract_type: 'CDI', essai_jours: 28, hire_date: '2026-02-01', aujourdhui: '2026-02-01',
    })
    expect(echeances[0].jour).toBe('2026-03-01')
  })

  it('un essai déjà fini est dit « s’est achevé », sans reproche', () => {
    const { echeances } = echeancesDuContrat({
      contract_type: 'CDI', essai_jours: 15, hire_date: '2026-01-01', aujourdhui: AUJ,
    })
    expect(echeances[0].etat).toBe('passee')
    expect(echeances[0].texte).toContain('s’est achevé')
    expect(echeances[0].texte).not.toMatch(/faute|sanction|irrégulier/i)
  })

  it('⚠️ sans date d’embauche, l’essai reste INCONNU — pas terminé', () => {
    const { echeances } = echeancesDuContrat({
      contract_type: 'CDI', essai_jours: 30, hire_date: null, aujourdhui: AUJ,
    })
    expect(echeances[0].etat).toBe('inconnue')
    expect(echeances[0].texte).toContain('date d’embauche')
    expect(echeances[0].texte).toContain('manque')
  })

  it('un essai de 0 jour ne crée pas d’échéance', () => {
    const r = echeancesDuContrat({
      contract_type: 'CDI', essai_jours: 0, hire_date: '2026-03-01', aujourdhui: AUJ,
    })
    expect(r.echeances).toEqual([])
  })
})

describe('5. Les deux échéances cohabitent, sans se mélanger', () => {
  it('un CDD avec essai rend deux lignes, chacune nommée', () => {
    const { echeances } = echeancesDuContrat({
      contract_type: 'CDD',
      contract_end_date: '2026-03-20',
      essai_jours: 15,
      hire_date: '2026-02-20',
      aujourdhui: AUJ,
    })
    expect(echeances).toHaveLength(2)
    expect(echeances.map((e) => e.genre).sort()).toEqual(['essai', 'terme'])
    expect(echeances[0].libelle).not.toBe(echeances[1].libelle)
  })
})

describe('6. Aucun jugement dans les textes', () => {
  it('aucune échéance ne dit « faute », « sanction » ou « vous devez »', () => {
    const cas = [
      { contract_type: 'CDD', contract_end_date: '2026-02-01' },
      { contract_type: 'CDD', contract_end_date: null },
      { contract_type: 'CDI', essai_jours: 90, hire_date: '2025-01-01' },
      { contract_type: 'CDI', essai_jours: 90, hire_date: null },
    ]
    for (const c of cas) {
      const { echeances } = echeancesDuContrat({ ...c, aujourdhui: AUJ })
      for (const e of echeances) {
        expect(e.texte).not.toMatch(/en faute|sanction|vous devez|obligation de/i)
      }
    }
  })
})
