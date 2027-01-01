import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { remplirFormulaireAccidentCnss } from '../pdfAccidentCnss'

const modele = readFileSync('public/documents-cnss/declaration-accident-travail-bj.pdf')
const policeBytes = readFileSync('public/documents-cnss/DejaVuSans.ttf')
const champ = valeur => ({ statut: 'a_confirmer', valeur })
const identites = {
  employeur: { nom: champ('Atelier'), numeroCnss: champ('001') },
  victime: { nom: champ('DOSSOU'), prenoms: champ('Awa'), numeroCnss: champ('002') },
}
const accident = { survenu_le: '2026-12-28T17:40', circonstances: 'Chute à l’atelier', temoins: 'Koffi, Cotonou' }

describe('Modèle CNSS fourni', () => {
  it('conserve les deux pages du modèle et ajoute des données au recto', async () => {
    const avant = await PDFDocument.load(modele)
    const contenuAvant = avant.getPage(0).node.Contents().toString()
    const resultat = await remplirFormulaireAccidentCnss({ modele, policeBytes, identites, accident, complements: { lieuAccident: 'Atelier', salaire1_brut: '150000', suiteProbable: 'sans_arret' } })
    const apres = await PDFDocument.load(resultat)
    expect(apres.getPageCount()).toBe(2)
    expect(apres.getPage(0).getSize()).toEqual(avant.getPage(0).getSize())
    expect(apres.getPage(1).getSize()).toEqual(avant.getPage(1).getSize())
    expect(apres.getPage(0).node.Contents().toString()).not.toBe(contenuAvant)
    expect(apres.getPage(1).node.Contents().toString()).toBe(avant.getPage(1).node.Contents().toString())
  })

  it('refuse au lieu de tronquer une valeur trop longue', async () => {
    await expect(remplirFormulaireAccidentCnss({ modele, policeBytes, identites, accident, complements: { lieuAccident: 'Très long '.repeat(100) } })).rejects.toThrow(/Lieu de l’accident.*trop long/)
  })

  it('accepte les caractères béninois et refuse les caractères absents de la police', async () => {
    const noms = { ...identites, victime: { ...identites.victime, nom: champ('SƐNOU ƉOSSOU') } }
    await expect(remplirFormulaireAccidentCnss({ modele, policeBytes, identites: noms, accident })).resolves.toBeInstanceOf(Uint8Array)
    await expect(remplirFormulaireAccidentCnss({ modele, policeBytes, identites, accident, complements: { lieuAccident: 'Atelier 🐘' } })).rejects.toThrow(/caractère non pris en charge/)
  })

  it('refuse un modèle de format différent', async () => {
    const autre = await PDFDocument.create()
    autre.addPage([595, 842])
    await expect(remplirFormulaireAccidentCnss({ modele: await autre.save(), policeBytes, identites, accident })).rejects.toThrow(/modèle CNSS/i)
  })
})
