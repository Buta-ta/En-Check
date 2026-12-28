// ═══════════════════════════════════════════════════════════
// 🗓️ LA SEMAINE DE L'ÉQUIPE — ce que la grille a le droit d'affirmer
//
// Sa phrase du 7/12 : « Examine le kpi planning de la semaine et
// cout personnel ». L'examen a trouvé deux fautes dans la grille :
// un jour de repos écrit « Non pointé » comme une absence, et une
// semaine calculée à l'heure du navigateur.
//
// Ces tests prennent les VRAIES données d'EN-NOUS — Hippo travaille
// lundi, mardi, mercredi ; Emma, le lundi seulement ; les quatre
// autres, lundi→vendredi — et vérifient ce que la grille affirme.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import {
  ajouterJours,
  dureeCourte,
  etatDUnJour,
  joursDeLaSemaine,
  numeroJourSemaine,
  semaineDUnePersonne,
} from '../semaineEmployes'

describe('les sept jours de la semaine', () => {
  it('part du lundi et va jusqu’au dimanche, nommés en français', () => {
    // Le 7 décembre 2026 est un lundi.
    const jours = joursDeLaSemaine('2026-12-07')
    expect(jours.map((j) => j.iso)).toEqual([
      '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10',
      '2026-12-11', '2026-12-12', '2026-12-13',
    ])
    expect(jours.map((j) => j.nom)).toEqual(
      ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'],
    )
    expect(jours.map((j) => j.num)).toEqual([7, 8, 9, 10, 11, 12, 13])
  })

  it('trouve le lundi quel que soit le jour de départ', () => {
    // 13/12/2026 est un dimanche : la semaine doit commencer le 7, pas le 14.
    const jours = joursDeLaSemaine('2026-12-13')
    expect(jours[0].iso).toBe('2026-12-07')
    expect(jours[6].iso).toBe('2026-12-13')
    // et un mercredi
    expect(joursDeLaSemaine('2026-12-09')[0].iso).toBe('2026-12-07')
  })

  it('marque aujourd’hui et le futur, jamais l’inverse', () => {
    const jours = joursDeLaSemaine('2026-12-09')
    expect(jours.map((j) => j.aujourdhui)).toEqual(
      [false, false, true, false, false, false, false],
    )
    expect(jours.map((j) => j.futur)).toEqual(
      [false, false, false, true, true, true, true],
    )
  })

  it('recule et avance d’une semaine entière', () => {
    const precedente = joursDeLaSemaine('2026-12-09', -1)
    expect(precedente[0].iso).toBe('2026-11-30')
    expect(precedente[6].iso).toBe('2026-12-06')
    const suivante = joursDeLaSemaine('2026-12-09', 1)
    expect(suivante[0].iso).toBe('2026-12-14')
  })

  it('franchit correctement un changement d’année et un mois de 31 jours', () => {
    // 1er janvier 2027 est un vendredi : sa semaine commence le 28/12/2026.
    expect(joursDeLaSemaine('2027-01-01')[0].iso).toBe('2026-12-28')
    // 31 décembre 2026 est un jeudi : sa semaine commence le 28/12.
    expect(joursDeLaSemaine('2026-12-31')[0].iso).toBe('2026-12-28')
  })

  it('ne devine pas un jour illisible', () => {
    expect(joursDeLaSemaine('')).toEqual([])
    expect(joursDeLaSemaine(null)).toEqual([])
    expect(joursDeLaSemaine('2026-02-31')).toEqual([]) // n'existe pas
    expect(joursDeLaSemaine('n’importe quoi')).toEqual([])
  })

  it('numérote lundi 1 et dimanche 7', () => {
    expect(numeroJourSemaine('2026-12-07')).toBe(1)
    expect(numeroJourSemaine('2026-12-13')).toBe(7)
    expect(numeroJourSemaine('2026-13-01')).toBeNull()
  })

  it('ajoute des jours sans passer par le fuseau du poste', () => {
    // Le piège : `new Date('2026-03-28')` puis `setDate` saute une heure en
    // Europe, et certaines dates reculent d'un jour. Ici, jamais.
    expect(ajouterJours('2026-03-28', 1)).toBe('2026-03-29')
    expect(ajouterJours('2026-10-24', 1)).toBe('2026-10-25')
    expect(ajouterJours('2026-12-31', 1)).toBe('2027-01-01')
    expect(ajouterJours('2026-12-01', -1)).toBe('2026-11-30')
    expect(ajouterJours('illisible', 1)).toBeNull()
  })

  it('donne la même semaine dans TOUS les fuseaux du poste', () => {
    /*  ⚠️ C'est ici que la faute d'origine se rejoue.
        Avant, la semaine se calculait avec `setHours(0,0,0,0)` et
        `getDay()` : à l'heure du NAVIGATEUR. Un patron à Paris qui ouvrait
        la page le lundi à 00 h 30 voyait la semaine précédente.
        On fait tourner le calcul sous plusieurs fuseaux et on exige le même
        résultat. Le test échouera si quelqu'un réintroduit une date locale. */
    const fuseaux = ['UTC', 'Europe/Paris', 'America/Sao_Paulo', 'Pacific/Kiritimati']
    const references = []
    for (const fuseau of fuseaux) {
      process.env.TZ = fuseau
      //  `ajouterJours` et `joursDeLaSemaine` ne doivent pas bouger d'un iota.
      references.push({
        fuseau,
        semaine: joursDeLaSemaine('2026-12-09').map((j) => j.iso).join(','),
        suivant: ajouterJours('2026-12-06', 1),
      })
    }
    process.env.TZ = 'UTC'
    expect(new Set(references.map((r) => r.semaine)).size).toBe(1)
    expect(new Set(references.map((r) => r.suivant)).size).toBe(1)
    expect(references[0].semaine).toBe(
      '2026-12-07,2026-12-08,2026-12-09,2026-12-10,2026-12-11,2026-12-12,2026-12-13',
    )
  })
})

