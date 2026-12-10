import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, Users, Network, UserRound, ChevronDown, ChevronRight, GitBranch } from 'lucide-react'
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

function EmployeeCard({ employee, reportCount, hasReports, secondaryLines = [], unitLabels = [], onEdit }) {
  return (
    <article className={`org-carte${hasReports ? ' org-carte--parent' : ''}`} data-org-employee-id={employee.id}>
      <button type="button" className="org-carte-identite" onClick={() => onEdit?.(employee)} aria-label={`Ouvrir la fiche de ${nom(employee)}`}>
        <span className="org-avatar">
          {employee.photo_url ? <img src={employee.photo_url} alt="" /> : initiales(employee) || <UserRound size={19} />}
        </span>
        <span className="org-identite-texte">
          <strong>{nom(employee)}</strong>
          <span>{employee.position || 'Poste à préciser'}</span>
        </span>
      </button>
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

function Branch({ node, onEdit, openIds, toggleOpen, forceOpen, reportCounts, unitsByEmployee, linesByEmployee }) {
  const hasChildren = node.children.length > 0
  const isOpen = forceOpen || !openIds.has(node.employee.id)
  return (
    <li className="org-branche">
      <div className="org-noeud">
        <EmployeeCard employee={node.employee} reportCount={reportCounts.get(node.employee.id) || 0} hasReports={hasChildren && isOpen} secondaryLines={linesByEmployee.get(node.employee.id) || []} unitLabels={unitsByEmployee.get(node.employee.id) || []} onEdit={onEdit} />
        {hasChildren && !forceOpen && (
          <button type="button" className="org-replier" onClick={() => toggleOpen(node.employee.id)} aria-expanded={isOpen} aria-label={`${isOpen ? 'Replier' : 'Déplier'} les collaborateurs de ${nom(node.employee)}`}>
            {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </button>
        )}
      </div>
      {hasChildren && isOpen && (
        <ul className="org-enfants">
          {node.children.map((child) => <Branch key={child.employee.id} node={child} onEdit={onEdit} openIds={openIds} toggleOpen={toggleOpen} forceOpen={forceOpen} reportCounts={reportCounts} unitsByEmployee={unitsByEmployee} linesByEmployee={linesByEmployee} />)}
        </ul>
      )}
    </li>
  )
}

export default function OrganigrammeVue({ employes = [], enterpriseId, onEdit }) {
  const [search, setSearch] = useState('')
  const [department, setDepartment] = useState('all')
  const [unitId, setUnitId] = useState('all')
  const [relationshipType, setRelationshipType] = useState('all')
  const [mode, setMode] = useState('people')
  const [collapsedIds, setCollapsedIds] = useState(() => new Set())
  const [matrixData, setMatrixData] = useState({ enterpriseId: null, lines: [], assignments: [], units: [], levels: [] })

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

  const enterpriseEmployees = useMemo(() => employes.filter((person) =>
    person.is_active !== false && (!enterpriseId || person.enterprise_id === enterpriseId)), [employes, enterpriseId])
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
    <section className="org-vue" aria-label="Organigramme de l’entreprise">
      <header className="org-entete">
        <div className="org-titre-bloc">
          <span className="org-sur-titre"><Network size={13} aria-hidden="true" /> Organisation & responsabilités</span>
          <h2>Organigramme</h2>
          <p>Les liens hiérarchiques directs, distincts des équipes de travail.</p>
        </div>
        <div className="org-compteurs" aria-label="Effectif et rattachements">
          <span><strong>{total}</strong> collaborateurs</span>
          <span><strong>{rattaches}</strong> rattachements</span>
        </div>
      </header>
      <div className="org-modes" role="tablist" aria-label="Vues de l’organisation">
        <button type="button" role="tab" aria-selected={mode === 'people'} className={mode === 'people' ? 'is-active' : ''} onClick={() => setMode('people')}>Responsabilités</button>
        <button type="button" role="tab" aria-label="Unités & niveaux" aria-selected={mode === 'units'} className={mode === 'units' ? 'is-active' : ''} onClick={() => setMode('units')}>Unités & niveaux</button>
      </div>

      {mode === 'people' ? <>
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
            {filteredRoots.map((node) => <Branch key={node.employee.id} node={node} onEdit={onEdit} openIds={collapsedIds} toggleOpen={toggleOpen} forceOpen={forceOpen} reportCounts={reportCounts} unitsByEmployee={unitsByEmployee} linesByEmployee={linesByEmployee} />)}
          </ul>
        </div>
      )}
      <footer className="org-note"><span aria-hidden="true">✳</span> Les rattachements hiérarchiques, les liens fonctionnels et les unités d’organisation sont gérés séparément.</footer>
      </> : <OrganigrammeUnites enterpriseId={enterpriseId} employes={enterpriseEmployees} />}
    </section>
  )
}
