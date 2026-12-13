import { describe, it, expect } from 'vitest'
import {
  construireRegistre,
  avertissementsRegistre,
  dateLisible,
  ABSENT,
} from '../registrePersonnel'

/**
 * ⚠️ CE QUE CES TESTS PROTÈGENT
 *
 *   1. UN REGISTRE INCOMPLET LE DIT. Un document qui a l'air complet et qui
 *      ne l'est pas est plus dangereux qu'aucun document : on croit l'avoir
 *      vérifié.
 *   2. UN TROU N'EST PAS UNE VALEUR. « non renseigné » n'est pas « — » :
 *      l'absence de numéro social ne veut pas dire « aucun numéro ».
 *   3. AUCUN SALARIÉ N'EST EXCLU EN SILENCE. Un salarié sans contrat sort
 *      dans « contrat non précisé », pas à la trappe.
 *   4. L'ORDRE EST L'ANCIENNETÉ, et une date absente ne devient pas 1970.
 *
 * Les données de test sont celles d'EN-NOUS, lues en base le 24/10/2026 :
 * 6 salariés, 5 sans numéro CNPS, 3 sans type de contrat.
 */

const salaries = [
  { id: '1', first_name: 'Hippo', last_name: 'BIYOKILA', matricule: 'ENN-0002', contract_type: 'CDI', cnps_number: '23536363', hire_date: '2026-09-24', position: 'Comptable', is_active: true },
  { id: '2', first_name: 'Emma', last_name: 'BAYLE', matricule: 'ENN-0001', contract_type: null, cnps_number: null, hire_date: null, position: null, is_active: true },
  { id: '3', first_name: 'Hector', last_name: 'H', matricule: 'ENN-0005', contract_type: 'CDI', cnps_number: null, hire_date: '2026-10-01', position: null, is_active: true },
  { id: '4', first_name: 'A', last_name: 'RECETTE', matricule: 'REC-0001', contract_type: null, cnps_number: null, hire_date: null, position: null, is_active: true },
  { id: '5', first_name: 'B', last_name: 'RECETTE', matricule: 'REC-0002', contract_type: null, cnps_number: null, hire_date: null, position: null, is_active: true },
  { id: '6', first_name: 'ya', last_name: 'Ya', matricule: 'ENN-0006', contract_type: 'CDI', cnps_number: null, hire_date: '2026-09-30', position: null, is_active: true },
]

describe('1. Le tri est l’ancienneté, pas l’alphabet', () => {
  it('la première embauche ouvre le registre', () => {
    const r = construireRegistre(salaries)
    expect(r.lignes[0].nom).toBe('BIYOKILA Hippo')   // 24/09
    expect(r.lignes[1].nom).toBe('Ya ya')            // 30/09
    expect(r.lignes[2].nom).toBe('H Hector')         // 01/10
  })

  it('les sans-date vont en fin, pas en 1970', () => {
    const r = construireRegistre(salaries)
    const fin = r.lignes.slice(3).map(l => l.nom)
    expect(fin.sort()).toEqual(['BAYLE Emma', 'RECETTE A', 'RECETTE B'].sort())
    for (const l of r.lignes.slice(3)) {
      expect(l.embauche).toBe(ABSENT)   // jamais '01/01/1970'
    }
  })

  it('la numérotation suit l’ordre, de 1 à n', () => {
    const r = construireRegistre(salaries)
    expect(r.lignes.map(l => l.numero)).toEqual([1, 2, 3, 4, 5, 6])
  })
})

describe('2. Un trou n’est pas une valeur', () => {
  it('le numéro CNPS absent est écrit « non renseigné », jamais un tiret', () => {
    const r = construireRegistre(salaries)
    const emma = r.lignes.find(l => l.nom === 'BAYLE Emma')
    expect(emma.cnps).toBe(ABSENT)
    expect(emma.cnps).not.toBe('—')
    expect(emma.cnps).not.toBe('')
  })

  it('le contrat absent est écrit « non renseigné »', () => {
    const r = construireRegistre(salaries)
    const recette = r.lignes.find(l => l.nom === 'RECETTE A')
    expect(recette.contrat).toBe(ABSENT)
  })

  it('une date absente n’est pas une date inventée', () => {
    expect(dateLisible(null)).toBe(ABSENT)
    expect(dateLisible('')).toBe(ABSENT)
    expect(dateLisible('pas-une-date')).toBe(ABSENT)
  })

  it('une date valide se lit en français, sans décalage de fuseau', () => {
    expect(dateLisible('2026-10-29')).toBe('29/10/2026')
    expect(dateLisible('2026-01-01')).toBe('01/01/2026')
    expect(dateLisible('2026-12-31')).toBe('31/12/2026')
  })
})

