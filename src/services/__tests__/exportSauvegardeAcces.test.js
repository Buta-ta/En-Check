// src/services/__tests__/exportSauvegardeAcces.test.js
//
// ═══════════════════════════════════════════════════════════════════════════
// « IL EST OÙ LE BOUTON ? »
// ═══════════════════════════════════════════════════════════════════════════
//
//   La page `/export-sauvegarde` existait, la route aussi — mais AUCUN LIEN
//   n'y menait. Une page qu'on ne peut pas atteindre ne sert à rien, et c'est
//   exactement le défaut qu'a relevé le fondateur : « il est où le bouton qui
//   m'emmène vers /export-sauvegarde ».
//
//   Ces tests vérifient le CHEMIN COMPLET, pas seulement que la page existe :
//     1. la section de menu contient bien l'entrée, avec le bon chemin ;
//     2. elle n'est visible QUE pour un super_admin ;
//     3. un administrateur d'entreprise ne la voit PAS ;
//     4. la route existe dans App.jsx et reste sous `requireSuperAdmin` ;
//     5. le libellé est lisible par un humain (pas un identifiant technique).
//
//   ⚠️ LE PIÈGE ÉVITÉ : vérifier seulement que `App.jsx` contient la chaîne
//   « /export-sauvegarde » passerait aussi si la route acceptait n'importe qui.
//   Chaque test vérifie donc la CONDITION, pas la présence du texte.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { sectionsNavAdmin } from '../../components/coque/sectionsNavAdmin'

//  `moduleActif` : dans une page réelle, la page appelante le calcule sur son
//  entreprise active. Ici, tout est actif — on teste le menu, pas les modules.
const toutActif = () => true
const superAdmin = { role: 'super_admin' }
const adminEntreprise = { role: 'admin' }

function toutesLesEntrees(admin) {
  const sections = sectionsNavAdmin({ admin, moduleActif: toutActif })
  return sections.flatMap((s) => s.items.map((i) => ({ ...i, section: s.id })))
}

describe('le bouton d’export est atteignable', () => {
  it('existe dans le menu d’un super-admin, avec le bon chemin', () => {
    const entrees = toutesLesEntrees(superAdmin)
    const entree = entrees.find((e) => e.path === '/export-sauvegarde')

    expect(entree, 'aucune entrée de menu ne mène à /export-sauvegarde').toBeTruthy()
    expect(entree.show).toBe(true)
  })

  it('porte un libellé lisible, pas un identifiant technique', () => {
    const entree = toutesLesEntrees(superAdmin).find(
      (e) => e.path === '/export-sauvegarde'
    )
    //  Un humain doit comprendre ce que fait le bouton sans lire le code.
    expect(entree.label).toMatch(/export/i)
    expect(entree.label).toMatch(/sauvegarde/i)
    //  Pas de tiret bas, pas de slash : c'est un libellé, pas une route.
    expect(entree.label).not.toMatch(/[\/_]/)
  })

  it('a une icône, pour ne pas être une ligne de texte nue', () => {
    const entree = toutesLesEntrees(superAdmin).find(
      (e) => e.path === '/export-sauvegarde'
    )
    expect(entree.icon).toBeTruthy()
  })

  it('n’apparaît PAS pour un administrateur d’entreprise', () => {
    const entrees = toutesLesEntrees(adminEntreprise)
    const entree = entrees.find((e) => e.path === '/export-sauvegarde')

    //  ⚠️ Ce test est le plus important : le fichier exporté contient les
    //  empreintes de mots de passe. Un admin d'entreprise ne doit pas pouvoir
    //  le produire.
    expect(entree).toBeUndefined()
  })

  it('est rangé dans la section réservée au super-admin', () => {
    const entree = toutesLesEntrees(superAdmin).find(
      (e) => e.path === '/export-sauvegarde'
    )
    //  « En-Check interne » : l'intérieur de la maison.
    expect(entree.section).toBe('interne')
  })
})

describe('la route reste protégée', () => {
  const appjsx = fs.readFileSync(
    path.resolve(__dirname, '../../App.jsx'),
    'utf8'
  )

  it('la route existe', () => {
    expect(appjsx).toContain('/export-sauvegarde')
  })

  it('la route exige requireSuperAdmin', () => {
    //  On isole le bloc de la route pour vérifier SA condition, et non une
    //  condition qui traînerait ailleurs dans le fichier.
    const debut = appjsx.indexOf('/export-sauvegarde')
    expect(debut).toBeGreaterThan(-1)
    const bloc = appjsx.slice(debut, debut + 400)
    expect(bloc).toMatch(/requireSuperAdmin/)
  })
})
