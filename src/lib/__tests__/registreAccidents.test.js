import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  etatAccident,
  construireRegistreAccidents,
  heuresEntre,
  delaiLegalHeures,
  destinatairesPays,
  declarationChampDeclencheur,
  mentionsObligatoires,
  obligationAccident,
  ETAT_DECLARATION,
  DOMAINE_ACCIDENT,
} from '../registreAccidents'
import { OBLIGATIONS_BJ, FICHE_BJ } from '../../data/pays/bj'
import { OBLIGATIONS_CG } from '../../data/pays/cg'

/**
 * ⚠️ CE QUE CES TESTS PROTÈGENT — après la migration du round 153
 *
 *   Au round 152 ce module portait `48` heures en dur et deux destinataires
 *   béninois. Ces valeurs vivent maintenant dans la fiche pays.
 *
 *   1. LE MODULE NE PORTE PLUS LE BÉNIN — il lit la fiche.
 *   2. LE CONGO NE RECOPIE PAS LES 48 HEURES. C'est le test le plus important :
 *      un délai recopié d'un pays à l'autre a l'air d'une règle et n'en est pas
 *      une.
 *   3. L'ARITHMÉTIQUE RESTE JUSTE : à cheval sur minuit, sur plusieurs jours.
 *   4. SANS DATE DE DÉCLENCHEUR, ON NE RASSURE PAS.
 */

const ICI = dirname(fileURLToPath(import.meta.url))
const lire = (p) => readFileSync(resolve(ICI, '../../..', p), 'utf8')
const codeSeul = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')

describe('1. Le module ne porte plus le Bénin dans son code', () => {
  const code = codeSeul(lire('src/lib/registreAccidents.js'))

  it('aucun 48 en dur comme durée légale', () => {
    expect(code).not.toMatch(/DELAI_LEGAL_HEURES\s*=\s*48/)
    expect(code).not.toMatch(/48\s*\*\s*3600/)
  })

  it('aucun destinataire béninois nommé', () => {
    expect(code).not.toMatch(/Inspecteur du travail du ressort/)
  })

  it('aucun numéro de loi en dur', () => {
    expect(code).not.toMatch(/98-019|98-004/)
  })

  it('mais il garde l\'arithmétique, qui est universelle', () => {
    expect(typeof heuresEntre).toBe('function')
    expect(typeof etatAccident).toBe('function')
  })
})

describe('2. L\'arithmétique est juste, y compris à cheval sur minuit', () => {
  it('deux heures le même jour', () => {
    expect(heuresEntre('2026-10-24T08:00', '2026-10-24T10:00')).toBe(2)
  })

  it('à cheval sur minuit', () => {
    expect(heuresEntre('2026-10-24T22:00', '2026-10-25T04:00')).toBe(6)
  })

  it('une valeur illisible rend null, pas NaN ni 0', () => {
    expect(heuresEntre('pas une date', '2026-10-24T10:00')).toBeNull()
    expect(heuresEntre(null, null)).toBeNull()
  })
})

describe('3. Le délai et les destinataires viennent du pays', () => {
  it('le Bénin déclare 48 heures', () => {
    expect(delaiLegalHeures('BJ')).toBe(48)
  })

  it('le Bénin déclare deux destinataires simultanés', () => {
    const d = destinatairesPays('BJ')
    expect(d).toHaveLength(2)
    expect(d.every(x => x.simultane === true)).toBe(true)
    expect(d.map(x => x.cle)).toEqual(['inspection_travail', 'cnss'])
  })

  it('le Congo ne déclare AUCUN délai', () => {
    expect(delaiLegalHeures('CG')).toBeNull()
  })

  it('et aucun destinataire', () => {
    expect(destinatairesPays('CG')).toEqual([])
  })

  it('un pays sans fiche ne rend rien, il ne lève pas', () => {
    expect(obligationAccident('XX')).toBeNull()
    expect(delaiLegalHeures('XX')).toBeNull()
  })
})

