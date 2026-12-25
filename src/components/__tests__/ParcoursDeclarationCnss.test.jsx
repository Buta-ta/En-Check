// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as XLSX from 'xlsx'
vi.mock('../../lib/relectureGenerationCnss', () => ({ relireAvantGenerationCnss: vi.fn().mockResolvedValue(undefined), champsValidationsCnss: 'v', champsRegroupementsCnss: 'r' }))
import ParcoursDeclarationCnss from '../ParcoursDeclarationCnss'

const periode = { annee: 2026, mois: 11, debut: '2026-11-01', fin: '2026-11-30' }
const s = { id: 's', first_name: 'Chacha', last_name: 'TEST', matricule: '001', hire_date: '2020-01-01', cnps_number: '01' }
const autre = { id: 's2', first_name: 'Autre', last_name: 'SALARIE', hire_date: '2020-01-01', cnps_number: '02' }
const original = { id: 'o', slip_number: 'FP-1', enterprise_id: 'e', employee_id: 's', period_start: periode.debut, period_end: periode.fin, is_deleted: false, is_rectification: false, est_vivant: false }
const rect = { ...original, id: 'r', slip_number: 'FP-2', is_rectification: true, original_payslip_id: 'o', version: 2, status: 'sent', sent_at: '2026-12-01T00:00:00Z', gross_salary: 220000, worked_days: 22, worked_hours: 160, details: { profile: { salary_type: 'monthly' }, earnings: [{ amount: 220000, cnss_rubrique: 'brut' }] } }
const validation = { id: 'v', enterprise_id: 'e', employee_id: 's', bulletin_id: 'r', original_id: 'o', periode_debut: periode.debut, periode_fin: periode.fin, nature: 'rectification', numero_ordre: 1, source: 'Registre signé', auteur_id: 'a', bulletin_version: 2, bulletin_brut: 220000, bulletin_jours: 22, bulletin_heures: 160, bulletin_type: 'monthly', bulletin_gains: rect.details.earnings, bulletin_remise: rect.sent_at }
const validations = [validation, { ...validation, id: 'p', nature: 'profil', valeur_texte: 'monthly' }, { ...validation, id: 'j', nature: 'jours', valeur: 22 }]
const donnees = { entrepriseId: 'e', periode, employeur: { cnss_employer_number: '001' }, salaries: [s, autre], bulletins: [original, rect] }
let root, node
const clickTexte = async text => act(async () => [...node.querySelectorAll('button')].find(b => b.textContent.includes(text)).click())
const clickLabel = async text => act(async () => [...node.querySelectorAll('label')].find(l => l.textContent.includes(text)).querySelector('input').click())
afterEach(async () => { if (root) await act(async () => root.unmount()); node?.remove(); vi.restoreAllMocks() })

describe('sélection du périmètre CNSS', () => {
  it('prépare un brouillon partiel pour le salarié choisi sans inclure les autres', async () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    node = document.createElement('div'); document.body.append(node); root = createRoot(node)
    let blob
    URL.createObjectURL = vi.fn(b => { blob = b; return 'blob:test' }); URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { expect(this.download).toBe('BROUILLON-partiel-cnss-2026-11-mois.xlsx') })
    await act(async () => root.render(<ParcoursDeclarationCnss donnees={donnees} validations={validations} regroupements={[]} peutModifier ouvrirValidation={vi.fn()} />))
    await clickLabel('Un seul salarié')
    await clickLabel('Chacha TEST')
    await clickTexte('Continuer')
    await clickTexte('Préparation assistée')
    expect(node.textContent).toContain('FP-2 · Rectification confirmée')
    expect(node.textContent).toContain('Document partiel limité aux salariés sélectionnés')
    expect(node.textContent).toContain('Fichier partiel pour votre contrôle')
    await clickTexte('Télécharger le brouillon mensuel')
    expect(click).toHaveBeenCalledOnce()
    const buffer = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsArrayBuffer(blob) })
    const livre = XLSX.read(buffer, { type: 'array' })
    expect(livre.SheetNames[0]).toBe('Lecture')
    expect(livre.Sheets.Lecture.A1.v).toContain('BROUILLON PARTIEL')
    expect(livre.Sheets.Lecture.B7.v).toBe('Numéro CNSS')
    expect(livre.Sheets.Lecture.D8.v).toBe('Chacha')
    const lignes = XLSX.utils.sheet_to_json(livre.Sheets.Feuil2, { header: 1 })
    expect(lignes).toHaveLength(2)
    expect(lignes[1]).toContain('Chacha')
    expect(JSON.stringify(lignes)).not.toContain('SALARIE')
  })
  it('ne qualifie pas automatiquement de partielle une sélection couvrant les fiches visibles', async () => {
    node = document.createElement('div'); document.body.append(node); root = createRoot(node)
    await act(async () => root.render(<ParcoursDeclarationCnss donnees={{ ...donnees, salaries: [s] }} validations={validations} regroupements={[]} peutModifier ouvrirValidation={vi.fn()} salarieInitial="s" />))
    expect(node.textContent).toContain('Aucun autre salarié potentiellement concerné dans les données visibles')
    await clickTexte('Continuer'); await clickTexte('Préparation assistée')
    expect(node.textContent).not.toContain('Document partiel limité')
    expect(node.textContent).toContain('ne prouvent pas à elles seules l’exhaustivité')
  })
  it('ne propose pas de brouillon individuel lorsque ses validations sont absentes', async () => {
    node = document.createElement('div'); document.body.append(node); root = createRoot(node)
    await act(async () => root.render(<ParcoursDeclarationCnss donnees={donnees} validations={[]} regroupements={[]} peutModifier ouvrirValidation={vi.fn()} />))
    await clickLabel('Un seul salarié'); await clickLabel('Chacha TEST'); await clickTexte('Continuer'); await clickTexte('Préparation assistée')
    expect(node.textContent).toContain('Bulletin rectifié')
    expect(node.querySelector('input[type=checkbox]')).toBeNull()
    expect(node.textContent).toContain('Brouillon indisponible')
  })
  it('guide vers les gains de la rectification si le classement visait l’ancien bulletin', async () => {
    node = document.createElement('div'); document.body.append(node); root = createRoot(node)
    const ouvrirValidation = vi.fn()
    const gainsAnciens = { ...validation, id: 'ancien-classement', nature: 'gains', bulletin_id: 'o', confirmation_employeur: true, valeur_gains: [{ rubrique: 'brut', periodes: [] }] }
    await act(async () => root.render(<ParcoursDeclarationCnss donnees={donnees} validations={[...validations, gainsAnciens]} regroupements={[]} peutModifier ouvrirValidation={ouvrirValidation} salarieInitial="s" />))
    await clickTexte('Continuer'); await clickTexte('Préparation assistée')
    expect(node.textContent).toContain('FP-2 · Rectification confirmée')
    expect(node.textContent).toContain('Classement des gains')
    await clickTexte('Vérifier')
    expect(ouvrirValidation).toHaveBeenCalledWith(s, 'gains', 'assiste')
    expect(node.textContent).toContain('Brouillon indisponible')
  })

})
