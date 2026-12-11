import { describe, expect, it } from 'vitest'
import { perimetrePays, ecartBulletin, classerLot } from '../recalculPays'

// ═══════════════════════════════════════════════════════════════════════════
//  ROUND 177 — LE PÉRIMÈTRE DU RECALCUL BÉNIN
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ LE RISQUE ICI N'EST PAS UN CALCUL FAUX. C'est de toucher la mauvaise
//     entreprise, ou de faire baisser le net d'un salarié déjà payé sans que
//     personne ne l'ait vu. Ces tests portent sur ça.

describe('le périmètre ne retient QUE le pays demandé', () => {
  const entreprises = [
    { id: 'e1', name: 'Cotonou A', country_code: 'BJ' },
    { id: 'e2', name: 'Cotonou B', country_code: 'bj' },   // casse différente
    { id: 'e3', name: 'Brazzaville', country_code: 'CG' },
    { id: 'e4', name: 'Sans pays', country_code: null },
    { id: 'e5', name: 'Piège', country_code: 'BJF' },       // préfixe trompeur
  ]

  it('⚠️ BJ ne ramasse NI CG, NI un pays non renseigné, NI BJF', () => {
    const p = perimetrePays(entreprises, 'BJ')
    expect(p.ids).toEqual(['e1', 'e2'])
    //  ⚠️ « BJF » est le piège : un `includes('BJ')` l'aurait retenu.
    expect(p.ids).not.toContain('e5')
    expect(p.ids).not.toContain('e4')
  })

  it('la casse ne change pas le pays, mais un pays absent n’est pas BJ', () => {
    const p = perimetrePays(entreprises, 'bj')
    expect(p.ids).toEqual(['e1', 'e2'])
  })

  it('les entreprises exclues disent POURQUOI', () => {
    const p = perimetrePays(entreprises, 'BJ')
    const motifs = p.exclues.map((e) => e.motif)
    expect(motifs).toContain('pays CG')
    expect(motifs).toContain('pays non renseigné')
    expect(motifs).toContain('pays BJF')
  })

  it('sans pays demandé, le périmètre est VIDE — pas « toutes »', () => {
    //  ⚠️ Un périmètre vide par défaut est la seule valeur sûre : « toutes
    //     les entreprises » sur une faute de frappe serait irréversible.
    const p = perimetrePays(entreprises, '')
    expect(p.ids).toEqual([])
    expect(p.texte).toContain('périmètre vide')
  })
})

describe('l’écart entre le payé et le dû', () => {
  it('une hausse est classée HAUSSE', () => {
    const e = ecartBulletin({ brut: 100000, net: 90000, heuresSupp: 0 }, { brut: 104000, net: 93800, heuresSupp: 5 })
    expect(e.sens).toBe('HAUSSE')
    expect(e.ecartBrut).toBe(4000)
    expect(e.ecartNet).toBe(3800)
  })

  it('⚠️ une baisse est classée BAISSE — le salarié a déjà l’argent', () => {
    const e = ecartBulletin({ brut: 104000, net: 93800, heuresSupp: 8 }, { brut: 100000, net: 90000, heuresSupp: 0 })
    expect(e.sens).toBe('BAISSE')
    expect(e.ecartNet).toBe(-3800)
  })

  it('⚠️ un écart de flottant n’est PAS un écart', () => {
    //  Sans arrondi au franc, 0,004 FCFA créerait une rectification.
    const e = ecartBulletin({ brut: 100000, net: 90000 }, { brut: 100000.004, net: 90000.002 })
    expect(e.inchange).toBe(true)
    expect(e.sens).toBe('AUCUN')
  })
})