describe('4. Le Congo ne recopie PAS les 48 heures du Bénin', () => {
  const e = etatAccident(
    { survenu_le: '2026-10-24T08:00', informe_le: '2026-10-24T09:00', declarations: {} },
    'CG', '2026-10-30T09:00',
  )

  it('le calcul est refusé', () => {
    expect(e.calculable).toBe(false)
  })

  it('et le refus dit pourquoi — un délai absent n\'est pas un oubli', () => {
    expect(e.motif).toContain('aucun délai')
    expect(e.motif).toContain('recopier le délai d\'un autre pays')
  })

  it('aucun retard n\'est affirmé, dans un sens ni dans l\'autre', () => {
    expect(e.en_retard).toBeNull()
    expect(e.retard).toBeNull()
  })

  it('aucun destinataire n\'est inventé', () => {
    expect(e.destinataires).toEqual([])
  })
})

describe('5. Le déclencheur est celui que le pays nomme', () => {
  it('le Bénin part de l\'information de l\'employeur', () => {
    const o = OBLIGATIONS_BJ.find(x => x.domaine === DOMAINE_ACCIDENT)
    expect(declarationChampDeclencheur(o)).toBe('informe_le')
  })

  it('un pays qui partirait de l\'accident lirait un autre champ', () => {
    const o = { delai: { evenement: 'accident' } }
    expect(declarationChampDeclencheur(o)).toBe('accident_le')
  })

  it('sans déclencheur renseigné, le délai n\'est pas calculable', () => {
    const e = etatAccident({ survenu_le: '2026-10-20T10:00' }, 'BJ', '2026-10-24T14:00')
    expect(e.calculable).toBe(false)
    expect(e.motif).toContain('déclencheur')
  })

  it('un accident le 20 informé le 24 échoit le 26, pas le 22', () => {
    const e = etatAccident(
      { survenu_le: '2026-10-20T10:00', informe_le: '2026-10-24T13:00' },
      'BJ', '2026-10-24T14:00',
    )
    expect(e.calculable).toBe(true)
    expect(e.destinataires[0].heures).toBe(1)
    expect(new Date(e.echeance).getDate()).toBe(26)
  })
})

describe('6. 49 heures, c\'est déjà en retard — et le retard est acquis', () => {
  const e = etatAccident({
    informe_le: '2026-10-24T09:00',
    declarations: { cnss: '2026-10-26T10:00' },
  }, 'BJ', '2026-10-26T10:00')

  it('la CNSS est déclarée mais en retard de 1 h', () => {
    const cnss = e.destinataires.find(d => d.cle === 'cnss')
    expect(cnss.heures).toBe(49)
    expect(cnss.etat).toBe(ETAT_DECLARATION.EN_RETARD)
  })

  it('le dépassement est nommé', () => {
    const cnss = e.retard.find(r => r.destinataire.includes('Caisse'))
    expect(cnss.depassement).toBe(1)
  })

  it('un destinataire jamais déclaré après l\'échéance est EN RETARD, pas « à faire »', () => {
    const insp = e.destinataires.find(d => d.cle === 'inspection_travail')
    expect(insp.etat).toBe(ETAT_DECLARATION.EN_RETARD)
    expect(e.complet).toBe(false)
    expect(e.retard).toHaveLength(2)
  })
})

describe('7. Les deux destinataires sont obligatoires', () => {
  it('déclarés tous les deux à temps : complet et à l\'heure', () => {
    const e = etatAccident({
      informe_le: '2026-10-24T09:00',
      declarations: { inspection_travail: '2026-10-25T09:00', cnss: '2026-10-26T08:00' },
    }, 'BJ', '2026-10-26T10:00')
    expect(e.complet).toBe(true)
    expect(e.en_retard).toBe(false)
    expect(e.retard).toHaveLength(0)
  })
})

