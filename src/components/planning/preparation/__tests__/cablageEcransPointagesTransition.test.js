import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const planning = readFileSync('src/pages/Planning.jsx', 'utf8')
const pointages = readFileSync('src/pages/Pointages.jsx', 'utf8')
const app = readFileSync('src/App.jsx', 'utf8')

describe('raccordement des deux écrans à la lecture de recette', () => {
  it('garde les routes existantes sur le mode historique par défaut', () => {
    expect(planning).toContain('function Planning({ semaineVersionneeInterne = false })')
    expect(pointages).toContain('function Pointages({ semaineVersionneeInterne = false })')
    expect(app).toContain('<Planning />')
    expect(app).toContain('<Pointages />')
  })
  it('emploie le même moteur et signale une donnée de recette indisponible', () => {
    expect(planning).toContain('calculerPointagesTransition({ raw, date, periode:')
    expect(pointages).toContain('calculerPointagesTransition({ raw: rawEmpAttendances, date: selectedDate, periode:')
    expect(planning).toContain('realAttendanceMap.transitionIndisponible')
    expect(pointages).toContain("throw new Error('Heures supplémentaires versionnées indisponibles pour cette entreprise')")
    expect(pointages).toContain('horairePointagesTransition({ employee, date: selectedDate, lecture: lectureTransition })')
  })
  it('isole les clés de lecture et bloque les actions non validées en recette', () => {
    expect(planning).toContain('JSON.stringify([admin?.id, admin?.role, admin?.selectedEnterprise?.id, admin?.enterprise_id, selectedEntreprise, fenetreAffichee.cle])')
    expect(planning).toContain("if (semaineVersionneeInterne && admin) loadData(admin)")
    expect(pointages).toContain('state.cleLectureTransition !== cleLectureTransition')
    for (const nom of ['handleDelete', 'handleEditClick', 'resolveConflict', 'exportCSV', 'handleShareDailyReport']) {
      expect(pointages).toMatch(new RegExp(`const ${nom} = (?:async )?\\([^)]*\\) => \\{\\s*if \\(bloquerActionRecette\\(\\)\\) return`))
    }
    expect(pointages).toContain('open={!semaineVersionneeInterne && afficherImport}')
  })
  it('élargit et pagine uniquement la lecture de badges de recette', () => {
    expect(planning).toContain('if (semaineVersionneeInterne) {')
    expect(planning).toContain('await chargerBadgesTransition(supabase')
    expect(pointages).toContain('attendances = await chargerBadgesTransition(supabase')
    expect(pointages).toContain('await chargerLecturesPointagesTransition(supabase')
    expect(pointages).toContain('if (!semaineVersionneeInterne) await createMissingConflicts')
  })
})
