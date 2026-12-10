import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, Users, Network, UserRound, ChevronDown, ChevronRight, GitBranch, Plus, X, Check, LoaderCircle, Pencil } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import OrganigrammeUnites from './OrganigrammeUnites'
import './OrganigrammeVue.css'
import './OrganigrammeUnites.css'

const nom = (employee) => [employee?.first_name, employee?.last_name].filter(Boolean).join(' ') || 'Sans nom'
const initiales = (employee) => `${employee?.first_name?.[0] || ''}${employee?.last_name?.[0] || ''}`.toUpperCase()
const TYPES_RELATION_LABEL = { functional: 'Fonctionnelle', project: 'Projet', temporary: 'Temporaire', other: 'Autre' }

function cheminUnite(unit, units, levels) {
  const unitMap = new Map(units.map((item) => [item.id, item]))
  const levelMap = new Map(levels.map((item) => [item.id, item]))
  const parts = []
  const seen = new Set()
  let current = unit
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    const level = levelMap.get(current.level_id)
    parts.unshift(`${level?.name ? `${level.name} : ` : ''}${current.name}`)
    current = unitMap.get(current.parent_unit_id)
  }
  return parts.join(' / ')
}

function EmployeeCard({ employee, reportCount, hasReports, secondaryLines = [], unitLabels = [], onEdit, onSelect, onConfigure, selected = false }) {
  return (
    <article className={`org-carte${hasReports ? ' org-carte--parent' : ''}${selected ? ' org-carte--selected' : ''}`} data-org-employee-id={employee.id}>
      <button type="button" className="org-carte-identite" onClick={() => (onSelect ? onSelect(employee) : onEdit?.(employee))} aria-label={`${onSelect ? 'Configurer les rattachements de' : 'Ouvrir la fiche de'} ${nom(employee)}`} aria-pressed={onSelect ? selected : undefined}>
        <span className="org-avatar">
          {employee.photo_url ? <img src={employee.photo_url} alt="" /> : initiales(employee) || <UserRound size={19} />}
        </span>
        <span className="org-identite-texte">
          <strong>{nom(employee)}</strong>
          <span>{employee.position || 'Poste à préciser'}</span>
        </span>
      </button>
      {onConfigure && <button type="button" className="org-carte-configure" aria-label={`Organiser les rattachements de ${nom(employee)}`} title="Organiser cette personne" onClick={() => onConfigure(employee)}><Pencil size={13} aria-hidden="true" /></button>}
      <div className="org-carte-bas">
        {employee.department && <span className="org-departement">{employee.department}</span>}
        <span className="org-effectif"><Users size={12} aria-hidden="true" /> {reportCount} direct{reportCount > 1 ? 's' : ''}</span>
      </div>
      {(unitLabels.length > 0 || secondaryLines.length > 0) && (
        <div className="org-liens-complementaires" aria-label="Unités et responsabilités complémentaires">
          {unitLabels.map((unit) => <span className="org-pastille-unite" key={`unit-${unit.id}`} title={unit.path}>{unit.path}{unit.isLead ? ' · responsable' : ''}</span>)}
          {secondaryLines.map((line) => <span className="org-pastille-lien" key={line.id || `${line.manager_employee_id}-${line.relationship_type}`} title={line.managerName}>
            <GitBranch size={11} aria-hidden="true" /> {line.label || ({ functional: 'Fonctionnelle', project: 'Projet', temporary: 'Temporaire', other: 'Autre' }[line.relationship_type] || line.relationship_type)} · {line.managerName}
          </span>)}
        </div>
      )}
    </article>
  )
}

