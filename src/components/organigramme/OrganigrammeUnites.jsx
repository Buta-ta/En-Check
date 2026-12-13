import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, RefreshCw, Layers, Users, Crown, Network, ChevronUp, ChevronDown, Pencil, Trash2, Check, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../../lib/supabase'

function UnitesArbreNode({ unit, units, levels, assignments, employes, ancestors = [] }) {
  if (ancestors.includes(unit.id)) return null
  const children = units.filter((candidate) => candidate.parent_unit_id === unit.id)
  const level = levels.find((item) => item.id === unit.level_id)
  const members = assignments.filter((assignment) => assignment.unit_id === unit.id)
  const leads = members.filter((assignment) => assignment.assignment_role === 'lead').map((assignment) => {
    const person = employes.find((employee) => employee.id === assignment.employee_id)
    return [person?.first_name, person?.last_name].filter(Boolean).join(' ') || 'Responsable'
  })
  const nextAncestors = [...ancestors, unit.id]

  return (
    <li className="org-unite-arbre-branche">
      <article className="org-unite-arbre-carte">
        <span>{level?.name || 'Niveau'}</span>
        <strong>{unit.name}</strong>
        <small>{members.length} membre{members.length === 1 ? '' : 's'}{leads.length ? ` · Responsable${leads.length > 1 ? 's' : ''} : ${leads.join(', ')}` : ''}</small>
      </article>
      {children.length > 0 && <ul className="org-unite-arbre-enfants">{children.map((child) => (
        <UnitesArbreNode key={child.id} unit={child} units={units} levels={levels} assignments={assignments} employes={employes} ancestors={nextAncestors} />
      ))}</ul>}
    </li>
  )
}

