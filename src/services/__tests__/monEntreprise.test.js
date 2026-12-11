// src/services/__tests__/monEntreprise.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🏢 « MON ENTREPRISE » — ce que l'écran a le droit d'affirmer
//
// Quatre garanties, et ce sont elles qui comptent :
//   1. un administrateur ne voit pas l'entreprise d'un autre ;
//   2. un modèle non confirmé est affiché comme une PROPOSITION ;
//   3. une valeur choisie par l'entreprise n'est jamais écrasée par le modèle ;
//   4. aucun libellé ne présente un chiffre comme « légal ».
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from 'vitest'
import {
  ACCUEIL_ADMIN,
  MODELES_HEBDO,
  MODELES_PAR_PAYS,
  REGLES_AFFICHEES,
  accesAutorise,
  cibleRetour,
  entreprisesVisibles,
  formaterHeures,
  libelleStatutModele,
  modelePropose,
  propositionsAlerte,
  statutModele,
} from '../../lib/monEntreprise'

const ENT = { id: 'ent-a', name: 'Fictive A' }
const AUTRE = { id: 'ent-b', name: 'Fictive B' }

describe('Qui voit quoi', () => {
  it('un super-admin voit toutes les entreprises', () => {
    const admin = { role: 'super_admin' }
    expect(entreprisesVisibles(admin, [ENT, AUTRE])).toHaveLength(2)
    expect(accesAutorise(admin, 'ent-b', [ENT, AUTRE])).toBe(true)
  })

  it('un administrateur ne voit que la sienne', () => {
    const admin = { role: 'admin', enterprise_id: 'ent-a' }
    expect(entreprisesVisibles(admin, [ENT, AUTRE])).toEqual([ENT])
    expect(accesAutorise(admin, 'ent-b', [ENT, AUTRE])).toBe(false)
  })

  it('sans administrateur, rien n’est visible', () => {
    expect(entreprisesVisibles(null, [ENT])).toEqual([])
    expect(accesAutorise(null, 'ent-a', [ENT])).toBe(false)
  })

  it('une entreprise absente de la liste n’est pas accessible, même pour un id connu', () => {
    const admin = { role: 'admin', enterprise_id: 'ent-a' }
    expect(accesAutorise(admin, 'ent-a', [])).toBe(false)
  })
})

/*  🚧 ROUND 185 — CE BLOC A CHANGÉ DE DOCTRINE, ET IL FAUT DIRE POURQUOI.
    ⚠️ Avant, le produit proposait « 48 h / 50 h — défaut du produit » et
       aucun pays n'y était rattaché. C'était honnête (aucune source vérifiée)
       mais faux sur le fond : 48 h n'est pas un seuil, c'est la borne du
       premier palier béninois (41e–48e à 12 %), et 50 h est la semaine de
       l'employé de maison. Surtout, l'écran parlait d'un « modèle » pour ce
       qui n'est qu'un SEUIL D'ALERTE.
    ⚠️ Ce qui n'a PAS changé : on n'invente toujours rien. Les propositions
       sont décalées sur la semaine légale du pays (40 h au Bénin, art. 142)
       et, quand le pays ne déclare rien, l'écran le dit au lieu de faire
       passer les 40 h du produit pour les siennes. */
describe('Le seuil d’alerte proposé', () => {
  it('les propositions partent de la semaine légale du pays', () => {
    const { source, propositions } = propositionsAlerte(40)
    expect(source).toBe('pays')
    expect(propositions.map((p) => p.heures)).toEqual([40, 44, 48])
  })

  it('un pays à 35 h reçoit 35 / 39 / 43 — pas les 40 du produit', () => {
    //  ⚠️ Le cas qui prouve que les propositions SUIVENT le pays au lieu
    //     d'être recopiées : c'est le défaut d'origine, en plus discret.
    const { propositions } = propositionsAlerte(35)
    expect(propositions[0].heures).toBe(35)
    expect(propositions.map((p) => p.heures)).toEqual([35, 39, 43])
  })

  it('un pays muet garde les propositions du produit, et le dit', () => {
    const { source, propositions } = propositionsAlerte(null)
    expect(source).toBe('produit')
    expect(propositions[0].heures).toBe(40)
  })

  it('aucun pays n’est rattaché de force à un modèle', () => {
    //  ⚠️ La table reste VIDE : le rattachement se fait par la durée légale
    //     lue dans la fiche, pas par une correspondance écrite à la main.
    expect(Object.keys(MODELES_PAR_PAYS)).toHaveLength(0)
  })

  it('sans règle, le statut est « proposé » — jamais « appliqué »', () => {
    const etat = statutModele({ valeurRegle: null })
    expect(etat.statut_source).toBe('propose')
    expect(libelleStatutModele(etat.statut_source)).toContain('non appliquée')
  })

  it('une règle égale au modèle est dite appliquée', () => {
    expect(statutModele({ valeurRegle: 40 }).statut_source).toBe('applique')
  })

  it('une valeur choisie par l’entreprise n’est pas écrasée : elle est signalée', () => {
    //  ⚠️ 60 h est justement ce qu'En-Nous a enregistré. L'écran ne doit pas
    //     le remplacer par 40 : il dit que l'entreprise a choisi autre chose.
    const etat = statutModele({ valeurRegle: 60 })
    expect(etat.statut_source).toBe('confirme_autre')
    expect(etat.valeur).toBe(60)
    expect(etat.ecart).toBe(20)
    expect(libelleStatutModele(etat.statut_source)).toContain('autre valeur')
  })
})

describe('Les mots', () => {
  it('aucun statut ni modèle ne dit « légal »', () => {
    const textes = [
      ...MODELES_HEBDO.map((m) => m.libelle),
      ...['propose', 'applique', 'confirme_autre'].map(libelleStatutModele),
      ...REGLES_AFFICHEES.flatMap((r) => [r.libelle, r.aide]),
    ]
    for (const texte of textes) {
      expect(texte.toLowerCase()).not.toContain('légal')
    }
  })

  it('une valeur absente est dite « non configuré », pas 0 h', () => {
    expect(formaterHeures(null)).toBe('non configuré')
    expect(formaterHeures(undefined)).toBe('non configuré')
    expect(formaterHeures(0)).toBe('0 h')
    expect(formaterHeures('45')).toBe('45 h')
  })
})

describe('Le retour ne dépose personne hors de l’application', () => {
  it('avec un « d’où », il revient en arrière', () => {
    expect(cibleRetour(3)).toBe('precedent')
    expect(cibleRetour(1)).toBe('precedent')
  })

  it('sans « d’où » — page ouverte directement, ou index inconnu — il va au tableau de bord', () => {
    expect(cibleRetour(0)).toBe(ACCUEIL_ADMIN)
    expect(cibleRetour(undefined)).toBe(ACCUEIL_ADMIN)
    expect(cibleRetour(null)).toBe(ACCUEIL_ADMIN)
    expect(cibleRetour('abc')).toBe(ACCUEIL_ADMIN)
  })

  it('le repli est le tableau de bord, pas le menu ni une page vide', () => {
    expect(ACCUEIL_ADMIN).toBe('/dashboard')
  })
})
