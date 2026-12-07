// ═══════════════════════════════════════════════════════════
// 💰 CE QUE L'ÉQUIPE COÛTE — et qui compte dans le total
//
// Sa demande du 7/12 : « Examine le kpi planning de la semaine et
// cout personnel ». L'examen a trouvé trois fautes, et elles se
// cumulaient : aucune cotisation patronale, une personne partie
// encore payée, et un décompte qui ne parlait pas des mêmes gens
// que les barres.
//
// Les montants de ces tests sont les VRAIS, lus en base pour
// EN-NOUS au mois de décembre 2026 :
//   · Hippo  brut 254 999 → charges 69 691,23 → coût 324 690,23
//   · Emma   brut 0 (aucune heure pointée) → coût 0
//   · lulu   brut 35 000 → charges 9 565,50 → coût 44 565,50 (PARTIE)
// ═══════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import {
  coutDeLEquipe,
  coutDesPartis,
  ficheChiffree,
  phraseEffectifCouvert,
  repartirLePersonnel,
  serviceDe,
} from '../coutPersonnel'

const HIPPO = {
  id: 'hippo',
  first_name: 'Hippo',
  department: 'Direction',
  is_active: true,
}
const EMMA = {
  id: 'emma',
  first_name: 'Emma',
  department: null,
  position: 'Assistante',
  is_active: true,
}
const HECTOR = { id: 'hector', first_name: 'Hector', is_active: true }
const LULU = { id: 'lulu', first_name: 'lulu', is_active: false }

const PROFIL_HIPPO = { employee_id: 'hippo', base_salary: 249999, transport_allowance: 5000 }
const PROFIL_EMMA = { employee_id: 'emma', hourly_rate: 1000, contract_hours_per_month: 90 }
const PROFIL_LULU = { employee_id: 'lulu', base_salary: 30000, transport_allowance: 5000 }

// Ce que rend `encheck_cout_periode` pour décembre 2026.
const LIGNES = [
  { employe_id: 'hippo', brut: 254999, charges: 69691.23, cout: 324690.23 },
  { employe_id: 'emma', brut: 0, charges: 0, cout: 0 },
  { employe_id: 'hector', brut: 0, charges: 0, cout: 0 },
  { employe_id: 'lulu', brut: 35000, charges: 9565.5, cout: 44565.5 },
  { employe_id: 'ya', brut: 0, charges: 0, cout: 0 },
  { employe_id: 'recette-a', brut: 0, charges: 0, cout: 0 },
  { employe_id: 'recette-b', brut: 0, charges: 0, cout: 0 },
]

describe('le coût comprend les cotisations patronales', () => {
  it('Hippo coûte 324 690,23 F — pas 254 999 F', () => {
    //  L'ancienne carte additionnait les bruts : elle affichait un chiffre
    //  inférieur d'environ un quart au vrai coût employeur.
    const { actifs } = repartirLePersonnel([HIPPO], [PROFIL_HIPPO])
    const compte = coutDeLEquipe({ lignes: LIGNES, actifs })
    expect(compte.total).toBe(324690.23)
    expect(compte.brut).toBe(254999)
    expect(compte.charges).toBe(69691.23)
    // et le total n'est PAS le brut
    expect(compte.total).toBeGreaterThan(compte.brut)
  })

  it('la part des charges apparaît séparément, jamais fondue dans le total', () => {
    const { actifs } = repartirLePersonnel([HIPPO], [PROFIL_HIPPO])
    const compte = coutDeLEquipe({ lignes: LIGNES, actifs })
    const part = compte.charges / compte.total
    // Chez EN-NOUS, 21,5 % du coût est de la cotisation, pas du salaire.
    expect(part).toBeGreaterThan(0.2)
    expect(part).toBeLessThan(0.23)
  })

  it('n’invente pas de total quand le brut est inconnu', () => {
    //  Aucune ligne rendue par la base : le total vaut 0, et la carte dira
    //  qu'elle ne peut pas calculer — jamais un chiffre fabriqué.
    const { actifs } = repartirLePersonnel([HIPPO], [PROFIL_HIPPO])
    const compte = coutDeLEquipe({ lignes: [], actifs })
    expect(compte.total).toBe(0)
    expect(compte.personnesPayees).toBe(0)
  })
})

