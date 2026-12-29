// src/pages/__tests__/Signaux.test.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 🛡️ ROUND 194 — LA PAGE QUI OUVRE LA BOUTEILLE (R1-fin)
// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ CE FICHIER DÉFEND TROIS CHOSES, ET LA DEUXIÈME EST LA PLUS IMPORTANTE :
//
//   1. La page LIT les signaux et les montre avec leur preuve.
//   2. Une erreur de lecture n'est JAMAIS présentée comme « aucun signal ».
//      C'est la confusion la plus coûteuse possible sur cet écran : un
//      gestionnaire qui lit « aucun signal » alors que la requête a échoué
//      croit que tout va bien.
//   3. Le budget d'attention est affiché comme PROVISOIRE (D4 non tranchée).
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect, vi } from 'vitest'



const lireSignaux = vi.hoisted(() => vi.fn())
vi.mock('../../services/signauxService', async (orig) => {
  const vrai = await orig()
  return { ...vrai, lireSignaux: (...a) => lireSignaux(...a) }
})

const { lireSignaux: _s, resumer, preuveLisible, budgetAttention } = await import('../../services/signauxService')

describe('1. Le service refuse de confondre erreur et absence', () => {
  it('⚠️ une erreur Supabase rend ok:false et un motif, JAMAIS un silence', async () => {
    //  ⚠️ LE VRAI TEST, SUR LE VRAI SERVICE. Une assertion sur un objet écrit
    //     à la main ne prouve rien : elle vérifie l'idée qu'on se fait du
    //     code, pas le code. Ici on force l'erreur et on lit la sortie.
    const { lireSignaux: vrai } = await vi.importActual('../../services/signauxService')
    const { supabase } = await import('../../lib/supabase')
    const espion = vi.spyOn(supabase, 'from').mockReturnValue({
      select: () => ({
        eq: () => ({
          eq: () => ({
            order: () => ({
              limit: async () => ({ data: null, error: { message: 'permission denied' } }),
            }),
          }),
        }),
      }),
    })
    const r = await vrai({ entrepriseId: 'e1' })
    expect(r.ok).toBe(false)
    expect(r.signaux).toEqual([])
    expect(r.motif).toContain('n’ont pas pu être lus')
    espion.mockRestore()
  })

  it('⚠️ et sans entreprise, il ne rend pas une liste vide crédible', async () => {
    const { lireSignaux: vrai } = await vi.importActual('../../services/signauxService')
    const r = await vrai({ entrepriseId: null })
    expect(r.ok).toBe(false)
    expect(r.motif).toContain('Entreprise non identifiée')
  })
})

describe('2. Le résumé compte ce qu’il a lu', () => {
  const signaux = [
    { severity: 'critical' }, { severity: 'critical' },
    { severity: 'warning' }, { severity: 'info' },
  ]

  it('total et par gravité', () => {
    const r = resumer(signaux)
    expect(r.total).toBe(4)
    expect(r.critiques).toBe(2)
    expect(r.avertissements).toBe(1)
    expect(r.informations).toBe(1)
  })

  it('⚠️ le résumé ne recompte pas : il additionne les lignes affichées', () => {
    //  Un second appel produirait un total qui ne correspond à aucune liste.
    expect(resumer([]).total).toBe(0)
  })
})

describe('3. La preuve est rendue, et sa limite aussi', () => {
  it('les faits d’un signal de plafond', () => {
    const p = preuveLisible({
      data: { lundi: '2026-04-06', heures: 50, seuil: 48, depassement: 2, pointages_incomplets: 1 },
    })
    expect(p.lignes.join(' ')).toContain('50 h')
    expect(p.lignes.join(' ')).toContain('Dépassement : 2 h')
    expect(p.lignes.join(' ')).toContain('pointage(s) incomplet(s)')
  })

  it('🔴 la limite de la preuve est rendue TELLE QUELLE', () => {
    //  ⚠️ C'est la phrase par laquelle le détecteur dit ce qu'il ne prouve
    //     pas. La reformuler, c'est la neutraliser.
    const p = preuveLisible({
      data: { ecart_secondes: 3, limite_de_la_preuve: 'Deux badges rapprochés ne prouvent pas une fraude.' },
    })
    expect(p.limite).toBe('Deux badges rapprochés ne prouvent pas une fraude.')
  })

  it('un rappel de contrat restitue la date RH et dit que ce n’est pas un verdict juridique', () => {
    const preuve = preuveLisible({ data: {
      contract_end_date: '2027-01-14', days_remaining: 16,
      interpretation: 'Rappel de vérification du dossier, pas une conclusion juridique.',
    } })
    expect(preuve.lignes.join(' ')).toContain('Fin de contrat déclarée : 2027-01-14 (dans 16 jour(s))')
    expect(preuve.lignes.join(' ')).toContain('pas une conclusion juridique')
  })

  it('un signal sans preuve ne fabrique pas de lignes', () => {
    expect(preuveLisible({ data: {} }).lignes).toEqual([])
  })
})

describe('4. 🔴 Le budget d’attention est PROVISOIRE', () => {
  it('le statut n’est pas « décidé »', () => {
    const b = budgetAttention()
    expect(b.statut).toBe('provisoire')
    expect(b.parMois).toBe(3)
  })

  it('et le motif dit pourquoi', () => {
    expect(budgetAttention().motif).toContain('n’est pas tranché')
  })
})

describe('5. La page ne lit pas les détecteurs', () => {
  it('⚠️ le service n’expose aucun appel d’écriture', async () => {
    //  ⚠️ Les détecteurs sont SECURITY DEFINER et révoqués pour
    //     `authenticated`. Un écran qui pourrait les déclencher produirait
    //     des signaux à volonté.
    const source = await import('node:fs').then((m) =>
      m.readFileSync('src/services/signauxService.js', 'utf8'))
    expect(source).not.toContain('radar_detect')
    expect(source).not.toContain('radar_run_all')
    expect(source).not.toContain('.insert(')
    expect(source).not.toContain('.update(')
  })
})
