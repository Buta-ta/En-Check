import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '../../..')
const lire = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

const absencesSrc = lire('src/pages/Absences.jsx')
const charteCss = lire('src/pages/AbsencesAfroTech.css')
const calendrierSrc = lire('src/components/AbsencesCalendrier.jsx')

describe('Charte En-Check de la page Absences', () => {
  it('1. plus aucune couleur de l’ancienne charte bleu-gris', () => {
    expect(absencesSrc).not.toContain('#0A0A0F') // fond bleu-nuit
    expect(absencesSrc).not.toContain('#141423') // panneaux bleutés
    expect(absencesSrc).not.toContain('#E5E5E5') // texte gris
    expect(absencesSrc).not.toMatch(/rgba\(20,20,35/) // panneaux translucides
    expect(absencesSrc).not.toContain("'#888'") // texte secondaire gris
    expect(absencesSrc).not.toContain('rgba(15,15,25') // en-tête bleuté
  })

  it('2. la feuille de charte définit les teintes En-Check', () => {
    expect(charteCss).toContain('--abs-bg: #15110E') // obsidienne
    expect(charteCss).toContain('--abs-bg-elevated: #1D1713') // espresso
    expect(charteCss).toContain('--abs-text: #F5F2EB') // ivoire
    expect(charteCss).toContain('--abs-copper: #C25E28')
    expect(charteCss).toContain('--abs-amber: #F59E0B')
    expect(charteCss).toContain('--abs-emerald: #10B981')
    expect(charteCss).toContain('--abs-coral: #EF4444')
    // et aucune de ces teintes n'est bleue ou violette
    expect(charteCss).not.toMatch(/--abs-[a-z-]+:\s*#[0-9A-Fa-f]*(3B82F6|8B5CF6)/i)
  })

  it('3. la page applique la charte et porte sa propre barre supérieure', () => {
    expect(absencesSrc).toContain("className=\"abs-page\"")
    expect(absencesSrc).toContain("import './AbsencesAfroTech.css'")
    // l'ancien en-tête générique (partagé par 12 pages) n'est plus utilisé ici
    expect(absencesSrc).not.toContain('PageHeader')
    // 28/11/2026, maquette `absences-titre-C-chemise.png` : la bande du titre et la
    // rangée d'onglets ne sont plus deux objets. La page ne monte plus qu'une chemise,
    // et c'est elle qui porte le retour, l'empreinte, le titre et les commandes.
    expect(absencesSrc).toContain('<AbsencesChemise')
    expect(absencesSrc).toContain("import AbsencesChemise from '../components/AbsencesChemise'")
    expect(absencesSrc).not.toContain('className="abs-topbar"')
    expect(absencesSrc).not.toContain('className="abs-back-btn"')
    expect(absencesSrc).not.toContain('className="abs-section-tabs"')
    const chimise = lire('src/components/AbsencesChemise.jsx')
    expect(chimise).toContain('className={`abs-chemise-feuille ${classesVoyant(voyant)}`}')
    expect(chimise).toContain('aria-label="Retour à la page précédente"')
    // le titre est une seule chaîne, en toutes lettres — pas d'entité HTML à décoder
    expect(absencesSrc).toContain('titre="En-Check · ABSENCES & CONGÉS"')
  })

  it('4. une variante claire existe, même charpente — et reste lisible', () => {
    expect(charteCss).toContain('.abs-page[data-theme=\'light\']')
    expect(charteCss).toContain('--abs-bg: #FAF6F0') // pt-canvas
    const clair = charteCss.slice(charteCss.indexOf(".abs-page[data-theme='light']"))
    // les accents foncent : un ambre clair devient illisible sur ivoire (1,9:1)
    expect(clair).toContain('--abs-amber: #9C5321') // pt-copper-strong
    expect(clair).toContain('--abs-text: #231911') // pt-ink
    expect(clair).toContain('--abs-text-soft: #4E3D2E') // pt-ink-soft
    // les aplats deviennent solides : un rgba à 3 % ne se voit pas sur crème
    expect(clair).toContain('--abs-bg-soft: #F4EDE2')
    expect(clair).not.toMatch(/--abs-bg-soft:\s*rgba/)
  })
})

describe('Les pinces de la tringle portent le glisser-déposer du dock', () => {
  // Le dock « Motifs à glisser-déposer » est enlevé de la page (9/12, le
  // fondateur : « enlève cette section, les étiquettes sur étagères peuvent
  // jouer aussi cette fonction »). Ce que verrouillent les deux tests suivants
  // n'est pas le meuble, c'est le service : la page doit continuer à pouvoir
  // déclarer une absence en portant un motif sur un jour. Les verrous ont suivi
  // le geste, ils n'ont pas été jetés avec le panneau.
  it('5. chaque motif de la tringle est saisissable à la souris', () => {
    expect(calendrierSrc).toContain('draggable')
    expect(calendrierSrc).toContain('data-motif={m.id}')
    expect(calendrierSrc).toContain('DATA_TRANSFER_MOTIF')
    expect(calendrierSrc).toContain('onDragStart')
    expect(calendrierSrc).toContain('onDragEnd')
    // le motif transite aussi en text/plain : repli pour tous les navigateurs
    expect(calendrierSrc).toContain("setData('text/plain', m.id)")
    // et le panneau retiré ne revient pas par une porte de service
    expect(absencesSrc).not.toContain('<AbsencesDock')
    expect(fs.existsSync(path.join(ROOT, 'src/components/AbsencesDock.jsx'))).toBe(false)
    expect(charteCss).not.toContain('.abs-dock')
  })

  it('6. sans la souris, la porte reste le formulaire — et rien n’écrit en base', () => {
    // une pince se clique (elle éteint le motif) : c'est un <button>, donc
    // focusable et actionné au clavier par l'HTML — plus un <div tabIndex={0}>
    // à entretenir à la main, comme le faisait le dock
    expect(calendrierSrc).toContain('className={`abs-pince')
    expect(calendrierSrc).not.toContain('tabIndex={0}')
    // le préremplissage par motif passe par le sélecteur du formulaire
    expect(lire('src/components/AbsenceFormulaire.jsx')).toContain('motifs.map')
    expect(calendrierSrc).not.toMatch(/supabase/)
    expect(calendrierSrc).not.toMatch(/\.insert\s*\(/)
  })


  it('7. la grille accepte le dépôt et calcule le jour sous le pointeur', () => {
    expect(calendrierSrc).toContain('onDragOver')
    expect(calendrierSrc).toContain('onDrop')
    expect(calendrierSrc).toContain('jourDepuisX(e.clientX, rect, nbJours)')
    expect(calendrierSrc).toContain('data-drop-lane={ligne.employe.id}')
    // la cellule visée est matérialisée
    expect(calendrierSrc).toContain('className="abs-drop-cell"')
    expect(charteCss).toContain('.abs-drop-cell')
  })

  it('8. le dépôt ne crée jamais l’absence en douce : il ouvre le formulaire', () => {
    expect(calendrierSrc).toContain('onDeposerMotif({ employeeId: ligne.employe.id, dateIso: jours[index].iso, motifId })')
    expect(calendrierSrc).not.toMatch(/supabase/)
    expect(absencesSrc).toContain('onDeposerMotif={')
    expect(absencesSrc).toContain('const handleAdd = (prefill = null) => {')
    expect(absencesSrc).toContain('prefill?.employee_id')
    expect(absencesSrc).toContain('prefill?.reason')
  })
})