describe('le lot est classé dans l’ordre de la décision', () => {
  const lignes = [
    { employeeId: 'a', employeeNom: 'A', avant: { net: 90000 }, apres: { net: 93800 } },
    { employeeId: 'b', employeeNom: 'B', avant: { net: 93800 }, apres: { net: 90000 } },
    { employeeId: 'c', employeeNom: 'C', avant: { net: 90000 }, apres: { net: 90000 } },
    { employeeNom: 'D', avant: { net: 1 }, apres: { net: 2 } }, // sans id
  ]

  it('⚠️ les BAISSES passent avant les hausses', () => {
    //  Ce n'est pas de l'esthétique : c'est l'ordre dans lequel un humain
    //  doit regarder. Faire défiler 200 hausses avant de tomber sur la
    //  baisse qui pose problème, c'est ne pas la voir.
    const lot = classerLot(lignes)
    expect(lot.aRectifier[0].employeeId).toBe('b')
    expect(lot.aRectifier[1].employeeId).toBe('a')
  })

  it('les inchangés ne sont PAS rectifiés', () => {
    const lot = classerLot(lignes)
    expect(lot.identiques).toHaveLength(1)
    expect(lot.aRectifier.map((l) => l.employeeId)).not.toContain('c')
  })

  it('un bulletin sans salarié identifié part en vérification, pas en écriture', () => {
    const lot = classerLot(lignes)
    expect(lot.aVerifier).toHaveLength(1)
    expect(lot.aVerifier[0].motif).toBe('salarié non identifié')
  })

  it('le montant net du lot est SIGNÉ : positif = à verser', () => {
    const lot = classerLot(lignes)
    //  +3800 (hausse A) − 3800 (baisse B) = 0
    expect(lot.resume.montantNet).toBe(0)
    expect(lot.resume.haisses ?? lot.resume.hausses).toBe(1)
    expect(lot.resume.baisses).toBe(1)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
//  L'ORCHESTRATEUR — CE QU'IL REFUSE DE FAIRE
// ═══════════════════════════════════════════════════════════════════════════
import { preparerRecalcul, appliquerRecalcul, MOTIF_RECALCUL_PAYS } from '../recalculPays'

const bulletins = [
  { id: 'b1', employee_id: 'a', est_vivant: true, gross_salary: 100000, net_salary: 90000 },
  { id: 'b2', employee_id: 'b', est_vivant: true, gross_salary: 104000, net_salary: 93800 },
  { id: 'b3', employee_id: 'c', est_vivant: false, gross_salary: 1, net_salary: 1 },
  { id: 'b4', employee_id: 'd', est_vivant: true, is_rectification: true },
  { id: 'b5', employee_id: 'e', est_vivant: true, is_deleted: true },
]

describe('preparerRecalcul ne garde que les bulletins rectifiables', () => {
  it('écarte les remplacés, les rectifications et les supprimés', () => {
    const { lignes } = preparerRecalcul({
      bulletins,
      recalculer: () => ({ brut: 100000, net: 90000, heuresSupp: 0 }),
    })
    expect(lignes.map((l) => l.bulletinId)).toEqual(['b1', 'b2'])
  })

  it('sans fonction de recalcul, il REFUSE plutôt que de deviner', () => {
    expect(() => preparerRecalcul({ bulletins })).toThrow(/recalcul doit être fourni/)
  })
})

describe('appliquerRecalcul ne baisse jamais un net sans confirmation', () => {
  //  ⚠️ DEUX CAS QUI CHANGENT VRAIMENT, DANS LES DEUX SENS.
  //     b1 : 6 × 7 h 30 → 5 h dues, la loi en donne plus que le jour → HAUSSE.
  //     b2 : 4 × 10 h → la loi n'en donne aucune, le jour en payait 8 → BAISSE.
  const lot = () => preparerRecalcul({
    bulletins,
    recalculer: (b) => (b.id === 'b2'
      ? { brut: 100000, net: 90000, heuresSupp: 0 }
      : { brut: 104000, net: 93800, heuresSupp: 5 }),
  })

  it('⚠️ la baisse de net est SAUTÉE, et comptée', async () => {
    const ecrits = []
    const r = await appliquerRecalcul({
      lignes: lot().lignes,
      construireChamps: (l) => ({ gross_salary: l.apres.brut, net_salary: l.apres.net }),
      rectifier: async (id) => { ecrits.push(id); return `r-${id}` },
    })
    //  b2 baisse de 3800 : elle ne part pas sans confirmation.
    expect(ecrits).not.toContain('b2')
    expect(r.sautees.map((s) => s.bulletinId)).toContain('b2')
    const sautee = r.sautees.find((s) => s.bulletinId === 'b2')
    expect(sautee.motif).toContain('baisse de net')
  })

  it('avec confirmation explicite, elle part', async () => {
    const ecrits = []
    const r = await appliquerRecalcul({
      lignes: lot().lignes,
      construireChamps: (l) => ({ gross_salary: l.apres.brut, net_salary: l.apres.net }),
      rectifier: async (id) => { ecrits.push(id); return `r-${id}` },
      confirmerBaisse: true,
    })
    expect(ecrits).toContain('b2')
    expect(r.resume.baisses ?? r.resume.ecrites).toBeGreaterThan(0)
  })

  it('⚠️ un échec n’arrête pas le lot — mais il est RENDU', async () => {
    const r = await appliquerRecalcul({
      lignes: lot().lignes,
      construireChamps: () => ({}),
      rectifier: async (id) => {
        if (id === 'b1') throw new Error('bulletin déjà remplacé')
        return `r-${id}`
      },
      confirmerBaisse: true,
    })
    expect(r.echecs).toHaveLength(1)
    expect(r.echecs[0].bulletinId).toBe('b1')
    expect(r.ecrites).toHaveLength(1)
  })

  it('le motif écrit est celui du recalcul pays, pas un texte vide', async () => {
    let motifVu = null
    await appliquerRecalcul({
      lignes: lot().lignes,
      construireChamps: () => ({}),
      rectifier: async (id, champs, { motif }) => { motifVu = motif; return 'x' },
    })
    expect(motifVu).toBe(MOTIF_RECALCUL_PAYS)
    //  Le motif cite les DEUX articles : 142 pour la durée légale par semaine,
    //  147 pour les paliers. Chercher « art. 147 » seul échouait sur un texte
    //  juste — c'est la recherche qui était fausse.
    expect(motifVu).toContain('147')
    expect(motifVu).toContain('142')
  })

  it('sans fonction de rectification injectée, il REFUSE', async () => {
    await expect(appliquerRecalcul({ lignes: [] })).rejects.toThrow(/doit être injectée/)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
//  ROUND 178 — « ON RÉGULARISE »
// ═══════════════════════════════════════════════════════════════════════════
import { MOTIF_TROP_PERCU } from '../recalculPays'

describe('régulariser une baisse, et le dire', () => {
  const lignesBaisse = [{
    bulletinId: 'b2',
    employeeId: 'b',
    avant: { brut: 104000, net: 93800, heuresSupp: 8 },
    apres: { brut: 100000, net: 90000, heuresSupp: 0 },
  }]

  it('⚠️ sans regulariserBaisse, la baisse reste SAUTÉE (comportement par défaut)', async () => {
    const ecrits = []
    const r = await appliquerRecalcul({
      lignes: lignesBaisse,
      construireChamps: () => ({}),
      rectifier: async (id) => { ecrits.push(id); return 'x' },
    })
    expect(ecrits).toEqual([])
    expect(r.sautees).toHaveLength(1)
  })

  it('⚖️ avec regulariserBaisse, elle part — c’est la décision du fondateur', async () => {
    const ecrits = []
    const r = await appliquerRecalcul({
      lignes: lignesBaisse,
      construireChamps: () => ({}),
      rectifier: async (id) => { ecrits.push(id); return 'x' },
      regulariserBaisse: true,
    })
    expect(ecrits).toEqual(['b2'])
    expect(r.ecrites).toHaveLength(1)
  })

  it('⚠️ le motif d’une baisse dit TROP-PERÇU, pas « recalcul »', async () => {
    //  Un écart négatif étiqueté « recalcul » serait inexplicable dans six
    //  mois : personne ne saurait s'il faut récupérer la somme ou l'abandonner.
    let motifVu = null
    await appliquerRecalcul({
      lignes: lignesBaisse,
      construireChamps: () => ({}),
      rectifier: async (id, champs, { motif }) => { motifVu = motif; return 'x' },
      regulariserBaisse: true,
    })
    expect(motifVu).toBe(MOTIF_TROP_PERCU)
    expect(motifVu).toContain('trop-perçu')
  })

  it('une hausse garde le motif « recalcul », pas celui du trop-perçu', async () => {
    let motifVu = null
    await appliquerRecalcul({
      lignes: [{ bulletinId: 'b1', employeeId: 'a', avant: { net: 90000 }, apres: { net: 93800 } }],
      construireChamps: () => ({}),
      rectifier: async (id, champs, { motif }) => { motifVu = motif; return 'x' },
      regulariserBaisse: true,
    })
    expect(motifVu).not.toBe(MOTIF_TROP_PERCU)
    expect(motifVu).toContain('147')
  })
})