describe('un jour de repos n’est pas une absence', () => {
  const SEMAINE_ENNOUS = [1, 2, 3, 4, 5]

  it('un samedi sans horaire prévu n’est pas « Non pointé »', () => {
    const etat = etatDUnJour({
      iso: '2026-12-05', // samedi
      joursTravailles: SEMAINE_ENNOUS,
      aPointe: false,
    })
    expect(etat.etat).toBe('repos')
    expect(etat.mot).toBe('Jour non travaillé')
  })

  it('un vendredi travaillé sans pointage EST un oubli', () => {
    const etat = etatDUnJour({
      iso: '2026-12-04', // vendredi
      joursTravailles: SEMAINE_ENNOUS,
      aPointe: false,
    })
    expect(etat.etat).toBe('non_pointe')
    expect(etat.mot).toBe('Non pointé')
  })

  it('l’horaire d’Hippo (lundi→mercredi) protège jeudi et vendredi', () => {
    // Données réelles : `custom_work_days = [1,2,3]`
    const hippo = [1, 2, 3]
    expect(etatDUnJour({ iso: '2026-12-09', joursTravailles: hippo }).etat).toBe('non_pointe') // mercredi
    expect(etatDUnJour({ iso: '2026-12-10', joursTravailles: hippo }).etat).toBe('repos') // jeudi
    expect(etatDUnJour({ iso: '2026-12-11', joursTravailles: hippo }).etat).toBe('repos') // vendredi
  })

  it('un horaire inconnu n’est ni un repos ni une absence', () => {
    const etat = etatDUnJour({ iso: '2026-12-09', joursTravailles: null })
    expect(etat.etat).toBe('sans_horaire')
    expect(etat.mot).toMatch(/Horaire non renseigné/)
  })

  it('quelqu’un qui vient un jour de repos a travaillé — on ne l’efface pas', () => {
    const etat = etatDUnJour({
      iso: '2026-12-05', // samedi, hors horaire
      joursTravailles: SEMAINE_ENNOUS,
      aPointe: true,
    })
    expect(etat.etat).toBe('pointe')
    expect(etat.mot).toMatch(/hors des jours prévus/)
  })

  it('un jour à venir ne reproche rien, même sans pointage', () => {
    const etat = etatDUnJour({
      iso: '2026-12-11',
      futur: true,
      joursTravailles: SEMAINE_ENNOUS,
    })
    expect(etat.etat).toBe('avenir')
    expect(etat.mot).toBe('À venir')
  })

  it('une absence déclarée passe avant tout le reste', () => {
    // Même avec un pointage et un horaire : le congé est un fait déclaré.
    const etat = etatDUnJour({
      iso: '2026-12-09',
      absence: { reason: 'Maladie' },
      aPointe: true,
      joursTravailles: SEMAINE_ENNOUS,
    })
    expect(etat.etat).toBe('conge')
    expect(etat.mot).toBe('Maladie')
    // sans motif, on écrit « Congé » plutôt que rien
    expect(etatDUnJour({ iso: '2026-12-09', absence: {} }).mot).toBe('Congé')
  })

  it('un retard se dit en heures et minutes, jamais en minutes seules', () => {
    const etat = etatDUnJour({
      iso: '2026-12-09',
      aPointe: true,
      retardMinutes: 523,
      joursTravailles: SEMAINE_ENNOUS,
    })
    expect(etat.etat).toBe('retard')
    expect(etat.mot).toBe('Retard de 8 h 43')
    expect(etat.court).toBe('8 h 43')
  })

  it('un retard de zéro minute n’est pas un retard', () => {
    const etat = etatDUnJour({ iso: '2026-12-09', aPointe: true, retardMinutes: 0 })
    expect(etat.etat).toBe('pointe')
  })
})

