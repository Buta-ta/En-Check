// Régression du retour responsable : objet nommé, règle rappelée,
// semaine en cours seule au premier plan et détails repliés par défaut.

import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import ControleIndisponible from '../../components/ControleIndisponible'

//  Le cas exact de la capture : 10 décembre 2026, quatre semaines affichées
//  dans la fiche, dont une commencée et trois à venir.
const casDeLaCapture = {
  disponible: true,
  seuil: 60,
  source: 'employe',
  aujourd_hui: '2026-12-10',
  semaines: [
    { debut: '2026-12-07', fin: '2026-12-13', heures: 12, depasse: false, partielle: true, joursEchues: 3, a_venir: false, regle_resolue: true },
    { debut: '2026-12-14', fin: '2026-12-20', heures: 0, depasse: false, partielle: true, joursEchues: 0, a_venir: true, regle_resolue: true },
    { debut: '2026-12-21', fin: '2026-12-27', heures: 0, depasse: false, partielle: true, joursEchues: 0, a_venir: true, regle_resolue: true },
    { debut: '2026-12-28', fin: '2027-01-03', heures: 0, depasse: false, partielle: true, joursEchues: 0, a_venir: true, regle_resolue: true },
  ],
}

const rendu = (plafond) => renderToStaticMarkup(<ControleIndisponible plafond={plafond} />)

//  Le texte hors balises, pour mesurer ce qu'un humain lit vraiment en
//  survolant le bloc sans l'ouvrir.
const texteVisible = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

// Deuxième retour : nommer les heures ET rappeler le seuil ; ne montrer
// que la semaine en cours avant le repli. La carte partage le cadre des autres.
describe('Un objet et une règle immédiatement identifiables', () => {
  it('nomme les heures supplémentaires dans son titre', () => {
    const html = rendu(casDeLaCapture)
    expect(html).toMatch(/<h3[^>]*>.*Heures supplémentaires/)
    expect(html).toContain('Seuil d’alerte : <strong>60 h / semaine</strong>')
  })

  it('ne promet pas une vérification faite', () => {
    const html = rendu(casDeLaCapture)
    expect(html).toContain('Non vérifié')
    expect(html.toLowerCase()).not.toContain('conforme')
  })

  it('reprend le cadre post-it et le titre des cartes voisines', () => {
    const html = rendu(casDeLaCapture)
    expect(html).toContain('class="e360-carte e360-controle-indisponible"')
    expect(html).toContain('<h3 class="e360-carte-titre">')
    expect(html).toContain('class="e360-controle-badge"')
  })
})

describe('La semaine en cours seule avant le repli', () => {
  it('nomme cette semaine et annonce la vérification', () => {
    const texte = texteVisible(rendu(casDeLaCapture).split('<details')[0])
    expect(texte).toContain('Cette semaine — du 7 déc. au 13 déc.')
    expect(texte).toContain('Vérification en fin de semaine.')
  })

  it('ne montre ni les semaines futures ni leur décompte', () => {
    const avantLeRepli = rendu(casDeLaCapture).split('<details')[0]
    expect(avantLeRepli).not.toMatch(/3 semaines|pas encore commencées|14 déc|21 déc|28 déc|janv/)
  })

  it('reste court, même avec le seuil et les dates — moins de 160 caractères', () => {
    const avantLeRepli = texteVisible(rendu(casDeLaCapture).split('<details')[0])
    expect(avantLeRepli.length).toBeLessThan(160)
  })

  it('rappelle le seuil de cette semaine, pas celui des semaines suivantes', () => {
    const plafond = {
      ...casDeLaCapture,
      semaines: casDeLaCapture.semaines.map((s, i) => ({ ...s, seuil_applique: i === 0 ? 45 : 70 })),
    }
    const avantLeRepli = rendu(plafond).split('<details')[0]
    expect(avantLeRepli).toContain('45 h / semaine')
    expect(avantLeRepli).not.toMatch(/60 h|70 h/)
  })

  it('ne prétend pas à une semaine en cours dans une période future', () => {
    const html = rendu({ ...casDeLaCapture, semaines: casDeLaCapture.semaines.slice(1) })
    expect(html).toContain('Aucune semaine en cours sur cette période')
    expect(html).not.toContain('Cette semaine —')
  })
})

describe('🔎 Le détail est derrière « En savoir plus »', () => {
  it('le repli existe et s’annonce comme tel', () => {
    const html = rendu(casDeLaCapture)
    expect(html).toContain('<details')
    expect(html).toContain('En savoir plus')
    expect(html).toContain('<summary')
  })

  it('il est REPLIÉ par défaut', () => {
    //  `open` absent : le texte n'est pas déroulé à l'ouverture de la fiche.
    const html = rendu(casDeLaCapture)
    const balise = html.match(/<details[^>]*>/)[0]
    expect(balise).not.toContain('open')
  })

  it('il contient les dates, semaine par semaine', () => {
    const html = rendu(casDeLaCapture)
    expect(html).toContain('du 14 déc. au 20 déc.')
    expect(html).toContain('du 7 déc. au 13 déc.')
  })

  it('il dit QUAND le verdict tombera', () => {
    //  Sans échéance, « rien à vérifier » oblige à revenir voir tous les jours.
    //  La première semaine à clôturer finit le 13 : verdict le 14.
    const html = rendu(casDeLaCapture)
    expect(html).toMatch(/Prochain verdict : le 14 déc\./)
  })

  it('il n’annonce jamais une échéance déjà passée', () => {
    //  Une semaine PASSÉE mal couverte n'a pas de verdict à venir : annoncer
    //  son lendemain donnerait une date dans le passé.
    const passeMalCouverte = {
      disponible: true,
      seuil: 60,
      source: 'employe',
      aujourd_hui: '2026-12-10',
      semaines: [
        { debut: '2026-10-05', fin: '2026-10-11', heures: 20, depasse: false, partielle: true, joursEchues: 4, a_venir: false, regle_resolue: true },
      ],
    }
    const html = rendu(passeMalCouverte)
    expect(html).toContain('incomplète')
    expect(html).not.toContain('Prochain verdict')
  })
})

describe('🧾 Ce qui n’a pas changé', () => {
  it('reste un état, pas une alerte', () => {
    const html = rendu(casDeLaCapture)
    expect(html).toContain('role="status"')
    expect(html).not.toContain('role="alert"')
  })

  it('se tait quand le contrôle a été fait', () => {
    const fait = {
      disponible: true,
      seuil: 60,
      source: 'employe',
      aujourd_hui: '2026-12-10',
      semaines: [
        { debut: '2026-11-30', fin: '2026-12-06', heures: 70, depasse: true, depassement_heures: 10, regle_resolue: true, seuil_applique: 60, seuil_source: 'employe', partielle: false, a_venir: false },
      ],
    }
    expect(rendu(fait)).toBe('')
  })

  it('n’affiche pas de repli quand le résumé suffit', () => {
    //  « Aucun seuil choisi » tient en une phrase : un repli qui la répète
    //  serait un clic pour rien.
    const sansSeuil = { disponible: false, motif_silence: 'aucun seuil hebdomadaire valide enregistré', semaines: [] }
    const html = rendu(sansSeuil)
    expect(html).toContain('Aucun seuil hebdomadaire choisi')
    expect(html).not.toContain('<details')
  })
})