export default function OrganigrammeUnites({ enterpriseId, employes = [] }) {
  const [levels, setLevels] = useState([])
  const [units, setUnits] = useState([])
  const [assignments, setAssignments] = useState([])
  const [levelName, setLevelName] = useState('')
  const [unitName, setUnitName] = useState('')
  const [unitLevel, setUnitLevel] = useState('')
  const [parentUnit, setParentUnit] = useState('')
  const [employeeId, setEmployeeId] = useState('')
  const [assignmentUnit, setAssignmentUnit] = useState('')
  const [assignmentRole, setAssignmentRole] = useState('member')
  const [primary, setPrimary] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editingLevel, setEditingLevel] = useState(null)
  const [editingLevelName, setEditingLevelName] = useState('')
  const [editingUnit, setEditingUnit] = useState(null)
  const [editingUnitName, setEditingUnitName] = useState('')

  const charger = useCallback(async () => {
    if (!enterpriseId) return
    const [levelResult, unitResult, assignmentResult] = await Promise.all([
      supabase.from('enterprise_org_levels').select('*').eq('enterprise_id', enterpriseId).order('sort_order'),
      supabase.from('enterprise_org_units').select('*').eq('enterprise_id', enterpriseId).order('sort_order').order('name'),
      supabase.from('employee_org_unit_assignments').select('*').eq('enterprise_id', enterpriseId),
    ])
    if (levelResult.error || unitResult.error || assignmentResult.error) {
      toast.error('La structure d’organisation est momentanément indisponible.')
      return
    }
    setLevels(levelResult.data || [])
    setUnits(unitResult.data || [])
    setAssignments(assignmentResult.data || [])
    if (!unitLevel && levelResult.data?.[0]) setUnitLevel(levelResult.data[0].id)
    if (!assignmentUnit && unitResult.data?.[0]) setAssignmentUnit(unitResult.data[0].id)
  }, [enterpriseId, unitLevel, assignmentUnit])

  useEffect(() => { void Promise.resolve().then(charger) }, [charger])

  const unitMap = useMemo(() => new Map(units.map((unit) => [unit.id, unit])), [units])
  const levelMap = useMemo(() => new Map(levels.map((level) => [level.id, level])), [levels])
  const parentOptions = useMemo(() => {
    const childOrder = levelMap.get(unitLevel)?.sort_order ?? 0
    return units.filter((unit) => (levelMap.get(unit.level_id)?.sort_order ?? -1) < childOrder)
  }, [units, levelMap, unitLevel])

  const creerNiveau = async (event) => {
    event.preventDefault()
    if (!enterpriseId || !levelName.trim()) return
    setSaving(true)
    const { error } = await supabase.from('enterprise_org_levels').insert({
      enterprise_id: enterpriseId, name: levelName.trim(), sort_order: (levels.at(-1)?.sort_order ?? 0) + 1,
    })
    setSaving(false)
    if (error) { toast.error(error.message); return }
    setLevelName('')
    toast.success('Niveau ajouté')
    charger()
  }

  const changerOrdreNiveau = async (index, delta) => {
    const otherIndex = index + delta
    if (otherIndex < 0 || otherIndex >= levels.length) return
    const first = levels[index]
    const second = levels[otherIndex]
    const firstOrder = first.sort_order
    const secondOrder = second.sort_order
    const [firstResult, secondResult] = await Promise.all([
      supabase.from('enterprise_org_levels').update({ sort_order: secondOrder }).eq('id', first.id),
      supabase.from('enterprise_org_levels').update({ sort_order: firstOrder }).eq('id', second.id),
    ])
    if (firstResult.error || secondResult.error) {
      toast.error(firstResult.error?.message || secondResult.error?.message || 'Impossible de modifier l’ordre des niveaux.')
      return
    }
    await charger()
  }

  const enregistrerNiveau = async (event) => {
    event.preventDefault()
    if (!editingLevel || !editingLevelName.trim()) return
    const { error } = await supabase.from('enterprise_org_levels').update({ name: editingLevelName.trim() }).eq('id', editingLevel)
    if (error) { toast.error(error.message); return }
    setEditingLevel(null)
    toast.success('Niveau renommé')
    await charger()
  }

  const supprimerNiveau = async (level) => {
    const referenced = units.some((unit) => unit.level_id === level.id)
    if (referenced) { toast.error('Déplacez ou supprimez d’abord les unités de ce niveau.'); return }
    const { error } = await supabase.from('enterprise_org_levels').delete().eq('id', level.id)
    if (error) { toast.error(error.message); return }
    toast.success('Niveau supprimé')
    charger()
  }

  const creerUnite = async (event) => {
    event.preventDefault()
    if (!enterpriseId || !unitName.trim() || !unitLevel) return
    setSaving(true)
    const { error } = await supabase.from('enterprise_org_units').insert({
      enterprise_id: enterpriseId,
      level_id: unitLevel,
      parent_unit_id: parentUnit || null,
      name: unitName.trim(),
      sort_order: units.length,
    })
    setSaving(false)
    if (error) { toast.error(error.message); return }
    setUnitName('')
    setParentUnit('')
    toast.success('Unité ajoutée')
    charger()
  }

  const enregistrerUnite = async (event) => {
    event.preventDefault()
    if (!editingUnit || !editingUnitName.trim()) return
    const { error } = await supabase.from('enterprise_org_units').update({ name: editingUnitName.trim() }).eq('id', editingUnit)
    if (error) { toast.error(error.message); return }
    setEditingUnit(null)
    toast.success('Unité renommée')
    await charger()
  }

  const supprimerUnite = async (unit) => {
    const { error } = await supabase.from('enterprise_org_units').delete().eq('id', unit.id)
    if (error) { toast.error('Retirez les membres et les sous-unités avant de supprimer cette unité.'); return }
    toast.success('Unité supprimée')
    charger()
  }

  const retirerAffectation = async (assignment) => {
    const { error } = await supabase.from('employee_org_unit_assignments').delete().eq('id', assignment.id)
    if (error) { toast.error(error.message); return }
    toast.success('Affectation retirée')
    charger()
  }

  const affecter = async (event) => {
    event.preventDefault()
    if (!enterpriseId || !employeeId || !assignmentUnit) return
    setSaving(true)
    let previousPrimary = null
    if (primary) {
      const { data: currentPrimary, error: lookupError } = await supabase.from('employee_org_unit_assignments')
        .select('id, unit_id').eq('employee_id', employeeId).eq('is_primary', true).maybeSingle()
      if (lookupError) { setSaving(false); toast.error(lookupError.message); return }
      previousPrimary = currentPrimary
      if (currentPrimary && currentPrimary.unit_id !== assignmentUnit) {
        const { error: clearError } = await supabase.from('employee_org_unit_assignments').update({ is_primary: false }).eq('id', currentPrimary.id)
        if (clearError) { setSaving(false); toast.error(clearError.message); return }
      }
    }
    const { error } = await supabase.from('employee_org_unit_assignments').upsert({
      enterprise_id: enterpriseId,
      employee_id: employeeId,
      unit_id: assignmentUnit,
      assignment_role: assignmentRole,
      is_primary: primary,
    }, { onConflict: 'employee_id,unit_id' })
    if (error && previousPrimary && previousPrimary.unit_id !== assignmentUnit) {
      await supabase.from('employee_org_unit_assignments').update({ is_primary: true }).eq('id', previousPrimary.id)
    }
    setSaving(false)
    if (error) { toast.error(error.message); return }
    toast.success('Affectation enregistrée')
    charger()
  }

  const titreUnite = (unit) => `${levelMap.get(unit.level_id)?.name || 'Unité'} · ${unit.name}`
  const roots = units.filter((unit) => !unit.parent_unit_id || !unitMap.has(unit.parent_unit_id))
  const treeRoots = roots.length ? roots : units

  if (!enterpriseId) return <p className="org-vide">Choisissez une entreprise pour configurer sa structure.</p>

  return (
    <section className="org-unites" aria-label="Configuration des unités d’organisation">
      <div className="org-unites-intro">
        <Layers size={18} aria-hidden="true" />
        <p>Définissez les niveaux propres à cette entreprise, construisez leurs unités parentes et affectez les salariés. Un responsable d’unité n’est pas automatiquement un responsable hiérarchique.</p>
        <button type="button" className="org-action-secondaire" onClick={charger} aria-label="Actualiser les unités"><RefreshCw size={14} /></button>
      </div>

      <div className="org-unites-grille">
        <section className="org-form-panneau">
          <h3>1 · Niveaux</h3>
          <p className="org-aide">Ordre du plus large au plus précis : par exemple site, secteur, département, service.</p>
          <ol className="org-niveaux">{levels.map((level, index) => <li key={level.id}>
            {editingLevel === level.id ? (
              <form className="org-edition-inline" onSubmit={enregistrerNiveau}>
                <input autoFocus value={editingLevelName} onChange={(event) => setEditingLevelName(event.target.value)} aria-label="Renommer le niveau" />
                <button type="submit" aria-label="Enregistrer le niveau"><Check size={14} /></button>
                <button type="button" aria-label="Annuler le renommage" onClick={() => setEditingLevel(null)}><X size={14} /></button>
              </form>
            ) : <>
              <span className="org-rang">{level.sort_order + 1}</span><span className="org-niveau-nom">{level.name}</span>
              <span className="org-niveau-actions">
                <button type="button" aria-label={`Monter ${level.name}`} disabled={index === 0} onClick={() => changerOrdreNiveau(index, -1)}><ChevronUp size={14} /></button>
                <button type="button" aria-label={`Descendre ${level.name}`} disabled={index === levels.length - 1} onClick={() => changerOrdreNiveau(index, 1)}><ChevronDown size={14} /></button>
                <button type="button" aria-label={`Renommer ${level.name}`} onClick={() => { setEditingLevel(level.id); setEditingLevelName(level.name) }}><Pencil size={13} /></button>
                <button type="button" aria-label={`Supprimer ${level.name}`} onClick={() => supprimerNiveau(level)}><Trash2 size={13} /></button>
              </span>
            </>}
          </li>)}</ol>
          <form onSubmit={creerNiveau} className="org-form-ligne">
            <input value={levelName} onChange={(event) => setLevelName(event.target.value)} placeholder="Ex. Secteur" aria-label="Nom du nouveau niveau" />
            <button type="submit" className="ch-btn-pleine" disabled={saving || !levelName.trim()}><Plus size={14} /> Ajouter</button>
          </form>
        </section>

        <section className="org-form-panneau">
          <h3>2 · Unités</h3>
          <p className="org-aide">Chaque unité appartient à un niveau et peut dépendre d’une unité plus large.</p>
          <form onSubmit={creerUnite} className="org-form-empile">
            <input value={unitName} onChange={(event) => setUnitName(event.target.value)} placeholder="Nom de l’unité, ex. Littoral" aria-label="Nom de l’unité" />
            <select value={unitLevel} onChange={(event) => { setUnitLevel(event.target.value); setParentUnit('') }} aria-label="Niveau de l’unité">
              <option value="">Choisir un niveau</option>{levels.map((level) => <option key={level.id} value={level.id}>{level.name}</option>)}
            </select>
            <select value={parentUnit} onChange={(event) => setParentUnit(event.target.value)} aria-label="Unité parente">
              <option value="">Sans unité parente (racine)</option>{parentOptions.map((unit) => <option key={unit.id} value={unit.id}>{titreUnite(unit)}</option>)}
            </select>
            <button type="submit" className="ch-btn-pleine" disabled={saving || !unitName.trim() || !unitLevel}><Plus size={14} /> Créer l’unité</button>
          </form>
        </section>
      </div>

      <section className="org-form-panneau org-affectations">
        <h3>3 · Affecter des salariés</h3>
        <form onSubmit={affecter} className="org-form-ligne org-affectation-form">
          <select value={employeeId} onChange={(event) => setEmployeeId(event.target.value)} aria-label="Salarié à affecter">
            <option value="">Choisir un salarié</option>{employes.map((person) => <option key={person.id} value={person.id}>{[person.first_name, person.last_name].filter(Boolean).join(' ')}</option>)}
          </select>
          <select value={assignmentUnit} onChange={(event) => setAssignmentUnit(event.target.value)} aria-label="Unité d’affectation">
            <option value="">Choisir une unité</option>{units.map((unit) => <option key={unit.id} value={unit.id}>{titreUnite(unit)}</option>)}
          </select>
          <select value={assignmentRole} onChange={(event) => setAssignmentRole(event.target.value)} aria-label="Rôle dans l’unité">
            <option value="member">Membre</option><option value="lead">Responsable de l’unité</option>
          </select>
          <label className="org-case-principale"><input type="checkbox" checked={primary} onChange={(event) => setPrimary(event.target.checked)} /> Affectation principale</label>
          <button type="submit" className="ch-btn-pleine" disabled={saving || !employeeId || !assignmentUnit}><Plus size={14} /> Affecter</button>
        </form>
      </section>

      <section className="org-form-panneau org-unites-arbre" aria-label="Aperçu hiérarchique des unités">
        <div className="org-unites-arbre-entete">
          <div><h3><Network size={15} /> Structure des unités</h3><p className="org-aide">Les unités parentes et leurs membres, indépendamment de la hiérarchie des personnes.</p></div>
          <span>{units.length} unité{units.length === 1 ? '' : 's'}</span>
        </div>
        {units.length === 0 ? <p className="org-aide">Créez des unités pour voir leur structure ici.</p> : (
          <div className="org-unite-arbre-canevas">
            <ul className="org-unite-arbre-racines">{treeRoots.map((unit) => (
              <UnitesArbreNode key={unit.id} unit={unit} units={units} levels={levels} assignments={assignments} employes={employes} />
            ))}</ul>
          </div>
        )}
      </section>

      <div className="org-unites-liste">
        <h3><Users size={15} /> Unités en place <span>{units.length}</span></h3>
        {units.length === 0 ? <p className="org-aide">Aucune unité créée pour le moment.</p> : units.map((unit) => {
          const members = assignments.filter((assignment) => assignment.unit_id === unit.id)
          const leads = members.filter((assignment) => assignment.assignment_role === 'lead')
          const parent = unit.parent_unit_id ? unitMap.get(unit.parent_unit_id) : null
          return (
            <article className="org-unite-ligne" key={unit.id}>
              <div className="org-unite-identite">
                {editingUnit === unit.id ? (
                  <form className="org-edition-inline" onSubmit={enregistrerUnite}>
                    <input autoFocus value={editingUnitName} onChange={(event) => setEditingUnitName(event.target.value)} aria-label="Renommer l’unité" />
                    <button type="submit" aria-label="Enregistrer l’unité"><Check size={14} /></button>
                    <button type="button" aria-label="Annuler le renommage" onClick={() => setEditingUnit(null)}><X size={14} /></button>
                  </form>
                ) : <><strong>{unit.name}</strong><span>{levelMap.get(unit.level_id)?.name || 'Niveau'}{parent ? ` · sous ${parent.name}` : ' · unité racine'}</span></>}
              </div>
              <span className="org-unite-compte">{members.length} membre{members.length === 1 ? '' : 's'}</span>
              <span className="org-unite-leads"><Crown size={13} /> {leads.length ? leads.map((lead) => {
                const person = employes.find((employee) => employee.id === lead.employee_id)
                return [person?.first_name, person?.last_name].filter(Boolean).join(' ') || 'Salarié'
              }).join(', ') : 'Aucun responsable nommé'}</span>
              <span className="org-niveau-actions">
                <button type="button" aria-label={`Renommer l’unité ${unit.name}`} onClick={() => { setEditingUnit(unit.id); setEditingUnitName(unit.name) }}><Pencil size={13} /></button>
                <button type="button" aria-label={`Supprimer l’unité ${unit.name}`} onClick={() => supprimerUnite(unit)}><Trash2 size={13} /></button>
              </span>
              {members.length > 0 && <ul className="org-membres">{members.map((assignment) => {
                const person = employes.find((employee) => employee.id === assignment.employee_id)
                const personName = [person?.first_name, person?.last_name].filter(Boolean).join(' ') || 'Salarié'
                return <li key={assignment.id}><span>{personName}{assignment.assignment_role === 'lead' ? ' · responsable' : ''}{assignment.is_primary ? ' · unité principale' : ''}</span><button type="button" aria-label={`Retirer ${personName} de ${unit.name}`} onClick={() => retirerAffectation(assignment)}><X size={13} /></button></li>
              })}</ul>}
            </article>
          )
        })}
      </div>
    </section>
  )
}