describe('la semaine d’une personne, sur les vraies données d’EN-NOUS', () => {
  // Semaine du 7 au 13 décembre 2026. Hippo a pointé le 7 (lundi) seulement.
  const jours = joursDeLaSemaine('2026-12-09')

  it('Hippo : lundi pointé, mardi et mercredi oubliés, jeudi et vendredi repos', () => {
    //  ⚠️ On regarde à la fin de la semaine (dimanche), sinon jeudi à venir
    //  et vendredi à venir se lisent « À venir » — et c'est correct.
    const finDeSemaine = joursDeLaSemaine('2026-12-13')
    const { jours: etats, aUnHoraireInconnu } = semaineDUnePersonne({
      jours: finDeSemaine,
      pointages: new Set(['2026-12-07']),
      joursTravailles: [1, 2, 3],
    })
    expect(etats.map((j) => j.etat)).toEqual([
      'pointe', 'non_pointe', 'non_pointe',
      'repos', 'repos', 'repos', 'repos',
    ])
    expect(aUnHoraireInconnu).toBe(false)
  })

  it('Emma : un seul jour prévu, et aucun pointage', () => {
    // Données réelles : `custom_work_days = [1]`.
    const finDeSemaine = joursDeLaSemaine('2026-12-13')
    const { jours: etats } = semaineDUnePersonne({
      jours: finDeSemaine,
      pointages: null,
      joursTravailles: [1],
    })
    expect(etats[0].etat).toBe('non_pointe') // lundi, prévu, pas pointé
    expect(etats[1].etat).toBe('repos') // mardi n'est pas prévu
    expect(etats[5].etat).toBe('repos') // samedi non plus
    // et le mercredi 9, jour de notre lecture, elle est en repos — pas en absence
    expect(etats[2].etat).toBe('repos')
  })

  it('une personne sans horaire est signalée, jamais jugée', () => {
    const { jours: etats, aUnHoraireInconnu } = semaineDUnePersonne({
      jours,
      pointages: null,
      joursTravailles: null,
    })
    expect(aUnHoraireInconnu).toBe(true)
    // les jours passés ne disent ni repos ni absence : ils disent l'inconnue
    expect(etats[0].etat).toBe('sans_horaire')
    expect(etats[1].etat).toBe('sans_horaire')
    // le futur reste du futur
    expect(etats[5].etat).toBe('avenir')
  })

  it('une absence de trois jours couvre trois cases, sans toucher au reste', () => {
    const finDeSemaine = joursDeLaSemaine('2026-12-13')
    const { jours: etats } = semaineDUnePersonne({
      jours: finDeSemaine,
      pointages: null,
      joursTravailles: [1, 2, 3, 4, 5],
      absences: [{ start_date: '2026-12-08', end_date: '2026-12-10', reason: 'Maladie' }],
    })
    expect(etats.map((j) => j.etat)).toEqual([
      'non_pointe', 'conge', 'conge', 'conge', 'non_pointe', 'repos', 'repos',
    ])
    expect(etats[1].mot).toBe('Maladie')
  })

  it('un congé posé pour vendredi se voit dès mercredi, mais marqué « déclaré »', () => {
    //  Question tranchée : le congé PASSE AVANT « À venir ». C'est le mardi
    //  qu'un congé de jeudi sert le plus — on organise le remplacement. Mais
    //  il n'est pas encore consommé : `declare` le dit, et l'écran l'écrit en
    //  creux au lieu de le peindre comme un congé pris.
    const jours = joursDeLaSemaine('2026-12-09')
    const { jours: etats } = semaineDUnePersonne({
      jours,
      pointages: null,
      joursTravailles: [1, 2, 3, 4, 5],
      absences: [{ start_date: '2026-12-11', end_date: '2026-12-11', reason: 'Congé' }],
    })
    expect(etats[4].etat).toBe('conge')
    expect(etats[4].declare).toBe(true)
    // un congé déjà passé n'est pas « déclaré » : il est consommé
    expect(etats[0].etat).toBe('non_pointe')
  })

  it('un retard n’est mesuré que sur aujourd’hui', () => {
    // Le statut live ne vaut que pour le jour en cours : l'appliquer à toute
    // la semaine aurait mis un retard de 42 min sur sept jours.
    const { jours: etats } = semaineDUnePersonne({
      jours,
      pointages: new Set(['2026-12-07', '2026-12-09']),
      joursTravailles: [1, 2, 3, 4, 5],
      retardDuJourAujourdhui: { retardMinutes: 42 },
    })
    expect(etats[0].etat).toBe('pointe') // lundi : pointé, pas en retard
    expect(etats[2].etat).toBe('retard') // mercredi = aujourd'hui
    expect(etats[2].court).toBe('42 min')
  })
})

describe('dire une durée', () => {
  it('en minutes sous l’heure, en heures et minutes au-delà', () => {
    expect(dureeCourte(0)).toBe('0 min')
    expect(dureeCourte(1)).toBe('1 min')
    expect(dureeCourte(59)).toBe('59 min')
    expect(dureeCourte(60)).toBe('1 h')
    expect(dureeCourte(61)).toBe('1 h 01')
    expect(dureeCourte(523)).toBe('8 h 43')
  })

  it('ne rend jamais « NaN » pour une valeur illisible', () => {
    // La faute du 6/12 : un calcul raté arrivé à l'écran. Ici, on retombe sur 0.
    expect(dureeCourte(null)).toBe('0 min')
    expect(dureeCourte(undefined)).toBe('0 min')
    expect(dureeCourte('abc')).toBe('0 min')
    expect(dureeCourte(Number.NaN)).toBe('0 min')
  })
})
