/**
 * Le registre du personnel EN PDF — ce qui atterrit sur le papier.
 *
 * ⚠️ On ne teste pas jsPDF : on teste ce qu'on lui DONNE. Trois choses
 *    comptent, et aucune ne se voit sur un écran :
 *
 *    1. LES AVERTISSEMENTS SONT DANS LE DOCUMENT. Un registre circule sans
 *       son écran ; si les manques restent dans l'interface, le papier qui
 *       arrive chez l'inspecteur est complet en apparence et faux en réalité.
 *    2. LE TABLEAU PORTE LES HUIT COLONNES, dans l'ordre du document.
 *    3. AUCUN CARACTÈRE QUE LA POLICE NE SAIT PAS DESSINER (WinAnsi). Un
 *       accent qui sort en bouillie ne se voit qu'à l'impression.
 */

import { describe, it, expect, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const recu = vi.hoisted(() => ({ tableaux: [], textes: [] }))

vi.mock('jspdf-autotable', () => ({
  default: (doc, options) => {
    recu.tableaux.push({ tete: options.head?.[0] ?? [], lignes: options.body ?? [] })
    doc.lastAutoTable = { finalY: 120 }
  },
}))

vi.mock('jspdf', () => {
  class FauxDoc {
    constructor() {
      this.textes = []
      this.pages = 1
      this.internal = {
        pageSize: { getWidth: () => 297, getHeight: () => 210 },
        getNumberOfPages: () => this.pages,
      }
    }
    setFont() {} setFontSize() {} setTextColor() {}
    setPage() {}
    text(t, x, y, opt) { this.textes.push({ t, x, y, opt }) }
    splitTextToSize(t) {
      // découpe naïve : une ligne par tranche de 90 caractères
      const out = []
      for (let i = 0; i < t.length; i += 90) out.push(t.slice(i, i + 90))
      return out
    }
    save(nom) { this.saved = nom }
  }
  return { jsPDF: FauxDoc }
})

import { ecrireRegistrePdf, nomFichierRegistre } from '../registrePersonnelPdf'
import { construireRegistre } from '../registrePersonnel'

const salaries = [
  { id: '1', first_name: 'Hippo', last_name: 'BIYOKILA', matricule: 'ENN-0002', contract_type: 'CDI', cnps_number: '23536363', hire_date: '2026-09-24', position: 'Comptable', is_active: true },
  { id: '2', first_name: 'Emma', last_name: 'BAYLE', matricule: 'ENN-0001', contract_type: null, cnps_number: null, hire_date: null, position: null, is_active: true },
  { id: '3', first_name: 'A', last_name: 'RECETTE', matricule: 'REC-0001', contract_type: null, cnps_number: null, hire_date: null, position: null, is_active: true },
]

const registre = () => construireRegistre(salaries, { entreprise: 'EN-NOUS', edite_le: '2026-10-24' })

const texteComplet = (doc) => doc.textes.map(t => String(t.t)).join(' | ')

describe('1. Les avertissements sont SUR le document', () => {
  it('le nombre de numéros CNPS manquants est imprimé', () => {
    recu.tableaux.length = 0
    const doc = ecrireRegistrePdf(registre())
    expect(texteComplet(doc)).toMatch(/sans numéro de sécurité sociale/)
    expect(texteComplet(doc)).toMatch(/2 salarié/)
  })

  it('les personnes concernées sont NOMMÉES sur le papier', () => {
    const doc = ecrireRegistrePdf(registre())
    const t = texteComplet(doc)
    expect(t).toMatch(/BAYLE Emma/)
    expect(t).toMatch(/RECETTE A/)
  })

  it('un registre complet n’imprime AUCUN avertissement', () => {
    const parfait = construireRegistre(
      salaries.map(s => ({ ...s, cnps_number: '111', contract_type: 'CDI', hire_date: '2026-01-01', position: 'X' })),
      { entreprise: 'EN-NOUS' },
    )
    const doc = ecrireRegistrePdf(parfait)
    expect(texteComplet(doc)).not.toMatch(/sans numéro/)
    expect(texteComplet(doc)).not.toMatch(/sans type de contrat/)
  })
})

describe('2. Le tableau porte les huit colonnes', () => {
  it('l’en-tête est celui du registre, dans l’ordre', () => {
    recu.tableaux.length = 0
    ecrireRegistrePdf(registre())
    expect(recu.tableaux).toHaveLength(1)
    expect(recu.tableaux[0].tete).toEqual([
      'N°', 'Nom et prénom', 'Matricule', 'Emploi',
      'Contrat', 'Embauche', 'Fin', 'N° CNPS',
    ])
  })

  it('chaque ligne a huit cellules, et les trous disent « non renseigné »', () => {
    recu.tableaux.length = 0
    ecrireRegistrePdf(registre())
    const lignes = recu.tableaux[0].lignes
    expect(lignes).toHaveLength(3)
    for (const l of lignes) expect(l).toHaveLength(8)
    const emma = lignes.find(l => /BAYLE/.test(l[1]))
    expect(emma[4]).toBe('non renseigné')  // contrat
    expect(emma[7]).toBe('non renseigné')  // CNPS
  })

  it('un registre vide imprime une ligne explicite, pas un tableau muet', () => {
    recu.tableaux.length = 0
    ecrireRegistrePdf(construireRegistre([]))
    expect(recu.tableaux[0].lignes[0][0]).toMatch(/Aucun salarie/)
  })
})

describe('3. Rien que la police ne saurait pas dessiner', () => {
  // WinAnsi = latin-1 + quelques ponctuations françaises. On teste par
  // liste BLANCHE (code <= 255 ou caractère autorisé), sans écrire de
  // plage de contrôle dans une expression régulière.
  const AUTORISES = '\u20AC\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u017D\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u017E\u0178'
  const imprimable = (c) => c.codePointAt(0) <= 0xff || AUTORISES.includes(c)
  const sansCommentaires = (source) => source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n').filter(l => !l.trim().startsWith('//')).join('\n')

  it('le générateur n’écrit aucun caractère hors WinAnsi', () => {
    const src = sansCommentaires(
      fs.readFileSync(path.resolve(import.meta.dirname, '../registrePersonnelPdf.js'), 'utf8'),
    )
    const fautifs = new Set()
    for (const l of src.split('\n')) for (const c of l) if (!imprimable(c)) fautifs.add(c)
    expect([...fautifs]).toEqual([])
  })

  it('les libellés du registre sont eux aussi imprimables', () => {
    const src = sansCommentaires(
      fs.readFileSync(path.resolve(import.meta.dirname, '../registrePersonnel.js'), 'utf8'),
    )
    const fautifs = new Set()
    for (const l of src.split('\n')) for (const c of l) if (!imprimable(c)) fautifs.add(c)
    expect([...fautifs]).toEqual([])
  })
})

describe('4. Le nom du fichier est utilisable partout', () => {
  it('sans accent ni espace', () => {
    expect(nomFichierRegistre(registre())).toBe('registre-personnel-en-nous-2026-10-24.pdf')
  })

  it('nomme l’entreprise accentuée proprement', () => {
    const r = construireRegistre([], { entreprise: 'Épicerie du Port ', edite_le: '2026-10-24' })
    expect(nomFichierRegistre(r)).toBe('registre-personnel-epicerie-du-port-2026-10-24.pdf')
  })

  it('ne produit jamais un nom vide', () => {
    expect(nomFichierRegistre(null)).toMatch(/^registre-personnel-entreprise-/)
  })
})
