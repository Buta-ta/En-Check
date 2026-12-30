import { describe, expect, it } from 'vitest'
import { adapterCorrectionsTemps } from '../adapterCorrectionsTemps'
const scope = { enterpriseId: 'ent', periodStart: '2026-10-01', periodEnd: '2026-10-31', employees: [{ id: 's1' }, { id: 's2' }] }
const ligne = { id:'1', lot_id:'lot', created_by:'admin', source:'fichier.xlsx', enterprise_id:'ent', employee_id:'s1', period_start:'2026-10-01', period_end:'2026-10-31', nature:'absence', action:'remplacement', base:2, quantite:1, lundi:null, palier:null, motif:'Vérifié' }
describe('adaptation stricte des corrections pour le calcul', () => {
  it('convertit une absence sans inventer de valeur et garde les salariés sans correction absents', () => {
    const map=adapterCorrectionsTemps([ligne], scope)
    expect(map.get('s1')).toEqual([{ type:'absence', action:'remplacement', base:2, quantite:1, motif:'Vérifié', provenance:{ id:'1', lotId:'lot', auteur:'admin', source:'fichier.xlsx' } }])
    expect(map.has('s2')).toBe(false)
  })
  it('regroupe les paliers d’un salarié sans conversion en francs', () => {
    const h={ ...ligne, nature:'heures_supplementaires', lundi:'2026-10-05', palier:'palier1', base:60, quantite:120 }
    const h2={ ...h, id:'2', palier:'palier2', base:0, quantite:60 }
    expect(adapterCorrectionsTemps([h,h2],scope).get('s1')[0]).toMatchObject({ type:'heures_supplementaires', lignes:[{ minutes:120 },{ minutes:60 }] })
  })
  it('refuse les données mal lues, ambiguës ou hors périmètre plutôt que les ignorer', () => {
    for (const mauvais of [null, { ...ligne, enterprise_id:'autre' }, { ...ligne, employee_id:'s3' }, { ...ligne, base:'2' }, { ...ligne, quantite:-1 }, { ...ligne, motif:'' }]) {
      expect(() => adapterCorrectionsTemps([mauvais], scope)).toThrow()
    }
    expect(() => adapterCorrectionsTemps([ligne,ligne],scope)).toThrow()
    expect(adapterCorrectionsTemps([ligne,{ ...ligne,id:'2',nature:'heures_supplementaires',lundi:'2026-10-05',palier:'palier1' }],scope).get('s1').map(c => c.type)).toEqual(['absence','heures_supplementaires'])
  })
})
