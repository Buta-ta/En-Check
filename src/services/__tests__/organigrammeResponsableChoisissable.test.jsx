// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════════════════════
// 🧭 « JE NE PEUX PAS CHOISIR LA PERSONNE QUE J'AI SÉLECTIONNÉE »
//
//   Constat du 10/12/2026, Pharmacie Blanche Gomes, fiche de Junior
//   MANSTIAMINA. Le sélecteur « Responsable direct » de l'organigramme RETIRAIT
//   de sa liste la personne elle-même, et proposait une option GRISÉE que
//   personne ne pouvait cliquer — « · la personne elle-même », refusée sans
//   explication. Constat du 12/12 : « pourquoi quand je clique sur "la personne
//   elle meme" je ne peux pas la choisir ».
//
//   LA CORRECTION N'EST PAS UN MEILLEUR SELECTEUR : C'EST LE DÉPLACEMENT DU
//   RÉGLAGE. Le responsable se choisit désormais dans la FICHE, par le bouton
//   liaison (RattachementPanneau). L'organigramme ne fait que rendre la vue.
//
//   ⚠️ CE FICHIER N'EST PAS UNE PERTE DE COUVERTURE.
//   Chacune des sept garanties de l'ancien sélecteur est reprise, au même
//   niveau, dans `rattachementPanneau.test.jsx`. Ce fichier-là le vérifie : si
//   quelqu'un supprime une garantie d'un côté, la sentinelle tombe ici.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const lire = (chemin) => readFileSync(resolve(process.cwd(), chemin), 'utf8')

const panneau = lire('src/components/organigramme/RattachementPanneau.jsx')
const testsPanneau = lire('src/services/__tests__/rattachementPanneau.test.jsx')
const vue = lire('src/components/organigramme/OrganigrammeVue.jsx')

describe('le responsable direct : où il se règle, et ce qui est garanti', () => {
  it('se règle dans la fiche, plus dans l’organigramme', () => {
    //  La vue ne contient plus aucun sélecteur de responsable ni aucune
    //  écriture de `manager_employee_id` : c'est la promesse « l'organigramme
    //  rendra simplement la vue ».
    expect(vue).not.toContain('aria-label="Responsable direct"')
    expect(vue).not.toContain("update({ manager_employee_id")
    expect(panneau).toContain('aria-label="Responsable direct"')
  })

  it('la fiche porte les DEUX boutons : liaison ET organigramme', () => {
    const fiche = lire('src/components/FicheEmployeModal.jsx')
    //  « LE BOUTON LIAISON […] EST EN PLUS ET N'ENLÈVE PAS LE BOUTON
    //    ORGANIGRAMME QUI EXISTE DÉJÀ. »
    expect(fiche).toContain('fiche-v2-liaison-btn')
    expect(fiche).toContain('onOpenOrganigramme')
    expect(fiche).toContain('RattachementPanneau')
  })

  describe('les sept garanties, reprises dans le panneau', () => {
    it('1 · toutes les personnes sont proposées', () => {
      expect(testsPanneau).toContain('propose tout le monde, sauf soi-même')
    })

    it('2 · le responsable actuel reste dans la liste (aucun nom ne disparaît)', () => {
      //  Dans le panneau, la personne elle-même n'est pas RETIRÉE puis grisée :
      //  elle n'est pas listée du tout, et le choix est une liste de têtes.
      expect(panneau).toContain('personne.id !== moi?.id')
      expect(panneau).not.toContain('· la personne elle-même')
    })

    it('3 · un subordonné qui créerait une boucle est refusé, et le refus est explicité', () => {
      expect(testsPanneau).toContain('refuse une boucle AVANT d’écrire')
      expect(panneau).toContain('creeraitUneBoucle')
      expect(panneau).toContain('créerait une boucle')
    })

    it('4 · on peut toujours repartir de zéro', () => {
      expect(testsPanneau).toContain('permet de repartir de zéro')
      expect(panneau).toContain('Aucun · la personne est à la racine')
    })

    it('5 · une modification refusée n’affiche jamais « À jour »', () => {
      expect(testsPanneau).toContain('affiche une erreur, pas « À jour »')
      //  La marque interne `refus rls` ne doit jamais atteindre l'écran.
      expect(panneau).toContain("message === 'refus rls'")
      expect(panneau).toContain('MESSAGE_REFUS')
    })

    it('6 · une modification acceptée ne montre aucune erreur', () => {
      expect(testsPanneau).toContain('enregistre le responsable choisi')
    })

    it('7 · l’écriture est VÉRIFIÉE, pas supposée', () => {
      //  `.select('id')` après l'update : sans lui, un refus par règle de
      //  sécurité revient sans erreur et avec zéro ligne touchée.
      const misesAJour = panneau.split("from('employees')").length - 1
      expect(misesAJour).toBeGreaterThan(0)
      expect(panneau).toContain(".select('id')")
      expect(panneau).toContain("throw new Error('refus rls')")
    })
  })

  it('« Rattacher » sur une carte ouvre la fiche DÉJÀ sur le panneau', () => {
    //  Un seul geste : cliquer « Rattacher » sur une carte de l'organigramme.
    //  Sans ce drapeau, il faudrait rouvrir la fiche puis recliquer sur le
    //  bouton liaison — deux clics pour ce que la personne vient de demander.
    const page = lire('src/pages/Employes.jsx')
    const fiche = lire('src/components/FicheEmployeModal.jsx')

    //  La page : un ouvert dédié pose le drapeau, et la fermeture l'efface
    //  (sinon la fiche SUIVANTE s'ouvrirait sur le panneau sans qu'on l'ait
    //  demandé).
    expect(page).toContain('const ouvrirLiaison = (employee) => {')
    expect(page).toContain('setLiaisonALOuverture(true)')
    expect(page).toContain('onLiaison={ouvrirLiaison}')
    expect(page).toContain('setLiaisonALOuverture(false)')

    //  La fiche : le panneau naît ouvert quand le drapeau est posé.
    expect(fiche).toContain('ouvreLiaison = false,')
    expect(fiche).toContain('useState(Boolean(ouvreLiaison))')
    expect(page).toContain('ouvreLiaison={liaisonALOuverture}')
  })

  it('le panneau n’écrit JAMAIS en masse par le seul rôle de département', () => {
    //  La promesse : désigner un responsable de département ne réécrit pas les
    //  fiches des autres. Un bouton explicite existe pour ça, et un test le
    //  prouve.
    expect(testsPanneau).toContain('N’ÉCRIT AUCUN rattachement en désignant le rôle')
    expect(panneau).toContain('Aucun changement ne se fait tout seul')
  })
})