function SecondaryConnectors({ canvasRef, lines, layoutKey }) {
  const svgRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const svg = svgRef.current
    if (!canvas || !svg) return undefined

    const draw = () => {
      const canvasRect = canvas.getBoundingClientRect()
      const cards = new Map()
      canvas.querySelectorAll('[data-org-employee-id]').forEach((card) => {
        const rect = card.getBoundingClientRect()
        cards.set(card.dataset.orgEmployeeId, {
          left: rect.left - canvasRect.left + canvas.scrollLeft,
          right: rect.right - canvasRect.left + canvas.scrollLeft,
          top: rect.top - canvasRect.top + canvas.scrollTop,
          bottom: rect.bottom - canvasRect.top + canvas.scrollTop,
          centerX: rect.left - canvasRect.left + canvas.scrollLeft + rect.width / 2,
          centerY: rect.top - canvasRect.top + canvas.scrollTop + rect.height / 2,
        })
      })

      const width = Math.max(canvas.scrollWidth, canvas.clientWidth)
      const height = Math.max(canvas.scrollHeight, canvas.clientHeight)
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
      svg.setAttribute('width', String(width))
      svg.setAttribute('height', String(height))
      svg.replaceChildren()

      lines.forEach((line) => {
        const manager = cards.get(line.manager_employee_id)
        const employee = cards.get(line.employee_id)
        if (!manager || !employee) return

        const fromLeft = manager.centerX <= employee.centerX
        const x1 = fromLeft ? manager.right : manager.left
        const y1 = manager.centerY
        const x2 = fromLeft ? employee.left : employee.right
        const y2 = employee.centerY
        const bend = Math.max(34, Math.abs(x2 - x1) * 0.42)
        const direction = fromLeft ? 1 : -1
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
        path.setAttribute('d', `M ${x1} ${y1} C ${x1 + bend * direction} ${y1}, ${x2 - bend * direction} ${y2}, ${x2} ${y2}`)
        path.setAttribute('class', `org-lien-secondaire org-lien-secondaire--${line.relationship_type || 'other'}`)
        path.setAttribute('data-org-link-id', line.id || `${line.employee_id}-${line.manager_employee_id}`)
        path.setAttribute('aria-hidden', 'true')
        svg.appendChild(path)
      })
    }

    draw()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(draw) : null
    observer?.observe(canvas)
    canvas.querySelectorAll('[data-org-employee-id]').forEach((card) => observer?.observe(card))
    window.addEventListener('resize', draw)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', draw)
    }
  }, [canvasRef, lines, layoutKey])

  return <svg ref={svgRef} className="org-connecteurs-secondaires" aria-hidden="true" />
}

