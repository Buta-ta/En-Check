// @vitest-environment jsdom
/**
 * LA VÉRIFICATION DU CONTRAT — R4 : vérifier, pas générer
 * ═══════════════════════════════════════════════════════════════════════════
 * Ce composant est le seul endroit où la fiche salarié confronte une saisie à
 * la loi. Trois choses doivent être vraies, et ce sont ces tests :
 *
 *   1. il DIT ce que la loi exige (article cité, limite chiffrée) ;
 *   2. il ne produit AUCUN contrat type — c'est une vérification ;
 *   3. il ne dit JAMAIS « conforme » quand il n'a rien vérifié.
 *
 * ⚠️ Le point 3 est celui qui a coûté le plus cher dans ce dépôt : sept écrans
 *    ont déjà transformé une ignorance en conformité. Ici on le garde par le
 *    texte, pas par l'intention.
 */

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'

import VerificationContrat from '../VerificationContrat'

let host, root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  root.unmount()
  host.remove()
})

const N = (t) => String(t ?? '').replace(/[\u00a0\u202f\u2009]/g, ' ')
const texte = () => N(host.textContent || '')

async function rendre(props) {
  await act(async () => {
    root.render(<VerificationContrat {...props} />)
  })
}

describe('1. Un CDD sans terme est signalé, article à l’appui', () => {
  beforeEach(async () => {
    await rendre({
      codePays: 'BJ',
      contrat: { contract_type: 'CDD', contract_end_date: null },
    })
  })

  it('le titre dit ce que l’objet fait', () => {
    expect(texte()).toContain('Vérification du contrat')
  })

  it('le manque porte son niveau ET sa citation', () => {
    const t = texte()
    expect(t).toContain('À corriger')
    expect(t).toContain('contract_end_date')
    expect(t).toContain('date de fin')
  })

  it('l’exigence d’écrit est dite NON VÉRIFIÉE, pas conforme', () => {
    //  🔴 Le produit ne stocke pas l'existence du document signé. Il doit le
    //     dire. « Non vérifié » est la seule mention honnête.
    expect(texte()).toContain('Non vérifié')
  })
})

describe('2. Un essai trop long est chiffré, pas seulement signalé', () => {
  it('120 jours d’essai pour un employé : le dépassement est nommé', async () => {
    await rendre({
      codePays: 'BJ',
      contrat: {
        contract_type: 'CDI',
        essai_jours: 120,
        //  ⚠️ `classification` ET PAS `categorie` : c'est ce que la fiche
        //     enregistre. Le test passe par le même chemin que l'écran.
        classification: 'employe',
      },
    })
    const t = texte()
    expect(t).toMatch(/jours de trop/)
    expect(t).toContain('CCT 2005, art. 9')
  })

  it('un essai dans la limite ne produit pas de « à corriger »', async () => {
    await rendre({
      codePays: 'BJ',
      contrat: { contract_type: 'CDI', essai_jours: 30, classification: 'employe' },
    })
    expect(texte()).not.toContain('À corriger')
  })
})

describe('3. Un temps partiel change le régime, et le dit', () => {
  it('20 h/semaine est qualifié temps partiel, avec son conséquence', async () => {
    await rendre({
      codePays: 'BJ',
      contrat: { contract_type: 'CDI', contract_hours_per_month: 86.67 },
    })
    const t = texte()
    expect(t).toContain('temps partiel')
    expect(t).toContain('heures COMPLÉMENTAIRES')
    expect(t).toContain('art. 14')
  })
})

describe('4. ⚠️ Rien à signaler n’est PAS une attestation de conformité', () => {
  beforeEach(async () => {
    //  Un CDI complet : type lu, pas de terme requis, pas d'essai saisi.
    await rendre({
      codePays: 'BJ',
      contrat: { contract_type: 'CDI', contract_end_date: null },
    })
  })

  it('l’écran écrit « aucun point relevé », jamais « conforme »', () => {
    const t = texte()
    expect(t).toContain('Aucun point relevé')
    expect(t).toContain('Ce n’est pas une attestation de conformité')
    //  ⚠️ Le mot « conforme » ne doit apparaître que NÉGATIVEMENT.
    expect(t).not.toMatch(/contrat conforme/i)
  })

  it('il rappelle qu’il ne lit pas le document signé', () => {
    expect(texte()).toContain('ne lit pas le document signé')
  })
})

describe('5. Aucune génération de document — la ligne rouge de R4', () => {
  /*  ⚠️ CE TEST EXIGEAIT « AUCUN `<a>` », ET C'ÉTAIT UN RACCOURCI.
      L'intention de R4 n'est pas « pas de lien » : c'est « aucun document
      produit, aucun modèle à imprimer, rien à télécharger ». Le round 199 a
      ajouté un lien vers la page de DOCUMENTATION — un lien interne, qui ne
      produit aucun fichier. Interdire tout `<a>` aurait fait échouer ce test
      pour une raison qui n'a rien à voir avec sa ligne rouge, et la tentation
      aurait été de le supprimer. On le rend donc PRÉCIS au lieu de l'élargir
      ou de le jeter : chaque lien doit mener à la documentation, et aucun ne
      doit télécharger quoi que ce soit. */
  it('aucun bouton, aucun téléchargement, aucun modèle', async () => {
    await rendre({ codePays: 'BJ', contrat: { contract_type: 'CDD' } })
    expect(host.querySelectorAll('button').length).toBe(0)
    expect(texte()).not.toMatch(/télécharger|imprimer|générer|modèle/i)
  })

  it('⚠️ les seuls liens mènent à la documentation — aucun ne produit un fichier', async () => {
    await rendre({ codePays: 'BJ', contrat: { contract_type: 'CDD' } })
    const liens = [...host.querySelectorAll('a')]
    expect(liens.length).toBeGreaterThan(0)
    for (const lien of liens) {
      expect(lien.getAttribute('href')).toMatch(/^\/documentation/)
      expect(lien.hasAttribute('download')).toBe(false)
      expect(lien.getAttribute('target')).not.toBe('_blank')
    }
  })
})

describe('6. Un pays sans règle ne contrôle rien, et le dit', () => {
  beforeEach(async () => {
    await rendre({
      codePays: 'CG',
      contrat: { contract_type: 'CDD', contract_end_date: null },
    })
  })

  it('« aucune règle connue » remplace le silence', () => {
    const t = texte()
    expect(t).toMatch(/Aucune règle de contrat n’est connue/)
    expect(t).toContain('ignorance, pas une autorisation')
  })

  it('⚠️ et il ne fabrique pas un manque au nom du Bénin', () => {
    //  Un CDD congolais sans terme n'est pas jugé avec l'article béninois.
    expect(texte()).not.toContain('loi 2017-05')
  })
})
