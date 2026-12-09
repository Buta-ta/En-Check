// ═══════════════════════════════════════════════════════════════════════════
// 🏢 LE SERVICE DE GROUPE — traduire sans jamais inventer
//
// Trois choses doivent rester vraies, et elles sont toutes des façons de
// mentir si on les oublie :
//   ① les totaux ne mélangent JAMAIS deux devises ;
//   ② la synthèse n'est PROPOSÉE que si l'on administre toutes les sociétés ;
//   ③ une fonction absente se dit, au lieu de laisser croire « aucun groupe ».
// ═══════════════════════════════════════════════════════════════════════════

import { beforeEach, it, expect, vi } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('../../lib/db', () => ({ db: () => ({ rpc }) }))

const {
  listerGroupes, creerGroupe, rattacherSociete, syntheseGroupe, totauxParDevise,
} = await import('../groupeService')

beforeEach(() => rpc.mockReset())

// ── ① Les totaux par devise ────────────────────────────────────────────

it('un groupe mono-devise donne UN total', () => {
  const t = totauxParDevise([
    { devise: 'XOF', effectif: 5, masseSalarialeBrute: 1000, coutEmployeur: 1300 },
    { devise: 'XOF', effectif: 3, masseSalarialeBrute: 500, coutEmployeur: 650 },
  ])
  expect(t).toHaveLength(1)
  expect(t[0].devise).toBe('XOF')
  expect(t[0].effectif).toBe(8)
  expect(t[0].masseSalarialeBrute).toBe(1500)
  expect(t[0].coutEmployeur).toBe(1950)
})

it('deux devises ne sont JAMAIS additionnées', () => {
  //  ⚠️ 310 000 XOF + 310 000 NGN ne font pas 620 000 de quoi que ce soit.
  //     Un total unique ici serait un chiffre faux, et crédible.
  const t = totauxParDevise([
    { devise: 'XOF', effectif: 5, masseSalarialeBrute: 310000 },
    { devise: 'XGN', effectif: 2, masseSalarialeBrute: 310000 },
  ])
  expect(t).toHaveLength(2)
  expect(t.map(x => x.masseSalarialeBrute)).toEqual([310000, 310000])
})

it('les totaux sont triés par devise, pour un affichage stable', () => {
  const t = totauxParDevise([
    { devise: 'XOF', masseSalarialeBrute: 1 },
    { devise: 'EUR', masseSalarialeBrute: 2 },
  ])
  expect(t.map(x => x.devise)).toEqual(['EUR', 'XOF'])
})

it('une ligne sans devise est comptée à part, jamais fusionnée avec XOF', () => {
  const t = totauxParDevise([{ devise: null, masseSalarialeBrute: 10 }, { devise: 'XOF', masseSalarialeBrute: 90 }])
  expect(t).toHaveLength(2)
  expect(t.find(x => x.devise === '—').masseSalarialeBrute).toBe(10)
})

// ── ② Le droit de synthèse ─────────────────────────────────────────────

it('administre_tout est porté tel quel : l’écran ne le devine pas', async () => {
  rpc.mockResolvedValue({
    data: [{ groupe_id: 'g1', nom: 'G', societes: 2, administre_tout: false, devise_unique: null }],
    error: null,
  })
  const [g] = await listerGroupes()
  expect(g.administreTout).toBe(false)
  expect(g.deviseUnique).toBeNull()
  expect(g.societes).toBe(2)
})

it('une devise commune NULL reste NULL — on ne la remplace pas par défaut', async () => {
  rpc.mockResolvedValue({ data: [{ groupe_id: 'g', nom: 'G', devise_unique: null }], error: null })
  const [g] = await listerGroupes()
  //  ⚠️ Mettre 'XOF' par défaut ici ferait afficher une consolidation
  //     mono-devise qui n'existe pas.
  expect(g.deviseUnique).toBeNull()
})

// ── ③ Les appels et les refus ──────────────────────────────────────────

it('créer un groupe transmet le nom, la devise et le pays', async () => {
  rpc.mockResolvedValue({ data: 'uuid-groupe', error: null })
  const id = await creerGroupe('Groupe Mayele', { devise: 'XOF', pays: 'BJ' })
  expect(id).toBe('uuid-groupe')
  expect(rpc).toHaveBeenCalledWith('encheck_groupe_creer', {
    p_nom: 'Groupe Mayele', p_devise: 'XOF', p_pays: 'BJ',
  })
})

it('sans devise ni pays, on envoie NULL et non une chaîne vide', async () => {
  rpc.mockResolvedValue({ data: 'id', error: null })
  await creerGroupe('G', { devise: '', pays: undefined })
  expect(rpc.mock.calls[0][1]).toEqual({ p_nom: 'G', p_devise: null, p_pays: null })
})

it('le refus de rattachement remonte son message, en français', async () => {
  rpc.mockResolvedValue({
    error: { message: 'Vous n’administrez pas la société « Gamma Ltd » : la rattacher vous donnerait accès à ses salaires' },
  })
  await expect(rattacherSociete('g', 'e', true)).rejects.toThrow(/Gamma Ltd/)
})

it('une fonction absente se DIT, au lieu de laisser croire « aucun groupe »', async () => {
  rpc.mockResolvedValue({ error: { code: 'PGRST202', message: 'Could not find the function' } })
  await expect(listerGroupes()).rejects.toThrow(/migration « groupe_ecriture »/)
})

it('la synthèse traduit les montants en nombres, pas en chaînes', async () => {
  rpc.mockResolvedValue({
    data: [{
      entreprise_id: 'e1', entreprise: 'Alpha', pays: 'BJ', devise: 'XOF',
      effectif: '5', masse_salariale_brute: '1200000', cotisations_salariales: '43200',
      cotisations_patronales: '184800', cout_employeur: '1384800',
    }],
    error: null,
  })
  const [l] = await syntheseGroupe('g')
  expect(l.masseSalarialeBrute).toBe(1200000)
  expect(typeof l.coutEmployeur).toBe('number')
})