describe('une personne partie ne compte plus dans le total', () => {
  it('lulu n’entre pas dans le coût des présents', () => {
    const { actifs, partis } = repartirLePersonnel(
      [HIPPO, EMMA, HECTOR, LULU],
      [PROFIL_HIPPO, PROFIL_EMMA, PROFIL_LULU],
    )
    expect(actifs.map((a) => a.employe.id)).toEqual(['hippo', 'emma'])
    expect(partis.map((p) => p.employe.id)).toEqual(['lulu'])

    const compte = coutDeLEquipe({ lignes: LIGNES, actifs })
    //  ⚠️ 324 690,23 et non 369 255,73 : la fiche de lulu ne pèse plus sur
    //  le coût de l'équipe présente.
    expect(compte.total).toBe(324690.23)
  })

  it('mais son coût est dit à part, pour être clôturé', () => {
    const { partis } = repartirLePersonnel([LULU], [PROFIL_LULU])
    const suite = coutDesPartis({ lignes: LIGNES, partis })
    expect(suite.nombre).toBe(1)
    expect(suite.total).toBe(44565.5)
  })

  it('une personne partie SANS fiche ne crée pas d’alerte', () => {
    //  Elle ne coûte rien : il n'y a rien à clôturer, donc rien à dire.
    const sansProfil = { id: 'buti', first_name: 'Buti', is_active: false }
    const { partis } = repartirLePersonnel([sansProfil], [])
    expect(partis).toEqual([])
    expect(coutDesPartis({ lignes: [], partis }).nombre).toBe(0)
  })

  it('une fiche de paie désactivée ne compte pas non plus', () => {
    const { actifs } = repartirLePersonnel(
      [HIPPO],
      [{ ...PROFIL_HIPPO, is_active: false }],
    )
    expect(actifs).toEqual([])
  })
})

describe('le décompte et les barres parlent des mêmes gens', () => {
  it('une seule liste donne les personnes ET les montants', () => {
    const { actifs } = repartirLePersonnel(
      [HIPPO, EMMA, HECTOR],
      [PROFIL_HIPPO, PROFIL_EMMA],
    )
    const compte = coutDeLEquipe({ lignes: LIGNES, actifs })

    //  Le total de la légende = la somme des barres. Toujours.
    const sommeDesBarres = compte.lignes.reduce((n, l) => n + l.montant, 0)
    expect(sommeDesBarres).toBe(compte.total)
    //  Et le nombre de personnes de la légende = la somme des « pers. ».
    const personnesDesBarres = compte.lignes.reduce((n, l) => n + l.personnes, 0)
    expect(personnesDesBarres).toBe(compte.personnesPayees)
  })

  it('Emma a une fiche, mais aucun coût : elle n’est pas « sans fiche »', () => {
    //  ⚠️ La faute qu'on aurait pu commettre : confondre « coût 0 » et
    //  « pas de fiche ». Emma est payée à l'heure (1 000 F × 90 h) mais n'a
    //  pointé aucune heure en décembre : son coût calculé est 0.
    const { actifs, sansFiche } = repartirLePersonnel(
      [HIPPO, EMMA, HECTOR],
      [PROFIL_HIPPO, PROFIL_EMMA],
    )
    expect(actifs.map((a) => a.employe.id)).toEqual(['hippo', 'emma'])
    expect(sansFiche.map((e) => e.id)).toEqual(['hector'])

    const compte = coutDeLEquipe({ lignes: LIGNES, actifs })
    expect(compte.personnesPayees).toBe(1) // Hippo seul
    expect(compte.sansMontant).toBe(1) // Emma : fiche chiffrée, coût nul
  })

  it('une personne sans fiche n’est pas comptée comme « sans montant »', () => {
    //  Les deux manques n'ont pas la même cause, donc pas le même remède :
    //  l'un demande de Créer une fiche, l'autre de vérifier les pointages.
    const { actifs } = repartirLePersonnel([HECTOR], [])
    const compte = coutDeLEquipe({ lignes: LIGNES, actifs })
    expect(compte.sansMontant).toBe(0)
    expect(compte.personnesPayees).toBe(0)
  })
})

