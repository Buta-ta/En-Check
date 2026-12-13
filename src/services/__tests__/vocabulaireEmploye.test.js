// src/services/__tests__/vocabulaireEmploye.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🗣️ LE MOT « EMPLOYÉ » SUIT LE RENOMMAGE DE L'ONGLET
//
// Demande du 15/12 : renommer l'onglet « Employés » en « Collaborateurs »
// doit aussi changer le mot DANS la page Employés.
//
// Ce que ces tests figent :
//   · un renommage est reconnu SANS ACCENT NI CASSE (le client tape ce qu'il
//     veut : « Collaborateurs », « collaborateurs », « EMPLOYES »…) ;
//   · un renommage qui vaudrait encore « employé » n'est PAS un renommage ;
//   · renommer un AUTRE onglet ne touche pas le mot de cette page ;
//   · les phrases ne dépendent jamais du genre du mot choisi — c'est ce qui
//     permet à « Équipe » (féminin) de ne pas produire « Nouvel équipe ».
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it, vi } from 'vitest'

// Le vocabulaire est testé hors session et ne doit pas initialiser Supabase.
vi.mock('../libellesNavigation', () => ({ chargerLibellesNavigation: vi.fn().mockResolvedValue({}) }))
import {
  accords,
  titreFicheEmploye,
  libellesEmploye,
  motAuPluriel,
} from '../vocabulaireEmploye'
import {
  CLE_ONGLET_EMPLOYES,
  estMotEmploye,
  normaliserMot,
  vocabulaireDepuisLibelles,
} from '../../hooks/useVocabulaireEmploye'

describe('normaliserMot — la forme comparable', () => {
  it('ignore la casse', () => {
    expect(normaliserMot('Collaborateurs')).toBe(normaliserMot('COLLABORATEURS'))
  })

  it('ignore les accents', () => {
    expect(normaliserMot('Employés')).toBe(normaliserMot('employes'))
    expect(normaliserMot('Équipe')).toBe(normaliserMot('equipe'))
  })

  it('ignore les espaces superflus et la ponctuation', () => {
    expect(normaliserMot('  Collaborateurs  ')).toBe('collaborateurs')
    expect(normaliserMot('Équipe !')).toBe('equipe')
  })

  it('rend une chaîne vide pour tout ce qui n’est pas exploitable', () => {
    expect(normaliserMot(null)).toBe('')
    expect(normaliserMot(undefined)).toBe('')
    expect(normaliserMot(42)).toBe('42')
  })
})

describe('estMotEmploye — « rien n’a été renommé »', () => {
  it('reconnaît le mot du produit, avec ou sans accent ni casse', () => {
    expect(estMotEmploye('employé')).toBe(true)
    expect(estMotEmploye('Employés')).toBe(true)
    expect(estMotEmploye('EMPLOYES')).toBe(true)
    expect(estMotEmploye(' employés ')).toBe(true)
  })

  it('un mot vide vaut « non renommé »', () => {
    expect(estMotEmploye('')).toBe(true)
    expect(estMotEmploye(null)).toBe(true)
  })

  it('tout autre mot EST un renommage', () => {
    expect(estMotEmploye('Collaborateurs')).toBe(false)
    expect(estMotEmploye('Équipe')).toBe(false)
    expect(estMotEmploye('Personnel')).toBe(false)
  })
})

describe('vocabulaireDepuisLibelles — ce que la page doit employer', () => {
  it('rend null quand rien n’a été renommé', () => {
    expect(vocabulaireDepuisLibelles({})).toBeNull()
    expect(vocabulaireDepuisLibelles(null)).toBeNull()
    expect(vocabulaireDepuisLibelles(undefined)).toBeNull()
    expect(vocabulaireDepuisLibelles([])).toBeNull()
  })

  it('rend le mot renommé de l’onglet Employés', () => {
    expect(vocabulaireDepuisLibelles({ [CLE_ONGLET_EMPLOYES]: 'Collaborateurs' }))
      .toEqual({ mot: 'Collaborateurs' })
  })

  it('un renommage retapé « employé » ne change rien', () => {
    expect(vocabulaireDepuisLibelles({ [CLE_ONGLET_EMPLOYES]: 'Employés' })).toBeNull()
    expect(vocabulaireDepuisLibelles({ [CLE_ONGLET_EMPLOYES]: 'employes' })).toBeNull()
  })

  it('renommer un AUTRE onglet ne touche pas cette page', () => {
    //  « Planning » renommé en « Horaires » : la page Employés ne doit pas
    //  se mettre à parler d'horaires.
    expect(vocabulaireDepuisLibelles({ '/planning': 'Horaires' })).toBeNull()
  })

  it('la clé est le CHEMIN, pas le libellé', () => {
    //  Un renommage écrit sous l'ancien libellé ne compte pas : la clé de la
    //  barre est `/employes`, et c'est la seule qui fasse foi.
    expect(vocabulaireDepuisLibelles({ Employés: 'Collaborateurs' })).toBeNull()
  })
})

describe('accords et motAuPluriel', () => {
  it('sans mot choisi, les accords sont ceux du produit', () => {
    expect(accords(null)).toEqual({ singulier: 'employé', pluriel: 'employés' })
  })

  it('un mot invariable ne fabrique pas de faux pluriel', () => {
    //  « Équipe » renommée « Équipe » : le client tape un singulier, on ne
    //  doit pas afficher « Équipes » dans son dos.
    expect(motAuPluriel('Équipe', 3)).toBe('Équipe')
  })

  it('sans nombre connu, on prend le pluriel (titres de liste)', () => {
    expect(motAuPluriel('Collaborateurs')).toBe('Collaborateurs')
  })
})

describe('libellesEmploye — les phrases ne dépendent pas du genre', () => {
  const mots = ['Collaborateurs', 'Équipe', 'Personnel', 'Talents']

  it('le titre est le mot du client, à la lettre', () => {
    for (const mot of mots) {
      expect(libellesEmploye(mot, 5).titre).toBe(mot)
    }
  })

  it('le compte est en « personnes » : aucun accord possible à casser', () => {
    for (const mot of mots) {
      expect(libellesEmploye(mot, 1).compte).toBe('1 personne')
      expect(libellesEmploye(mot, 12).compte).toBe('12 personnes')
      expect(libellesEmploye(mot, 0).compte).toBe('0 personne')
    }
  })

  it('aucune phrase ne contient de déterminant genré devant le mot', () => {
    //  La faute à éviter : « Nouvel équipe », « un collaborateur »,
    //  « une employé ». On vérifie qu'aucun libellé ne colle un article
    //  directement devant le mot choisi.
    for (const mot of mots) {
      const l = libellesEmploye(mot, 3)
      for (const [cle, phrase] of Object.entries(l)) {
        if (cle === 'singulier' || cle === 'pluriel' || cle === 'titre') continue
        expect(phrase, `${cle} ne doit pas commencer par un article genré`)
          .not.toMatch(/^(un|une|le|la|les|nouvel|nouvelle|ce|cette)\s/i)
      }
    }
  })
})


describe('titre commun de la fiche et du modal', () => {
  it.each([
    [undefined, 'Fiche employé'],
    [null, 'Fiche employé'],
    ['', 'Fiche employé'],
    ['Collaborateurs', 'Fiche Collaborateurs'],
    ['Équipe', 'Fiche Équipe'],
    ['  Techniciens  ', 'Fiche Techniciens'],
  ])('suit le nom configuré %s sans inventer un accord', (mot, titre) => {
    expect(titreFicheEmploye(mot)).toBe(titre)
  })
})
