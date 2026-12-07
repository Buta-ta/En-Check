/**
 * Tests du service du simulateur.
 *
 * ⚠️ Ce qui est testé ici n'est PAS l'accès à la base, mais la VALIDATION :
 *    ce que le service refuse d'écrire. Une écriture refusée est une erreur
 *    qui n'arrive pas en paie.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

// Le client Supabase est simulé : on n'écrit rien nulle part.
const requetes = []

const fabriquerChaine = (resultat) => {
  const chaine = {
    select: () => chaine,
    eq: () => chaine,
    in: () => chaine,
    order: () => chaine,
    update: (v) => { requetes.push({ op: 'update', valeurs: v }); return chaine },
    insert: (v) => { requetes.push({ op: 'insert', valeurs: v }); return Promise.resolve(resultat) },
    upsert: (v) => { requetes.push({ op: 'upsert', valeurs: v }); return Promise.resolve(resultat) },
    maybeSingle: () => Promise.resolve(resultat),
    single: () => Promise.resolve(resultat),
    then: (res) => Promise.resolve(resultat).then(res),
  }
  return chaine
}

let reponse = { data: null, error: null }

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: () => fabriquerChaine(reponse),
  },
}))

const {
  enregistrerTauxRisques,
  enregistrerAmo,
  enregistrerChoix,
  lireChoix,
  lireTauxRisques,
  compterSalariesSansAmo,
} = await import('../simulateurPaieService')

beforeEach(() => {
  requetes.length = 0
  reponse = { data: null, error: null }
})

describe('1. Le taux de risques — refus d’une valeur inventée', () => {
  it('accepte 1, 2,5 et 4', async () => {
    for (const t of [1, 2.5, 4]) {
      await expect(enregistrerTauxRisques('ent-1', t)).resolves.toBeTruthy()
    }
    // ⚠️ `upsert` a été remplacé par `insert` le 24/10/2026. Raison : un
    //    `upsert` réécrit la ligne entière et déclenche le contrôle de devise
    //    de `payroll_settings`, qui refusait l'écriture avec un message sans
    //    rapport. Ici `maybeSingle` renvoie `data: null`, donc la ligne
    //    n'existe pas : c'est bien une INSERTION qui doit partir.
    expect(requetes.filter(r => r.op === 'insert' || r.op === 'update')).toHaveLength(3)
    expect(requetes.filter(r => r.op === 'upsert')).toHaveLength(0)
  })

  it('refuse 0 — une entreprise paie toujours au moins 1 %', async () => {
    await expect(enregistrerTauxRisques('ent-1', 0)).rejects.toThrow(/entre 1 % et 4 %/)
    expect(requetes).toHaveLength(0)
  })

  it('refuse 5 et les négatifs', async () => {
    await expect(enregistrerTauxRisques('ent-1', 5)).rejects.toThrow()
    await expect(enregistrerTauxRisques('ent-1', -1)).rejects.toThrow()
  })

  it('refuse un texte', async () => {
    await expect(enregistrerTauxRisques('ent-1', 'deux')).rejects.toThrow()
  })

  it('un taux non renseigné se lit comme null, pas comme 0', async () => {
    reponse = { data: { taux_risques_professionnels: null }, error: null }
    const r = await lireTauxRisques('ent-1')
    expect(r.taux).toBeNull()
    expect(r.renseigne).toBe(false)
  })
})

describe('2. L’AMO — le plancher de 80 % est infranchissable', () => {
  it('refuse une part employeur à 70 %', async () => {
    await expect(
      enregistrerAmo('emp-1', { prime_annuelle: 16000, part_employeur_pct: 70 }),
    ).rejects.toThrow(/80 %/)
    expect(requetes).toHaveLength(0)
  })

  it('accepte 80 % et 100 %', async () => {
    await expect(enregistrerAmo('emp-1', { prime_annuelle: 16000, part_employeur_pct: 80 })).resolves.toBeTruthy()
    await expect(enregistrerAmo('emp-1', { prime_annuelle: 16000, part_employeur_pct: 100 })).resolves.toBeTruthy()
  })

  it('accepte une prime inconnue (null) sans l’inventer', async () => {
    await enregistrerAmo('emp-1', { prime_annuelle: null, part_employeur_pct: 80 })
    // `enregistrerAmo` utilise toujours `upsert` : seule la table
    // `payroll_settings` (taux de risques) a changé de méthode.
    const ecriture = requetes.find(r => r.op === 'upsert')
    expect(ecriture.valeurs.prime_annuelle).toBeNull()
  })

  it('refuse une prime négative', async () => {
    await expect(
      enregistrerAmo('emp-1', { prime_annuelle: -5, part_employeur_pct: 80 }),
    ).rejects.toThrow()
  })

  it('chiffre l’exposition : 200 000 F par salarié non couvert', async () => {
    // 4 salariés, 1 couvert -> 3 sans -> 600 000 F
    let appel = 0
    reponse = { data: null, error: null }
    const from = vi.fn(() => {
      appel += 1
      if (appel === 1) return fabriquerChaine({ data: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }], error: null })
      return fabriquerChaine({ data: [{ employee_id: 'a' }], error: null })
    })
    const mod = await import('../../lib/supabase')
    const fromOriginal = mod.supabase.from
    mod.supabase.from = from
    try {
      const r = await compterSalariesSansAmo('ent-1')
      expect(r.sans).toBe(3)
      expect(r.amende_exposition).toBe(600000)
      expect(r.couverts).toBe(1)
    } finally {
      // ⚠️ RESTAURER : sans ce `finally`, le `from` simule reste en place et
      //    contamine tous les tests suivants. C'est exactement le genre de
      //    fuite d'état qui fait passer des tests pour de mauvaises raisons.
      mod.supabase.from = fromOriginal
    }
  })
})

describe('3. Les choix — refus d’une valeur inconnue', () => {
  it('refuse une règle inconnue', async () => {
    await expect(enregistrerChoix('ent-1', 'tva_taux', '20')).rejects.toThrow(/Règle inconnue/)
  })

  it('refuse une valeur qui n’existe pas pour la règle', async () => {
    await expect(enregistrerChoix('ent-1', 'its_tranches', '7')).rejects.toThrow(/inconnue/)
    expect(requetes).toHaveLength(0)
  })

  it('enregistre un choix valide avec son état et sa source', async () => {
    await enregistrerChoix('ent-1', 'its_tranches', '6', { ecartIts: 0 }, 'admin-1')
    const insertions = requetes.filter(r => r.op === 'insert')
    expect(insertions).toHaveLength(1)
    expect(insertions[0].valeurs.etat).toBe('usage')
    expect(insertions[0].valeurs.source_texte).toContain('aucun article')
    expect(insertions[0].valeurs.choisi_par).toBe('admin-1')
  })

  it('désactive l’ancien choix au lieu de le supprimer', async () => {
    reponse = { data: [{ id: 'ancien-1' }], error: null }
    await enregistrerChoix('ent-1', 'its_base', 'brut_cnss')
    expect(requetes.some(r => r.op === 'update')).toBe(true)
    expect(requetes.some(r => r.op === 'insert')).toBe(true)
  })
})

describe('4. Lecture des choix — les recommandations complètent les vides', () => {
  it('sans aucun choix enregistré, tout est à la recommandation', async () => {
    reponse = { data: [], error: null }
    const c = await lireChoix('ent-1')
    expect(c.its_tranches.valeur).toBe('5')
    expect(c.its_tranches.choisi).toBe(false)
    expect(c.its_base.valeur).toBe('brut')
    expect(c.vps_taux.valeur).toBe('4')
  })

  it('un choix enregistré est marqué comme choisi', async () => {
    reponse = {
      data: [{
        rule_key: 'its_tranches', valeur: '6', etat: 'usage',
        source_texte: 'Usage constaté', choisi_le: '2026-10-24',
        choisi_par: 'admin-1', ecart_impot: 0,
      }],
      error: null,
    }
    const c = await lireChoix('ent-1')
    expect(c.its_tranches.valeur).toBe('6')
    expect(c.its_tranches.choisi).toBe(true)
    expect(c.its_tranches.ecart_impot).toBe(0)
  })
})