describe('8. Le registre classe, compte et nomme', () => {
  const accidents = [
    { id: 'a2', employee_id: 's1', salarie_nom: 'BIYOKILA Hippo', survenu_le: '2026-10-23', informe_le: '2026-10-23T18:00', declarations: { inspection_travail: '2026-10-24T09:00' } },
    { id: 'a1', employee_id: 's2', salarie_nom: 'BAYLE Emma', survenu_le: '2026-09-01', informe_le: '2026-09-01T10:00', declarations: { inspection_travail: '2026-09-02T10:00', cnss: '2026-09-02T10:00' } },
    { id: 'a3', employee_id: 's3', salarie_nom: 'HECTOR H', survenu_le: null, informe_le: null, declarations: {} },
  ]
  const r = construireRegistreAccidents(accidents, 'BJ', { maintenant: '2026-10-24T12:00' })

  it('l\'ordre est chronologique, le sans-date va en fin', () => {
    expect(r.lignes[0].id).toBe('a1')
    expect(r.lignes[1].id).toBe('a2')
    expect(r.lignes[2].id).toBe('a3')
  })

  it('un accident sans date n\'est pas daté de 1970', () => {
    expect(r.lignes[2].survenu_le).toBeNull()
  })

  it('un accident partiellement déclaré est « EN COURS », pas en retard', () => {
    const a2 = r.lignes.find(l => l.id === 'a2').etat
    expect(a2.complet).toBe(false)
    expect(a2.en_retard).toBeNull()
    const g = r.avertissements.map(a => a.gravite)
    expect(g).toContain('en_cours')
    expect(g).toContain('manquant')
    expect(g).not.toContain('retard')
  })

  it('le registre congolais se tient, mais ne juge RIEN', () => {
    const cg = construireRegistreAccidents([accidents[0]], 'CG', { maintenant: '2026-10-24T12:00' })
    expect(cg.tenable).toBe(true)
    expect(cg.juge).toBe(false)
    expect(cg.avertissements.some(a => a.gravite === 'manquant')).toBe(true)
  })
})

describe('9. Le retard est qualifié d\'irréversible', () => {
  const r = construireRegistreAccidents([{
    id: 'x', salarie_nom: 'RETARD', survenu_le: '2026-01-01',
    informe_le: '2026-01-01T08:00', declarations: {},
  }], 'BJ', { maintenant: '2026-01-10T08:00' })

  it('la formulation dit qu\'il se documente, pas qu\'il se corrige', () => {
    const av = r.avertissements.find(a => a.gravite === 'retard')
    expect(av.texte).toContain('ne se corrige pas, il se documente')
    expect(av.texte).toContain('48 heures')
    expect(av.texte).toContain('BJ')
  })
})

describe('10. Les mentions viennent de la fiche, jamais du module', () => {
  it('le Bénin cite ses textes avec leur niveau de preuve', () => {
    const m = mentionsObligatoires('BJ')
    expect(m.length).toBeGreaterThan(0)
    expect(m.some(x => x.texte.includes('98-019'))).toBe(true)
  })

  it('et déclare que la forme officielle n\'a pas été lue', () => {
    const m = mentionsObligatoires('BJ')
    expect(m.some(x => x.texte.includes('PAS un formulaire'))).toBe(true)
  })

  it('un pays sans obligation ne produit qu\'une mention honnête', () => {
    const m = mentionsObligatoires('XX')
    expect(m).toHaveLength(1)
    expect(m[0].texte).toContain('Aucune obligation')
  })
})

describe('11. Cohérence entre la fiche et le module', () => {
  it('le domaine accident existe dans les deux fiches', () => {
    expect(OBLIGATIONS_BJ.some(o => o.domaine === DOMAINE_ACCIDENT)).toBe(true)
    expect(OBLIGATIONS_CG.some(o => o.domaine === DOMAINE_ACCIDENT)).toBe(true)
  })

  it('la fiche béninoise déclare bien l\'arrêté non lu sur la forme officielle', () => {
    const o = FICHE_BJ.obligations.find(x => x.domaine === DOMAINE_ACCIDENT)
    expect(o.forme.officiel_non_lu).toBe(true)
    expect(o.avertissements.some(t => t.includes('état des faits'))).toBe(true)
  })
})
