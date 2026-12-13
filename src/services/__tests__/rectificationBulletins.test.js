// ═══════════════════════════════════════════════════════════════════════════
// 🔁 RECTIFIER — un acte nommé, pas un « renvoyer »
//
// ⚠️ LE DANGER QUE CE FICHIER FERME
//    Réutiliser le bouton « Envoyer » pour corriger un bulletin remis, c'est
//    écraser un document signé en croyant l'expédier. Une rectification doit
//    être un acte distinct, qui dit POURQUOI et qui n'efface rien.
// ═══════════════════════════════════════════════════════════════════════════

import { it, expect, vi, beforeEach } from 'vitest'

const mock = vi.hoisted(() => ({
  select: vi.fn(), insert: vi.fn(), eq: vi.fn(), single: vi.fn(), from: vi.fn(),
  //  ⚠️ `vi.mock` est hissé au-dessus des déclarations : la valeur d'insertion
  //     doit vivre DANS l'objet hoisté, sinon le faux client lit `undefined`.
  insertion: { value: { data: { id: 'rectif-1' }, error: null } },
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (...args) => {
      mock.from(...args)
      return {
        select: () => ({ eq: () => ({ single: mock.single }) }),
        insert: (ligne) => {
          mock.insert(ligne)
          return { select: () => ({ single: () => Promise.resolve(mock.insertion.value) }) }
        },
      }
    },
  },
  supabaseEmployee: { from: vi.fn() },
  default: { from: vi.fn() },
}))

const { rectifierBulletin, RectificationRefusee } = await import('../rectificationBulletins')

const ORIGINAL = {
  id: 'orig-1', enterprise_id: 'ent-1', employee_id: 'emp-1',
  period_start: '2026-04-01', period_end: '2026-04-30',
  is_rectification: false, est_vivant: true, slip_number: 'FP-202604-0001',
}

beforeEach(() => {
  mock.from.mockClear()
  mock.insert.mockClear()
  mock.single.mockReset().mockResolvedValue({ data: ORIGINAL, error: null })
  mock.insertion.value = { data: { id: 'rectif-1' }, error: null }
})

it('écrit la rectification À CÔTÉ, sans toucher à l’original', async () => {
  const id = await rectifierBulletin('orig-1', { gross_salary: 264791, income_tax: 26660 }, {
    motif: 'Barème maison à 50 % au lieu du barème béninois (5 tranches).',
  })
  expect(id).toBe('rectif-1')

  const ligne = mock.insert.mock.calls[0][0]
  expect(ligne.is_rectification).toBe(true)
  expect(ligne.original_payslip_id).toBe('orig-1')
  expect(ligne.rectification_reason).toMatch(/barème béninois/)
  //  ⚠️ Elle ne prétend pas occuper la période : l'original la garde.
  expect(ligne.est_vivant).toBe(false)
  //  Et elle reprend l'identité de l'original, pas celle qu'on lui donne.
  expect(ligne.employee_id).toBe('emp-1')
  expect(ligne.period_start).toBe('2026-04-01')
})

it('refuse un motif vide — un écart sans explication est invérifiable', async () => {
  for (const motif of [undefined, '', '   ']) {
    await expect(rectifierBulletin('orig-1', {}, { motif })).rejects.toThrow(RectificationRefusee)
  }
  expect(mock.insert).not.toHaveBeenCalled()
})

it('refuse de rectifier une rectification', async () => {
  mock.single.mockResolvedValue({ data: { ...ORIGINAL, is_rectification: true }, error: null })
  await expect(rectifierBulletin('orig-1', {}, { motif: 'x' })).rejects.toThrow(/déjà une rectification/)
  expect(mock.insert).not.toHaveBeenCalled()
})

it('refuse de rectifier un bulletin déjà remplacé', async () => {
  mock.single.mockResolvedValue({ data: { ...ORIGINAL, est_vivant: false }, error: null })
  await expect(rectifierBulletin('orig-1', {}, { motif: 'x' })).rejects.toThrow(/déjà été remplacé/)
  expect(mock.insert).not.toHaveBeenCalled()
})

it('un original introuvable n’écrit rien', async () => {
  mock.single.mockResolvedValue({ data: null, error: { message: 'aucune ligne' } })
  await expect(rectifierBulletin('inconnu', {}, { motif: 'x' })).rejects.toThrow(/introuvable/)
  expect(mock.insert).not.toHaveBeenCalled()
})

it('une insertion refusée par la base remonte son message, tel quel', async () => {
  mock.insertion.value = { data: null, error: { message: 'duplicate key value violates unique constraint' } }
  await expect(rectifierBulletin('orig-1', {}, { motif: 'x' })).rejects.toThrow(/duplicate key/)
})
