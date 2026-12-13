// src/lib/__tests__/etatContrats.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 📊 LES COMPTES DE LA PAGE CONTRAT
//
// ⚠️ Ce qui est vérifié ici n'est pas de l'affichage : c'est qu'un compte ne
//    mente pas. Un KPI faux est pire qu'un KPI absent — il fait prendre une
//    décision sur un chiffre qui n'existe pas.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from 'vitest'
import {
  ETATS_DOSSIER,
  etatDesContrats,
  etatDUneFiche,
  manquesDUneFiche,
  phraseDePortee,
} from '../etatContrats'

const cdiComplet = {
  contract_type: 'CDI',
  hire_date: '2024-03-16',
  essai_jours: 30,
}
const cddComplet = {
  contract_type: 'CDD',
  hire_date: '2024-01-02',
  contract_end_date: '2024-12-31',
  essai_jours: 0,
}

describe('1. ⚠️ LE TERME N’EST EXIGÉ QUE D’UN CONTRAT QUI EN A BESOIN', () => {
  it('un CDI sans date de fin est COMPLET — c’est un contrat sans terme', () => {
    expect(etatDUneFiche(cdiComplet).etat).toBe(ETATS_DOSSIER.COMPLET)
  })

  it('un CDD sans terme est INCOMPLET — et le manque est nommé', () => {
    const r = etatDUneFiche({ contract_type: 'CDD', hire_date: '2024-01-02', essai_jours: 0 })
    expect(r.etat).toBe(ETATS_DOSSIER.INCOMPLET)
    expect(r.manques).toContain('terme du contrat')
  })

  it('un stage sans terme est incomplet aussi', () => {
    const r = manquesDUneFiche({ contract_type: 'Stage', hire_date: '2024-01-02' })
    expect(r.manques).toContain('terme du contrat')
  })
})

describe('2. ⚠️ `essai_jours` NULL ≠ 0', () => {
  it('NULL veut dire « personne n’a renseigné »', () => {
    expect(manquesDUneFiche({ ...cdiComplet, essai_jours: null }).essaiRenseigne).toBe(false)
  })

  it('0 est une VRAIE réponse : « pas d’essai »', () => {
    expect(manquesDUneFiche({ ...cdiComplet, essai_jours: 0 }).essaiRenseigne).toBe(true)
  })

  it('0 ne rend pas le dossier incomplet', () => {
    expect(etatDUneFiche({ ...cdiComplet, essai_jours: 0 }).etat).toBe(ETATS_DOSSIER.COMPLET)
  })

  it('NULL ne rend pas non plus le dossier incomplet : c’est un trou, pas un manque de contrat', () => {
    expect(etatDUneFiche({ ...cdiComplet, essai_jours: null }).etat).toBe(ETATS_DOSSIER.COMPLET)
  })
})

describe('3. ⚠️ SANS TYPE, LE DOSSIER N’EST PAS « INCOMPLET » MAIS « MANQUE »', () => {
  it('un salarié sans type tombe dans MANQUE, pas dans INCOMPLET', () => {
    const r = etatDUneFiche({ contract_type: null, hire_date: null })
    expect(r.etat).toBe(ETATS_DOSSIER.MANQUE)
    expect(r.manques).toContain('type de contrat')
  })

  it('⚠️ il n’est JAMAIS qualifié de non conforme — les seuls mots sont des champs', () => {
    const r = etatDUneFiche({ contract_type: null })
    for (const m of r.manques) {
      expect(m).not.toMatch(/conforme|infraction|illégal/i)
    }
  })
})