describe('la phrase qui dit qui est couvert', () => {
  it('nomme les manques, séparément', () => {
    const phrase = phraseEffectifCouvert({
      personnesPayees: 1,
      sansFiche: 4,
      sansMontant: 1,
    })
    expect(phrase).toBe(
      'Le total couvre 1 personne. 4 personnes sans fiche de paie et 1 fiche sans montant calculable.',
    )
  })

  it('n’invente pas de manque quand tout est couvert', () => {
    expect(phraseEffectifCouvert({ personnesPayees: 3 })).toBe('')
  })

  it('se tait au pluriel comme au singulier', () => {
    expect(phraseEffectifCouvert({ personnesPayees: 1, sansFiche: 1 }))
      .toBe('Le total couvre 1 personne. 1 personne sans fiche de paie.')
    expect(phraseEffectifCouvert({ personnesPayees: 2, sansFiche: 2 }))
      .toBe('Le total couvre 2 personnes. 2 personnes sans fiche de paie.')
  })

  it('dit quand rien ne peut être calculé', () => {
    expect(phraseEffectifCouvert({ personnesPayees: 0, sansMontant: 1 }))
      .toBe('Aucun montant ne peut être calculé. 1 fiche sans montant calculable.')
  })
})

describe('les cas tordus ne cassent rien', () => {
  it('un service vide tombe sur le poste, puis sur « Sans service »', () => {
    expect(serviceDe({ department: 'Cuisine' })).toBe('Cuisine')
    expect(serviceDe({ department: '', position: 'Cuisinier' })).toBe('Cuisinier')
    expect(serviceDe({ department: '  ', position: '' })).toBe('Sans service')
    expect(serviceDe(null)).toBe('Sans service')
  })

  it('un montant illisible ne devient pas « NaN » à l’écran', () => {
    //  La faute du 6/12 : un calcul raté affiché tel quel. Ici, on compte 0.
    const { actifs } = repartirLePersonnel([HIPPO], [PROFIL_HIPPO])
    const compte = coutDeLEquipe({
      lignes: [{ employe_id: 'hippo', brut: 'abc', charges: null, cout: undefined }],
      actifs,
    })
    expect(compte.total).toBe(0)
    expect(Number.isFinite(compte.total)).toBe(true)
  })

  it('une fiche sans aucun montant n’est pas « chiffrée »', () => {
    expect(ficheChiffree(null)).toBe(false)
    expect(ficheChiffree({})).toBe(false)
    expect(ficheChiffree({ base_salary: 0, hourly_rate: 0 })).toBe(false)
    expect(ficheChiffree({ base_salary: 249999 })).toBe(true)
    expect(ficheChiffree({ hourly_rate: 1000 })).toBe(true)
    // une prime seule compte aussi comme un montant déclaré
    expect(ficheChiffree({ fixed_bonus: 5000 })).toBe(true)
  })

  it('deux fiches pour la même personne ne comptent qu’une fois', () => {
    const { actifs } = repartirLePersonnel(
      [HIPPO],
      [PROFIL_HIPPO, { ...PROFIL_HIPPO, base_salary: 999999 }],
    )
    expect(actifs).toHaveLength(1)
    const compte = coutDeLEquipe({ lignes: LIGNES, actifs })
    expect(compte.total).toBe(324690.23)
  })

  it('les services sont triés du plus coûteux au moins coûteux', () => {
    const DEUX = [
      { id: 'a', first_name: 'A', department: 'Cuisine' },
      { id: 'b', first_name: 'B', department: 'Direction' },
    ]
    const { actifs } = repartirLePersonnel(
      DEUX,
      [{ employee_id: 'a' }, { employee_id: 'b' }],
    )
    const compte = coutDeLEquipe({
      lignes: [
        { employe_id: 'a', brut: 1000, charges: 273.3, cout: 1273.3 },
        { employe_id: 'b', brut: 10000, charges: 2733, cout: 12733 },
      ],
      actifs,
    })
    expect(compte.lignes.map((l) => l.service)).toEqual(['Direction', 'Cuisine'])
    expect(compte.max).toBe(12733)
  })
})