describe('3. Aucun salarié n’est exclu en silence', () => {
  it('les sans-contrat sortent quand même, groupés', () => {
    const r = construireRegistre(salaries)
    expect(r.lignes).toHaveLength(6)
    expect(r.parContrat[ABSENT]).toBe(3)
    expect(r.parContrat.CDI).toBe(3)
  })

  it('les inactifs sont exclus PAR DÉFAUT, et réintégrables', () => {
    const avecInactif = [...salaries, { id: '9', first_name: 'Parti', last_name: 'ANCIEN', is_active: false }]
    expect(construireRegistre(avecInactif).lignes).toHaveLength(6)
    const r = construireRegistre(avecInactif, { inclureInactifs: true })
    expect(r.lignes).toHaveLength(7)
    expect(r.inclureInactifs).toBe(true)
  })
})

describe('4. Le registre DIT ce qui lui manque', () => {
  it('compte les trois manques réels d’EN-NOUS', () => {
    const r = construireRegistre(salaries)
    expect(r.totaux.effectif).toBe(6)
    expect(r.totaux.sans_cnps).toBe(5)
    expect(r.totaux.sans_contrat).toBe(3)
    expect(r.totaux.sans_embauche).toBe(3)
  })

  it('dit que le registre n’est pas complet', () => {
    expect(construireRegistre(salaries).complet).toBe(false)
  })

  it('un registre entièrement renseigné est marqué complet', () => {
    const parfait = salaries.map(s => ({
      ...s,
      cnps_number: s.cnps_number || '111',
      contract_type: s.contract_type || 'CDI',
      hire_date: s.hire_date || '2026-09-01',
    }))
    const r = construireRegistre(parfait)
    expect(r.complet).toBe(true)
    expect(avertissementsRegistre(r)).toHaveLength(0)
  })

  it('chaque avertissement NOMME les personnes concernées', () => {
    const r = construireRegistre(salaries)
    const a = avertissementsRegistre(r)
    const cnps = a.find(x => /CNPS/.test(x.texte))
    expect(cnps.texte).toMatch(/BAYLE Emma/)
    expect(cnps.texte).toMatch(/5 salarié/)

    const contrat = a.find(x => /type de contrat/.test(x.texte))
    expect(contrat.texte).toMatch(/RECETTE A/)
  })

  it('un registre vide le dit, et n’est pas imprimable', () => {
    const r = construireRegistre([])
    expect(r.imprimable).toBe(false)
    // La phrase réelle : « il n'y a pas de registre à imprimer ».
    expect(avertissementsRegistre(r).some(x => /pas de registre à imprimer/.test(x.texte))).toBe(true)
  })
})

describe('5. Les colonnes du document', () => {
  it('la ligne porte tout ce qu’il faut imprimer', () => {
    const r = construireRegistre(salaries)
    const bio = r.lignes[0]
    expect(bio.matricule).toBe('ENN-0002')
    expect(bio.emploi).toBe('Comptable')
    expect(bio.contrat).toBe('CDI')
    expect(bio.embauche).toBe('24/09/2026')
    expect(bio.cnps).toBe('23536363')
    expect(bio.fin_contrat).toBe('—')  // pas de fin : CDI en cours
  })

  it('la fin de contrat s’imprime quand elle existe', () => {
    const r = construireRegistre([{ id: 'x', last_name: 'CDD', first_name: 'Jean', contract_type: 'CDD', cnps_number: '1', hire_date: '2026-01-01', contract_end_date: '2026-12-31', is_active: true }])
    expect(r.lignes[0].fin_contrat).toBe('31/12/2026')
  })
})