describe('4. Les comptes d’une entreprise', () => {
  const effectif = [
    cdiComplet,
    cddComplet,
    { contract_type: null, hire_date: null },          // MANQUE
    { contract_type: 'CDD', hire_date: '2024-01-01' }, // INCOMPLET (terme)
    { contract_type: 'CDI', hire_date: '2024-05-01', essai_jours: null },
  ]

  it('le total est celui des lignes reçues, pas un compte deviné', () => {
    expect(etatDesContrats(effectif).total).toBe(5)
  })

  it('« avec un contrat » = un type renseigné', () => {
    const r = etatDesContrats(effectif)
    expect(r.avecContrat).toBe(4)
    expect(r.sansType).toBe(1)
    expect(r.avecContrat + r.sansType).toBe(r.total)
  })

  it('complets + incomplets + manque = le total', () => {
    const r = etatDesContrats(effectif)
    /*  ⚠️ TROIS, PAS DEUX — et c'est le cas le plus utile du fichier.
        Le cinquième salarié est un CDI dont `essai_jours` vaut NULL. Je
        m'attendais à ce qu'il compte comme incomplet. Il est COMPLET, et il
        a raison de l'être : NULL veut dire « personne n'a renseigné un
        essai », pas « il manque une pièce du contrat ». C'est ma première
        attente qui était fausse, pas le calcul.
        Si ce nombre change un jour, c'est que quelqu'un a décidé qu'un essai
        non renseigné rend un dossier incomplet — et cette décision se prend
        dans le module, pas dans un test. */
    expect(r.complets).toBe(3)   // cdiComplet, cddComplet, le CDI à essai NULL
    expect(r.incomplets).toBe(1) // CDD sans terme
    expect(r.complets + r.incomplets + r.sansType).toBe(r.total)
  })

  it('l’essai non renseigné se compte à part, et le 0 n’y entre pas', () => {
    // cdiComplet a 30, cddComplet a 0, l’incomplet et le manque n’ont rien,
    // le dernier a null → trois sans valeur
    expect(etatDesContrats(effectif).essaiNonRenseigne).toBe(3)
  })

  it('les types sont comptés sous leur nom réel', () => {
    expect(etatDesContrats(effectif).parType).toEqual({ CDI: 2, CDD: 2 })
  })

  it('⚠️ le manque le plus fréquent dit par où commencer', () => {
    const r = etatDesContrats([
      { contract_type: null }, { contract_type: null },
      { contract_type: 'CDI', hire_date: '2024-01-01', essai_jours: 30 },
    ])
    expect(r.plusFrequentManque).toBe('type de contrat')
  })

  it('une liste vide ne casse rien et ne divise pas par zéro', () => {
    const r = etatDesContrats([])
    expect(r.total).toBe(0)
    expect(r.plusFrequentManque).toBeNull()
  })

  it('une valeur qui n’est pas un tableau ne casse rien', () => {
    expect(etatDesContrats(null).total).toBe(0)
    expect(etatDesContrats(undefined).total).toBe(0)
  })
})

describe('5. ⚠️ LA PHRASE DE PORTÉE NE DOIT JAMAIS ACCUSER', () => {
  it('elle rappelle qu’un contrat verbal est valable', () => {
    const p = phraseDePortee({ total: 10, sansType: 3 })
    expect(p).toMatch(/verbal/)
    expect(p).toMatch(/valable/)
  })

  it('⚠️ elle ne dit jamais « non conforme » ni « irrégulier »', () => {
    const p = phraseDePortee({ total: 10, sansType: 3 })
    expect(p).not.toMatch(/non conforme|irrégulier/i)
  })

  it('⚠️ elle NOMME l’infraction pour la DÉMENTIR — nuance, pas contournement', () => {
    /*  Le mot « infraction » apparaît dans la phrase, et c'est voulu :
        « Ce n'est pas une infraction ». Une interdiction sèche du mot
        m'aurait fait écrire une phrase plus vague, et un lecteur qui craint
        une infraction n'y aurait pas trouvé sa réponse. Ce qui compte est
        que la phrase DÉSIGNE le soupçon puis l'écarte — pas qu'elle évite
        le vocabulaire. */
    const p = phraseDePortee({ total: 10, sansType: 3 })
    expect(p).toMatch(/n’est pas une infraction/i)
  })

  it('sans trou, elle dit que « complet » ne vaut pas « conforme »', () => {
    expect(phraseDePortee({ total: 10, sansType: 0 })).toMatch(/conformité/i)
  })

  it('elle se tait sur une entreprise sans salarié', () => {
    expect(phraseDePortee({ total: 0, sansType: 0 })).toBeNull()
  })
})
