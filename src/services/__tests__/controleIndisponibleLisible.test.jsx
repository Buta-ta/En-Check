// src/services/__tests__/controleIndisponibleLisible.test.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 🗣️ « LE TITRE NE ME PARLE PAS » — le retour du 13/12/2026, mis en test
//
//   Reproche exact du responsable, devant la fiche :
//     « Déjà “contrôle indisponible”, je ne comprends même pas de quoi il
//       s’agit, le titre ne me parle pas. »
//   Et la consigne qui en découle :
//     « Il faut qu’on apprenne à mettre des détails dans “en savoir plus”. »
//
//   Ces tests ne vérifient pas des goûts : ils vérifient trois propriétés
//   mesurables, chacune liée à un défaut constaté.
//
//     1. le titre NOMME L'OBJET (un dépassement d'heures), pas l'outil ;
//     2. la phrase visible RÉPOND en une ligne à « ai-je quelque chose à
//        faire ? » — et ne déroule pas les quatre semaines ;
//     3. tout le détail est DERRIÈRE un `<details>`, replié par défaut.
//
//   ⚠️ Le troisième point est celui qui casse le plus facilement : il suffit
//      qu'un futur correctif remette le paragraphe dans la phrase visible
//      pour que le défaut revienne sans qu'aucun autre test ne rougisse.
// ═══════════════════════════════════════════════════════════════════════════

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

describe('🗣️ Le titre parle de quelque chose', () => {
  it('nomme le dépassement, pas le « contrôle »', () => {
    const html = rendu(casDeLaCapture)
    expect(html).toContain('Dépassement pas encore vérifié')
    //  Le mot d'hier, celui qui ne parlait pas, ne doit plus être le titre.
    expect(html).not.toMatch(/<span class="e360-controle-indisponible-mot">Contrôle indisponible</)
  })

  it('ne promet pas une vérification faite', () => {
    //  « Pas encore » est le cœur du titre : sans lui, on annonce un contrôle
    //  qui n'a pas eu lieu comme s'il avait eu lieu.
    const html = rendu(casDeLaCapture)
    expect(html).toContain('pas encore vérifié')
    expect(html.toLowerCase()).not.toContain('conforme')
  })
})

describe('📏 La phrase visible tient en une ligne', () => {
  it('répond par l’action, avec des nombres', () => {
    const texte = texteVisible(rendu(casDeLaCapture))
    expect(texte).toMatch(/3 semaines pas encore commencées/)
    expect(texte).toMatch(/1 semaine en cours/)
    expect(texte).toMatch(/vérification en fin de semaine/)
  })

  it('ne déroule AUCUNE date dans la partie visible', () => {
    //  C'est le défaut d'origine : quatre dates dans un paragraphe qu'on ne
    //  lit pas. Les dates existent, mais dans le repli (test suivant).
    const html = rendu(casDeLaCapture)
    const avantLeRepli = html.split('<details')[0]
    expect(avantLeRepli).not.toMatch(/\d+ (déc|janv)\./)
  })

  it('reste court — moins de 120 caractères lisibles', () => {
    //  Une limite chiffrée plutôt qu'un « ça me paraît court » : c'est ce qui
    //  empêche le retour progressif du paragraphe, un mot à la fois.
    const avantLeRepli = texteVisible(rendu(casDeLaCapture).split('<details')[0])
    expect(avantLeRepli.length).toBeLessThan(120)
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