function Branch({ node, onEdit, onSelect, onConfigure, selectedId, openIds, toggleOpen, forceOpen, reportCounts, unitsByEmployee, linesByEmployee }) {
  const hasChildren = node.children.length > 0
  const isOpen = forceOpen || !openIds.has(node.employee.id)
  return (
    <li className="org-branche">
      <div className="org-noeud">
        <EmployeeCard employee={node.employee} reportCount={reportCounts.get(node.employee.id) || 0} hasReports={hasChildren && isOpen} secondaryLines={linesByEmployee.get(node.employee.id) || []} unitLabels={unitsByEmployee.get(node.employee.id) || []} onEdit={onEdit} onSelect={onSelect} onConfigure={onConfigure ? (person) => onConfigure(person.id) : null} selected={selectedId === node.employee.id} />
        {hasChildren && !forceOpen && (
          <button type="button" className="org-replier" onClick={() => toggleOpen(node.employee.id)} aria-expanded={isOpen} aria-label={`${isOpen ? 'Replier' : 'Déplier'} les collaborateurs de ${nom(node.employee)}`}>
            {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </button>
        )}
      </div>
      {hasChildren && isOpen && (
        <ul className="org-enfants">
          {node.children.map((child) => <Branch key={child.employee.id} node={child} onEdit={onEdit} onSelect={onSelect} onConfigure={onConfigure} selectedId={selectedId} openIds={openIds} toggleOpen={toggleOpen} forceOpen={forceOpen} reportCounts={reportCounts} unitsByEmployee={unitsByEmployee} linesByEmployee={linesByEmployee} />)}
        </ul>
      )}
    </li>
  )
}

export default function OrganigrammeVue({ employes = [], enterpriseId, onEdit, configurationInitiale = null, onConfigure, onCloseConfiguration, onChanged, modal = false, onClose, initialEmployeeId = '' }) {
  const [search, setSearch] = useState('')
  const [department, setDepartment] = useState('all')
  const [unitId, setUnitId] = useState('all')
  const [relationshipType, setRelationshipType] = useState('all')
  const [mode, setMode] = useState('people')
  const [collapsedIds, setCollapsedIds] = useState(() => new Set())
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('')
  const [managerOverrides, setManagerOverrides] = useState({})
  const [newManagerId, setNewManagerId] = useState('')
  const [newRelationshipType, setNewRelationshipType] = useState('functional')
  const [newRelationshipLabel, setNewRelationshipLabel] = useState('')
  const [savingState, setSavingState] = useState('saved')
  const [saveError, setSaveError] = useState('')
  const configurationMode = Boolean(configurationInitiale)
  const previousConfigurationMode = useRef(configurationMode)
  const [matrixData, setMatrixData] = useState({ enterpriseId: null, lines: [], assignments: [], units: [], levels: [] })

  useEffect(() => {
    if (previousConfigurationMode.current && !configurationMode) onChanged?.()
    previousConfigurationMode.current = configurationMode
  }, [configurationMode, onChanged])

  useEffect(() => {
    if (!configurationInitiale) return
    if (configurationInitiale === 'true') {
      const firstPerson = employes.find((person) => person.is_active !== false && (!enterpriseId || person.enterprise_id === enterpriseId))
      if (firstPerson) setSelectedEmployeeId(firstPerson.id)
    } else {
      setSelectedEmployeeId(configurationInitiale)
    }
  }, [configurationInitiale, employes, enterpriseId])

  useEffect(() => {
    setManagerOverrides({})
    if (!configurationInitiale) setSelectedEmployeeId('')
    else if (configurationInitiale !== 'true') setSelectedEmployeeId(configurationInitiale)
  }, [enterpriseId])

  useEffect(() => {
    if (configurationMode) {
      setDepartment('all')
      setUnitId('all')
      setRelationshipType('all')
    }
  }, [configurationMode])

  useEffect(() => {
    if (!enterpriseId) return undefined
    let cancelled = false
    const loadMatrixData = async () => {
      const [linesResult, assignmentsResult, unitsResult, levelsResult] = await Promise.all([
        supabase.from('employee_reporting_lines').select('id, employee_id, manager_employee_id, relationship_type, label').eq('enterprise_id', enterpriseId),
        supabase.from('employee_org_unit_assignments').select('employee_id, unit_id, assignment_role, is_primary').eq('enterprise_id', enterpriseId),
        supabase.from('enterprise_org_units').select('id, name, parent_unit_id, level_id, sort_order').eq('enterprise_id', enterpriseId),
        supabase.from('enterprise_org_levels').select('id, name, sort_order').eq('enterprise_id', enterpriseId).order('sort_order'),
      ])
      if (!cancelled) setMatrixData({
        enterpriseId,
        lines: linesResult.error ? [] : linesResult.data || [],
        assignments: assignmentsResult.error ? [] : assignmentsResult.data || [],
        units: unitsResult.error ? [] : unitsResult.data || [],
        levels: levelsResult.error ? [] : levelsResult.data || [],
      })
    }
    loadMatrixData().catch(() => { if (!cancelled) setMatrixData({ enterpriseId, lines: [], assignments: [], units: [], levels: [] }) })
    return () => { cancelled = true }
  }, [enterpriseId])

  const enterpriseEmployees = useMemo(() => employes
    .filter((person) => person.is_active !== false && (!enterpriseId || person.enterprise_id === enterpriseId))
    .map((person) => Object.prototype.hasOwnProperty.call(managerOverrides, person.id)
      ? { ...person, manager_employee_id: managerOverrides[person.id] }
      : person), [employes, enterpriseId, managerOverrides])
  const departments = useMemo(() => [...new Set(enterpriseEmployees.map((p) => p.department).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr')), [enterpriseEmployees])

  const roots = useMemo(() => {
    const byId = new Map(enterpriseEmployees.map((employee) => [employee.id, { employee, children: [] }]))
    const rootNodes = []
    byId.forEach((node) => {
      const managerNode = byId.get(node.employee.manager_employee_id)
      let cursor = managerNode
      const seen = new Set([node.employee.id])
      let createsCycle = false
      while (cursor) {
        if (seen.has(cursor.employee.id)) { createsCycle = true; break }
        seen.add(cursor.employee.id)
        cursor = byId.get(cursor.employee.manager_employee_id)
      }
      if (managerNode && !createsCycle) managerNode.children.push(node)
      else rootNodes.push(node)
    })
    // Garde-fou d'affichage pour les anciennes données éventuellement cycliques :
    // les nœuds qui ne sont atteignables depuis aucune racine apparaissent isolés.
    const visited = new Set()
    const visit = (node) => {
      if (visited.has(node.employee.id)) return
      visited.add(node.employee.id)
      node.children.forEach(visit)
    }
    rootNodes.forEach(visit)
    byId.forEach((node) => { if (!visited.has(node.employee.id)) rootNodes.push(node) })
    const order = (nodes) => nodes.sort((a, b) => nom(a.employee).localeCompare(nom(b.employee), 'fr') || String(a.employee.id).localeCompare(String(b.employee.id)))
    const sortTree = (nodes) => { order(nodes); nodes.forEach((node) => sortTree(node.children)) }
    sortTree(rootNodes)
    return rootNodes
  }, [enterpriseEmployees])

  const activeMatrixData = matrixData.enterpriseId === enterpriseId ? matrixData : { lines: [], assignments: [], units: [], levels: [] }
  const selectedEmployee = enterpriseEmployees.find((person) => person.id === selectedEmployeeId) || null
  const selectedSecondaryLines = selectedEmployee
    ? activeMatrixData.lines.filter((line) => line.employee_id === selectedEmployee.id)
    : []

  //  ═══ LE CHEMIN HIÉRARCHIQUE (« le chemin », maquette B) ═══
  //  La chaîne des responsables, du plus haut au plus proche, jusqu'à la
  //  personne. Dessinée en petites têtes reliées, elle répond d'un regard à
  //  « où est cette personne dans la maison ? » — la question qu'on se pose
  //  avant d'ouvrir un menu déroulant.
  //  ⚠️ Une donnée cyclique (anciennes bases) ne doit pas boucler ici : le
  //  `seen` coupe la marche, exactement comme pour l'arbre.
  const cheminHierarchique = useMemo(() => {
    if (!selectedEmployee) return []
    const byId = new Map(enterpriseEmployees.map((person) => [person.id, person]))
    const chaine = []
    const seen = new Set()
    let courant = byId.get(selectedEmployee.manager_employee_id)
    while (courant && !seen.has(courant.id)) {
      seen.add(courant.id)
      chaine.unshift(courant)
      courant = byId.get(courant.manager_employee_id)
    }
    return chaine
  }, [selectedEmployee, enterpriseEmployees])

  const runLiveSave = async (operation) => {
    if (savingState === 'saving') return false
    setSavingState('saving')
    setSaveError('')
    try {
      await operation()
      setSavingState('saved')
      return true
    } catch (error) {
      setSavingState('error')
      setSaveError(error?.message || 'Impossible d’enregistrer cette modification.')
      return false
    }
  }

  const managerWouldCreateCycle = (employeeId, managerId) => {
    if (!managerId) return false
    const byId = new Map(enterpriseEmployees.map((person) => [person.id, person]))
    let current = byId.get(managerId)
    const seen = new Set()
    while (current && !seen.has(current.id)) {
      if (current.id === employeeId) return true
      seen.add(current.id)
      current = byId.get(current.manager_employee_id)
    }
    return false
  }

  const updatePrimaryManager = async (managerId) => {
    if (!selectedEmployee || managerWouldCreateCycle(selectedEmployee.id, managerId)) return
    await runLiveSave(async () => {
      //  ⚠️ `.select('id')` : sans lui, une modification REFUSÉE par une règle
      //  de sécurité (RLS) revient sans erreur et avec ZÉRO ligne touchée. Le
      //  code croyait alors avoir enregistré — l'écran affichait « À jour »
      //  pendant que la base n'avait rien changé (constat du 10/12/2026).
      //  Demander l'identifiant rend le refus VISIBLE : `data` revient vide.
      const { data, error } = await supabase.from('employees')
        .update({ manager_employee_id: managerId || null })
        .eq('id', selectedEmployee.id)
        .eq('enterprise_id', enterpriseId)
        .select('id')
      if (error) throw error
      if (!data || data.length === 0) {
        throw new Error('La modification n’a pas été appliquée : vos droits sur cette entreprise ne la permettent pas. Rien n’a changé.')
      }
      setManagerOverrides((current) => ({ ...current, [selectedEmployee.id]: managerId || null }))
    })
  }

  const addSecondaryManager = async () => {
    if (!selectedEmployee || !newManagerId) return
    const duplicate = selectedSecondaryLines.some((line) => line.manager_employee_id === newManagerId)
    if (duplicate || newManagerId === selectedEmployee.manager_employee_id) return
    await runLiveSave(async () => {
      const { data, error } = await supabase.from('employee_reporting_lines')
        .insert({
          enterprise_id: enterpriseId,
          employee_id: selectedEmployee.id,
          manager_employee_id: newManagerId,
          relationship_type: newRelationshipType,
          label: newRelationshipLabel.trim() || null,
        })
        .select('id, employee_id, manager_employee_id, relationship_type, label')
        .single()
      if (error) throw error
      setMatrixData((current) => ({ ...current, enterpriseId, lines: [...current.lines, data] }))
      setNewManagerId('')
      setNewRelationshipLabel('')
    })
  }

  const updateSecondaryLine = async (lineId, changes) => {
    await runLiveSave(async () => {
      const { error } = await supabase.from('employee_reporting_lines')
        .update(changes)
        .eq('id', lineId)
        .eq('enterprise_id', enterpriseId)
      if (error) throw error
      setMatrixData((current) => ({
        ...current,
        enterpriseId,
        lines: current.lines.map((line) => line.id === lineId ? { ...line, ...changes } : line),
      }))
    })
  }

  const removeSecondaryLine = async (lineId) => {
    await runLiveSave(async () => {
      const { error } = await supabase.from('employee_reporting_lines')
        .delete()
        .eq('id', lineId)
        .eq('enterprise_id', enterpriseId)
      if (error) throw error
      setMatrixData((current) => ({ ...current, enterpriseId, lines: current.lines.filter((line) => line.id !== lineId) }))
    })
  }

  const linesByEmployee = useMemo(() => {
    const result = new Map()
    activeMatrixData.lines.forEach((line) => {
      const manager = enterpriseEmployees.find((person) => person.id === line.manager_employee_id)
      const linked = { ...line, managerName: manager ? nom(manager) : 'Responsable non visible' }
      result.set(line.employee_id, [...(result.get(line.employee_id) || []), linked])
    })
    return result
  }, [activeMatrixData.lines, enterpriseEmployees])
  const unitLabels = useMemo(() => activeMatrixData.units.map((unit) => ({
    id: unit.id,
    path: cheminUnite(unit, activeMatrixData.units, activeMatrixData.levels),
  })), [activeMatrixData.units, activeMatrixData.levels])
  const unitLabelById = useMemo(() => new Map(unitLabels.map((unit) => [unit.id, unit.path])), [unitLabels])
  const unitsByEmployee = useMemo(() => {
    const result = new Map()
    activeMatrixData.assignments.forEach((assignment) => {
      const path = unitLabelById.get(assignment.unit_id)
      if (!path) return
      result.set(assignment.employee_id, [...(result.get(assignment.employee_id) || []), {
        id: assignment.unit_id,
        path,
        isLead: assignment.assignment_role === 'lead',
        isPrimary: assignment.is_primary,
      }])
    })
    result.forEach((items) => items.sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary)))
    return result
  }, [activeMatrixData.assignments, unitLabelById])

  const query = search.trim().toLocaleLowerCase('fr')
  const filtreArbre = (node) => {
    const filteredChildren = node.children.map(filtreArbre).filter(Boolean)
    const person = node.employee
    const personLines = linesByEmployee.get(person.id) || []
    const personUnits = unitsByEmployee.get(person.id) || []
    const texte = [
      nom(person), person.position, person.department, person.matricule,
      ...personLines.flatMap((line) => [line.label, line.relationship_type, line.managerName]),
      ...personUnits.map((unit) => unit.path),
    ].filter(Boolean).join(' ').toLocaleLowerCase('fr')
    const matchesUnit = unitId === 'all' || activeMatrixData.assignments.some((assignment) =>
      assignment.employee_id === person.id && assignment.unit_id === unitId)
    const matchesRelationship = relationshipType === 'all' || personLines.some((line) => line.relationship_type === relationshipType)
    const matches = (!query || texte.includes(query))
      && (department === 'all' || person.department === department)
      && matchesUnit
      && matchesRelationship
    return matches || filteredChildren.length ? { ...node, children: filteredChildren } : null
  }
  const filteredRoots = roots.map(filtreArbre).filter(Boolean)
  const total = enterpriseEmployees.length
  const rattaches = enterpriseEmployees.filter((person) => person.manager_employee_id && enterpriseEmployees.some((other) => other.id === person.manager_employee_id)).length
  const reportCounts = useMemo(() => {
    const counts = new Map()
    enterpriseEmployees.forEach((person) => {
      if (person.manager_employee_id) counts.set(person.manager_employee_id, (counts.get(person.manager_employee_id) || 0) + 1)
    })
    return counts
  }, [enterpriseEmployees])
  const forceOpen = Boolean(query || department !== 'all' || unitId !== 'all' || relationshipType !== 'all')
  const canvasRef = useRef(null)
  const layoutKey = JSON.stringify({ query, department, unitId, relationshipType, collapsed: [...collapsedIds] })

  const allIds = useMemo(() => {
    const ids = []
    const walk = (nodes) => nodes.forEach((node) => { if (node.children.length) ids.push(node.employee.id); walk(node.children) })
    walk(roots)
    return ids
  }, [roots])
  const expandedAll = allIds.every((id) => !collapsedIds.has(id))
  const replierTout = (expand) => setCollapsedIds(expand ? new Set() : new Set(allIds))
  const toggleOpen = (id) => setCollapsedIds((current) => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })

  return (
    <div className={modal ? 'org-modal-backdrop' : undefined} role={modal ? 'presentation' : undefined} onClick={modal ? onClose : undefined}>
    <section className={`org-vue${modal ? ' org-vue--modal' : ''}`} aria-label="Organigramme de l’entreprise" role={modal ? 'dialog' : undefined} aria-modal={modal ? 'true' : undefined} onClick={modal ? (event) => event.stopPropagation() : undefined}>
      {/*  ═══ L'EN-TÊTE, MAQUETTE B (« le chemin », 10/12/2026) ═══
          Un seul rang de 56 px : le titre à gauche, les deux onglets et la
          croix à droite. Le titre de 36 px centré, le sur-titre et le
          paragraphe explicatif ont quitté la barre : ils coûtaient 230 px de
          hauteur avant le premier nœud, sur un écran qui en fait 900.

          Les onglets sont des MOTS SOULIGNÉS, pas une pastille de 60 px : le
          mode est une intention de lecture, pas un objet qu'on manipule. */}
      <header className="org-entete org-entete--unified">
        <h2 className="org-titre-court">
          <Network size={17} aria-hidden="true" />
          Organigramme
        </h2>
        <div className="org-entete-droite">
          <div className="org-mode-onglets" role="tablist" aria-label="Mode de l’organigramme">
            <button type="button" role="tab" aria-selected={!configurationMode} className={!configurationMode ? 'is-active' : ''} onClick={() => configurationMode && onCloseConfiguration?.()}>Vue</button>
            <button type="button" role="tab" aria-selected={configurationMode} className={configurationMode ? 'is-active' : ''} onClick={() => !configurationMode && onConfigure?.(initialEmployeeId)}>Organiser</button>
          </div>
          <span className={`org-save-status org-save-status--${savingState}`} aria-live="polite">
            {savingState === 'saving' ? <><LoaderCircle size={13} className="org-spin" /> Enregistrement…</> : savingState === 'error' ? 'À vérifier' : <><Check size={13} /> À jour</>}
          </span>
          {modal && <button type="button" className="org-modal-close" aria-label="Fermer l’organigramme" onClick={onClose}><X size={19} /></button>}
        </div>
      </header>
      {!configurationMode && <div className="org-modes" role="tablist" aria-label="Vues de l’organisation">
        <button type="button" role="tab" aria-selected={mode === 'people'} className={mode === 'people' ? 'is-active' : ''} onClick={() => setMode('people')}>Responsabilités</button>
        <button type="button" role="tab" aria-label="Unités & niveaux" aria-selected={mode === 'units'} className={mode === 'units' ? 'is-active' : ''} onClick={() => setMode('units')}>Unités & niveaux</button>
      </div>}

      {/*  ═══ LE MODE ORGANISER, MAQUETTE B ═══
          Trois étages, plus de colonne de formulaire :
            1. la BANDE D'IDENTITÉ — la personne, son chemin dans la
               hiérarchie, et son responsable direct ;
            2. l'ARBRE, pleine largeur ;
            3. la BARRE DU BAS — les autres rattachements.

          Ce qui a disparu du panneau de droite : le formulaire « Ajouter une
          personne » toujours déplié, et les trois barres de défilement collées
          (canevas, panneau, modale). Le formulaire descend dans la barre du
          bas, et le canevas garde la hauteur. */}
      {configurationMode ? (
        <div className="org-config">
          <section className="org-bande" aria-label="Personne à organiser">
            {selectedEmployee ? (
              <>
                <div className="org-bande-personne">
                  <span className="org-bande-avatar">
                    {selectedEmployee.photo_url
                      ? <img src={selectedEmployee.photo_url} alt="" />
                      : initiales(selectedEmployee) || <UserRound size={24} />}
                  </span>
                  <span className="org-bande-texte">
                    <strong>{nom(selectedEmployee)}</strong>
                    <small>{selectedEmployee.position || 'Poste à préciser'}</small>
                  </span>
                </div>

                {/*  Le chemin : les têtes des responsables, reliées. */}
                <div className="org-chemin" aria-label="Chemin hiérarchique">
                  {cheminHierarchique.length === 0 ? (
                    <span className="org-chemin-racine">Racine de l’organigramme</span>
                  ) : (
                    <>
                      {cheminHierarchique.map((personne) => (
                        <span className="org-chemin-etape" key={personne.id}>
                          <button
                            type="button"
                            className="org-chemin-tete"
                            title={`${nom(personne)}${personne.position ? ` · ${personne.position}` : ''}`}
                            aria-label={`Choisir ${nom(personne)}`}
                            onClick={() => { setSelectedEmployeeId(personne.id); setNewManagerId(''); setNewRelationshipLabel(''); setSaveError(''); setSavingState('saved') }}
                          >
                            {personne.photo_url ? <img src={personne.photo_url} alt="" /> : initiales(personne) || <UserRound size={12} />}
                          </button>
                          <ChevronRight size={11} aria-hidden="true" className="org-chemin-fleche" />
                        </span>
                      ))}
                      <span className="org-chemin-pastille">{nom(selectedEmployee)}</span>
                    </>
                  )}
                </div>

                <label className="org-bande-responsable">
                  <span>Responsable direct</span>
                  <select aria-label="Responsable direct" value={selectedEmployee.manager_employee_id || ''} disabled={savingState === 'saving'} onChange={(event) => updatePrimaryManager(event.target.value)}>
                    <option value="">Aucun responsable · racine de l’organigramme</option>
                    {enterpriseEmployees.slice().sort((a, b) => nom(a).localeCompare(nom(b), 'fr')).map((person) => {
                      const estLaPersonne = person.id === selectedEmployee.id
                      const estActuel = person.id === selectedEmployee.manager_employee_id
                      const createsCycle = !estLaPersonne && !estActuel && managerWouldCreateCycle(selectedEmployee.id, person.id)
                      return (
                        <option key={person.id} value={person.id} disabled={estLaPersonne || createsCycle}>
                          {nom(person)}{person.position ? ` · ${person.position}` : ''}
                          {estLaPersonne ? ' · la personne elle-même' : ''}
                          {estActuel ? ' · responsable actuel' : ''}
                          {createsCycle ? ' · boucle impossible' : ''}
                        </option>
                      )
                    })}
                  </select>
                </label>
              </>
            ) : (
              <p className="org-bande-vide"><Network size={17} aria-hidden="true" /> Choisissez une personne dans l’arbre pour organiser ses rattachements.</p>
            )}
            {saveError && <p className="org-config-error" role="alert">{saveError}</p>}
          </section>

          <div className="org-config-canvas-column">
            <label className="org-recherche org-config-search"><Search size={15} aria-hidden="true" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher une personne…" aria-label="Rechercher une personne à configurer" /></label>
            {total === 0 ? (
              <div className="org-vide"><Network size={25} /><h3>Aucun collaborateur à afficher</h3><p>Ajoutez d’abord des collaborateurs à cette entreprise.</p></div>
            ) : filteredRoots.length === 0 ? (
              <div className="org-vide"><Search size={23} /><h3>Aucun résultat</h3><p>Essayez un autre nom.</p></div>
            ) : (
              <div className="org-canevas org-config-canevas" ref={canvasRef}>
                <SecondaryConnectors canvasRef={canvasRef} lines={activeMatrixData.lines} layoutKey={`${layoutKey}-${selectedEmployeeId}`} />
                <ul className="org-racines">
                  {filteredRoots.map((node) => <Branch key={node.employee.id} node={node} onSelect={(person) => { setSelectedEmployeeId(person.id); setNewManagerId(''); setNewRelationshipLabel(''); setSaveError(''); setSavingState('saved') }} selectedId={selectedEmployeeId} openIds={collapsedIds} toggleOpen={toggleOpen} forceOpen={forceOpen} reportCounts={reportCounts} unitsByEmployee={unitsByEmployee} linesByEmployee={linesByEmployee} />)}
                </ul>
              </div>
            )}
            <p className="org-config-hint">Choisissez une carte pour modifier ses rattachements. Chaque changement est enregistré immédiatement.</p>
          </div>

          {/*  La barre du bas. Aucune personne choisie : on invite, sans
              afficher un formulaire qui ne peut rien recevoir. */}
          <section className="org-barre-bas" aria-label="Autres rattachements">
            {!selectedEmployee ? (
              <p className="org-barre-invite">Sélectionnez une personne pour gérer ses autres rattachements.</p>
            ) : (
              <>
                <div className="org-barre-legende">
                  <strong>Autres rattachements</strong>
                  <small>Fonctionnels, projet ou temporaires</small>
                </div>
                {selectedSecondaryLines.length === 0 && !newManagerId && (
                  <p className="org-barre-vide">Aucun pour l’instant.</p>
                )}
                {selectedSecondaryLines.map((line) => (
                  <div className="org-barre-lien" key={line.id}>
                    <select aria-label="Responsable complémentaire" value={line.manager_employee_id} disabled={savingState === 'saving'} onChange={(event) => updateSecondaryLine(line.id, { manager_employee_id: event.target.value })}>
                      {enterpriseEmployees.filter((person) => person.id !== selectedEmployee.id && (person.id === line.manager_employee_id || (person.id !== selectedEmployee.manager_employee_id && !selectedSecondaryLines.some((other) => other.id !== line.id && other.manager_employee_id === person.id)))).slice().sort((a, b) => nom(a).localeCompare(nom(b), 'fr')).map((person) => <option key={person.id} value={person.id}>{nom(person)}</option>)}
                    </select>
                    <select aria-label="Type de rattachement complémentaire" value={line.relationship_type} disabled={savingState === 'saving'} onChange={(event) => updateSecondaryLine(line.id, { relationship_type: event.target.value })}>
                      {Object.entries(TYPES_RELATION_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                    </select>
                    <input className="org-config-label-lien" aria-label="Intitulé libre du rattachement (facultatif)" defaultValue={line.label || ''} placeholder="Précision (facultatif)" disabled={savingState === 'saving'} onBlur={(event) => {
                      const label = event.target.value.trim() || null
                      if (label !== (line.label || null)) updateSecondaryLine(line.id, { label })
                    }} />
                    <button type="button" className="org-icon-action" aria-label="Supprimer ce rattachement" disabled={savingState === 'saving'} onClick={() => removeSecondaryLine(line.id)}><X size={15} /></button>
                  </div>
                ))}
                <div className="org-barre-ajout">
                  <select aria-label="Choisir une personne à rattacher" value={newManagerId} disabled={savingState === 'saving'} onChange={(event) => setNewManagerId(event.target.value)}>
                    <option value="">Ajouter une personne…</option>
                    {enterpriseEmployees.filter((person) => person.id !== selectedEmployee.id && person.id !== selectedEmployee.manager_employee_id && !selectedSecondaryLines.some((line) => line.manager_employee_id === person.id)).slice().sort((a, b) => nom(a).localeCompare(nom(b), 'fr')).map((person) => <option key={person.id} value={person.id}>{nom(person)}</option>)}
                  </select>
                  <select aria-label="Type du nouveau rattachement" value={newRelationshipType} disabled={savingState === 'saving'} onChange={(event) => setNewRelationshipType(event.target.value)}>
                    {Object.entries(TYPES_RELATION_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                  </select>
                  <input aria-label="Intitulé libre du nouveau rattachement (facultatif)" value={newRelationshipLabel} placeholder="Précision (facultatif)" disabled={savingState === 'saving'} onChange={(event) => setNewRelationshipLabel(event.target.value)} />
                  <button type="button" className="org-ajouter-lien" disabled={!newManagerId || savingState === 'saving'} onClick={addSecondaryManager}><Plus size={15} /> Ajouter</button>
                </div>
              </>
            )}
          </section>
        </div>
      ) : mode === 'people' ? <>
      <div className="org-outils">
        <label className="org-recherche"><Search size={15} aria-hidden="true" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Personne, poste, unité ou responsabilité…" aria-label="Rechercher dans l’organigramme" /></label>
        <label className="org-filtre">Département
          <select value={department} onChange={(event) => setDepartment(event.target.value)} aria-label="Filtrer par département">
            <option value="all">Tous</option>{departments.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label className="org-filtre">Unité
          <select value={unitId} onChange={(event) => setUnitId(event.target.value)} aria-label="Filtrer par unité">
            <option value="all">Toutes</option>{unitLabels.slice().sort((a, b) => a.path.localeCompare(b.path, 'fr')).map((unit) => <option key={unit.id} value={unit.id}>{unit.path}</option>)}
          </select>
        </label>
        <label className="org-filtre">Lien
          <select value={relationshipType} onChange={(event) => setRelationshipType(event.target.value)} aria-label="Filtrer par type de responsabilité">
            <option value="all">Tous</option>{Object.entries(TYPES_RELATION_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <button type="button" className="org-action-secondaire" disabled={!allIds.length || forceOpen} onClick={() => replierTout(!expandedAll)}>{expandedAll ? 'Tout replier' : 'Tout déplier'}</button>
      </div>

      {total === 0 ? (
        <div className="org-vide"><Network size={25} /><h3>Aucun collaborateur à afficher</h3><p>Les employés actifs de cette entreprise apparaîtront ici.</p></div>
      ) : filteredRoots.length === 0 ? (
        <div className="org-vide"><Search size={23} /><h3>Aucun résultat</h3><p>Essayez un autre nom ou retirez le filtre de département.</p></div>
      ) : (
        <div className="org-canevas" ref={canvasRef}>
          <SecondaryConnectors canvasRef={canvasRef} lines={activeMatrixData.lines} layoutKey={layoutKey} />
          <ul className="org-racines">
            {filteredRoots.map((node) => <Branch key={node.employee.id} node={node} onEdit={onEdit} onConfigure={onConfigure} openIds={collapsedIds} toggleOpen={toggleOpen} forceOpen={forceOpen} reportCounts={reportCounts} unitsByEmployee={unitsByEmployee} linesByEmployee={linesByEmployee} />)}
          </ul>
        </div>
      )}
      <footer className="org-note"><span aria-hidden="true">✳</span> Les rattachements hiérarchiques, les liens fonctionnels et les unités d’organisation sont gérés séparément.</footer>
      </> : <OrganigrammeUnites enterpriseId={enterpriseId} employes={enterpriseEmployees} />}
    </section>
    </div>
  )
}
