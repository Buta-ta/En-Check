// src/hooks/useNotifications.js

import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import toast from 'react-hot-toast'
import { emettreToastsRadar } from '../services/radarToastService'
import HolidayService from '../services/holidayService'
import { loadNotificationRetardContext } from '../services/notificationRetardContext'
import { construireRetards } from '../services/retardsService'
import { allRetardRows } from '../utils/retardsPresentation'
import { getPartsLocaux, isValidTimezone } from '../utils/timezoneUtils'

const POLLING_INTERVAL = 60000
const DEFAULT_TITLE = 'En-Check | Administration'
const DEBUG_NOTIFS = import.meta.env.DEV

// ─────────────────────────────────────────────────────────────
// LE CENTRE D'ACTION — P1
//
// Règle : la cloche ne doit pas être une archive, c'est un comptoir.
//  — agrégée : une ligne par niveau de gravité, pas une ligne par
//    alerte (cinq lignes valent mieux que cinquante) ;
//  — plafonnée : rien au-delà de LIMITE_LIGNE_CLOCHE à l'écran ;
//  — le compteur = les éléments NON RÉSOLUS (actionnable), pas les
//    « non lues » : une alerte lue est une alerte qui a été vue,
//    un conflit reste un conflit tant qu'il est `pending` en base ;
//  — une action par ligne : chaque ligne mène à SA page, un clic.
// ─────────────────────────────────────────────────────────────
const LIMITE_LIGNE_CLOCHE = 30

/**
 * Agrège les alertes classiques par gravité : une seule ligne par
 * niveau, jamais une ligne par alerte. Les signaux d'assiduité sont
 * exclus ici (chaque signal porte une personne et un détail propre).
 * Exporté pour les tests.
 */
export function agregerAlertesParGravite(alertes = []) {
  const parGravite = {}
  for (const a of alertes) {
    if (!a || !a.id || a.lu || a.type === 'assiduite_signal') continue
    const gravite = a.gravite === 'critique' ? 'critique' : a.gravite === 'attention' ? 'attention' : 'info'
    const groupe = (parGravite[gravite] ||= { gravite, ids: [], noms: [], count: 0, quand: null })
    groupe.ids.push(a.id)
    groupe.count += 1
    if (a.employe && !groupe.noms.includes(a.employe)) groupe.noms.push(a.employe)
    if (a.quand && (!groupe.quand || new Date(a.quand) > new Date(groupe.quand))) groupe.quand = a.quand
  }
  const ordre = { critique: 0, attention: 1, info: 2 }
  return Object.values(parGravite).sort((a, b) => ordre[a.gravite] - ordre[b.gravite])
}

/** Libellé « N noms… +k » pour une ligne agrégée (2 noms max). */
export function libelleNoms(noms = [], plus = 2) {
  const visibles = noms.slice(0, plus)
  return visibles.join(', ') + (noms.length > plus ? ` … +${noms.length - plus}` : '')
}

/** Les identifiants d'alertes de base contenus dans une clé de cloche. */
function idsAlertesDeClef(key) {
  if (typeof key !== 'string') return []
  if (key.startsWith('alertes_grp_')) {
    // clé : alertes_grp_<gravite>_<id1>_<id2>…
    const reste = key.slice('alertes_grp_'.length)
    const tiret = reste.indexOf('_')
    return tiret > 0 ? reste.slice(tiret + 1).split('_').filter(Boolean) : []
  }
  if (key.startsWith('alerte_')) return [key.slice(7)]
  return []
}

// Même classification que les lignes de la cloche, sans compter les congés,
// plannings ou autres rubriques. Les signaux d'assiduité mènent aux pointages.
// La cloche rassemble des types métiers différents sous une même gravité.
// Classer les types, pas seulement la catégorie artificielle du groupe.
const TYPES_POINTAGE = new Set(['anomalie', 'absent', 'assiduite_signal', 'heures_sup', 'horloge', 'hors_planning', 'hors_zone', 'journee_courte', 'pause_anomalie', 'pointage_anomalie', 'pointage_modifie', 'pointage_supprime', 'retard', 'sans_sortie', 'sortie_anticipee', 'suspect'])
const TYPES_AUTRES = new Set(['demande_conges', 'regles_pays_perimees', 'assiduite_sans_matiere'])
export function typeAlerteInconnu(type) { return !TYPES_POINTAGE.has(type) && !TYPES_AUTRES.has(type) }
export function notificationPointageOuHeures(n) {
  if (n?.key?.startsWith('alertes_grp_')) return Array.isArray(n.typesAlertes) && n.typesAlertes.some(type => TYPES_POINTAGE.has(type))
  return n?.category === 'pointages' || n?.category === 'assiduite'
    || n?.category === 'heures_supplementaires' || n?.path?.split('#')[0] === '/heures-supplementaires'
}

export default function useNotifications(admin, { voyantSeulement = false, domaineVoyant = 'pointages' } = {}) {
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(true)
  const [etatPointages, setEtatPointages] = useState(null)
  const [etatDomaine, setEtatDomaine] = useState(null)
  const [unreadCount, setUnreadCount] = useState(0)
  const [actionCount, setActionCount] = useState(0)

  const intervalRef = useRef(null)
  const titleIntervalRef = useRef(null)
  const abortControllerRef = useRef(null)

  const log = (...args) => {
    if (DEBUG_NOTIFS) console.log('[useNotifications]', ...args)
  }

  // ✅ Stabiliser les paramètres admin avec useMemo
  const adminParams = useMemo(() => ({
    id: admin?.id,
    role: admin?.role,
    enterprise_id: admin?.enterprise_id,
    selectedEnterpriseId: admin?.selectedEnterprise?.id
  }), [
    admin?.id,
    admin?.role,
    admin?.enterprise_id,
    admin?.selectedEnterprise?.id
  ])

  const updateDocumentTitle = useCallback((count, hasHighPrio) => {
    if (count > 0) {
      const prefix = hasHighPrio ? '🔴 ' : '🟠 '
      document.title = `${prefix}(${count}) ${DEFAULT_TITLE}`
    } else {
      document.title = DEFAULT_TITLE
    }
  }, [])

  const startTitleBlink = useCallback((count) => {
    if (titleIntervalRef.current) clearInterval(titleIntervalRef.current)

    let isAlternate = false
    titleIntervalRef.current = setInterval(() => {
      document.title = isAlternate
        ? `🔴 (${count}) ${DEFAULT_TITLE}`
        : `⚠️ Action requise — En-Check`
      isAlternate = !isAlternate
    }, 1500)
  }, [])

  const stopTitleBlink = useCallback(() => {
    if (titleIntervalRef.current) {
      clearInterval(titleIntervalRef.current)
      titleIntervalRef.current = null
    }
  }, [])

  // ✅ getReadKeys doit être stable
  const getReadKeys = useCallback(() => {
    if (!adminParams.id) return {}
    try {
      const stored = localStorage.getItem(`notif_read_${adminParams.id}`)
      return stored ? JSON.parse(stored) : {}
    } catch {
      return {}
    }
  }, [adminParams.id])

  const markAsRead = useCallback((key) => {
    const readKeys = getReadKeys()
    readKeys[key] = Date.now()

    //  Une alerte de pointage lue ici est aussi marquée lue en base — y
    //  compris les alertes contenues dans une ligne agrégée (`alertes_grp_`).
    const idsAlertes = idsAlertesDeClef(key)
    if (key.startsWith('radar_')) {
      supabase.rpc('radar_signal_set_personal_state', { p_signal: key.slice(6), p_action: 'read', p_snoozed_until: null }).then(() => {}, () => {})
    }
    if (idsAlertes.length > 0) {
      supabase.rpc('encheck_alertes_marquer', { p_ids: idsAlertes }).then(() => {}, () => {})
    }

    if (adminParams.id) {
      localStorage.setItem(`notif_read_${adminParams.id}`, JSON.stringify(readKeys))
    }

    setNotifications(prev => {
      const updated = prev.map(n => n.key === key ? { ...n, read: true } : n)
      const newUnreadCount = updated.filter(n => !n.read).length
      //  Marquer « lu » ne résout rien : un conflit `pending` ou une sortie
      //  présumée non validée restent dans le compteur d'action.
      const newActionCount = updated.filter(n => n.actionnable).length
      const hasHighPrio = updated.some(n => n.actionnable && n.priority === 'high')

      setUnreadCount(newUnreadCount)
      setActionCount(newActionCount)

      if (hasHighPrio && newActionCount > 0) {
        startTitleBlink(newActionCount)
      } else {
        stopTitleBlink()
        updateDocumentTitle(newActionCount, false)
      }

      return updated
    })
  }, [adminParams.id, getReadKeys, startTitleBlink, stopTitleBlink, updateDocumentTitle])

  const markAllAsRead = useCallback(() => {
    setNotifications(prev => {
      const readKeys = getReadKeys()

      //  Les alertes de pointage lues ici sont aussi marquées lues en base
      const idsAlertes = prev
        .flatMap(n => idsAlertesDeClef(n.key))
      prev.filter(n => n.radarSignalId).forEach(n => {
        supabase.rpc('radar_signal_set_personal_state', { p_signal: n.radarSignalId, p_action: 'read', p_snoozed_until: null }).then(() => {}, () => {})
      })
      if (idsAlertes.length > 0) {
        supabase.rpc('encheck_alertes_marquer', { p_ids: idsAlertes }).then(() => {}, () => {})
      }
      prev.forEach(n => {
        readKeys[n.key] = Date.now()
      })

      if (adminParams.id) {
        localStorage.setItem(`notif_read_${adminParams.id}`, JSON.stringify(readKeys))
      }

      const newActionCount = prev.filter(n => n.actionnable).length
      const hasHighPrio = prev.some(n => n.actionnable && n.priority === 'high')

      setUnreadCount(0)
      setActionCount(newActionCount)

      if (hasHighPrio && newActionCount > 0) {
        startTitleBlink(newActionCount)
      } else {
        stopTitleBlink()
        updateDocumentTitle(newActionCount, false)
      }

      return prev.map(n => ({ ...n, read: true }))
    })
  }, [adminParams.id, getReadKeys, startTitleBlink, stopTitleBlink, updateDocumentTitle])

  // ✅ fetchNotifications optimisé
  const fetchNotifications = useCallback(async () => {
    if (!adminParams.id) {
      log('⚠️ Admin non défini')
      setLoading(false)
      return
    }

    // Un polling ne doit pas sauter indéfiniment parce que le périmètre est
    // inchangé. Une seule requête active par montage ; une requête annulée par
    // changement de périmètre ne bloque pas la suivante.
    if (abortControllerRef.current && !abortControllerRef.current.signal.aborted) return
    const controller = new AbortController()
    abortControllerRef.current = controller
    const signal = controller.signal

    setLoading(true)
    let sourcesPointageDisponibles = true
    let sourcesDomaineDisponibles = true
    const perimetre = `${adminParams.id}|${adminParams.selectedEnterpriseId || adminParams.enterprise_id || ''}`
    const expiration = voyantSeulement ? window.setTimeout(() => {
      if (signal.aborted) return
      controller.abort()
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null
        setEtatPointages({ perimetre, disponible: false })
        setEtatDomaine({ perimetre, disponible: false })
        setLoading(false)
      }
    }, 15000) : null

    try {
      const isSuperAdmin = adminParams.role === 'super_admin'
      const enterpriseId = adminParams.selectedEnterpriseId || adminParams.enterprise_id

      const today = new Date().toISOString().split('T')[0]
      const startOfDay = `${today}T00:00:00Z`
      const endOfDay = `${today}T23:59:59Z`

      const allNotifs = []

      // ═══ 0. LES ALERTES DU SERVEUR ═══
      //  Elles sont écrites en base à l'instant où l'anomalie se produit — y compris
      //  quand personne n'a l'application ouverte. On les relève, on les met dans la
      //  cloche, et on pousse sur le téléphone celles qui comptent.
      if (!enterpriseId) { sourcesPointageDisponibles = false; sourcesDomaineDisponibles = false }
      // La RPC de la cloche retourne [] même en cas d'accès refusé. Vérifier
      // séparément les droits avant d'interpréter une liste vide comme verte.
      if (voyantSeulement && enterpriseId) {
        const gardes = await Promise.all([
          supabase.rpc('admin_has_access_to_enterprise', { target_enterprise_id: enterpriseId }),
          supabase.rpc('encheck_admin_channel_allowed'),
          supabase.rpc('encheck_mfa_access_allowed'),
          supabase.rpc('encheck_custom_role_id'),
        ])
        if (gardes.some(r => r.error) || gardes.slice(0, 3).some(r => r.data !== true)
          || gardes[3].data !== null) { sourcesPointageDisponibles = false; sourcesDomaineDisponibles = false }
      }
      if (enterpriseId && !signal.aborted) {
        const GRAVITE_PRIORITE = { critique: 'high', attention: 'medium', info: 'low' }
        const GRAVITE_COULEUR  = { critique: '#EF4444', attention: '#F59E0B', info: '#3B82F6' }
        try {
          // Les détecteurs s'exécutent désormais côté serveur; le navigateur ne
          // déclenche plus de fonctions SECURITY DEFINER de production d'alertes.
          // ① les alertes à montrer
          const { data: alertes, error: errAlertes } = await supabase.rpc('encheck_alertes_lister', {
            p_enterprise: enterpriseId,
            p_limite: 50,
          })
          if (errAlertes || !Array.isArray(alertes)) throw errAlertes || new Error('Alertes non disponibles')

          // Photo de profil des salariés concernés, pour la fenêtre explicative (repli : initiales).
          // La RPC ne renvoie que l'identifiant : la photo se lit sur la fiche salarié.
          const idsAlertes = [...new Set(alertes.map(a => a?.employee_id).filter(Boolean))]
          const photosAlertes = new Map()
          if (idsAlertes.length > 0) {
            try {
              const { data: salaries } = await supabase.from('employees').select('id, photo_url').in('id', idsAlertes)
              ;(salaries || []).forEach(s => photosAlertes.set(s.id, s.photo_url || ''))
            } catch (e) { log('Photos alertes indisponibles:', e?.message) }
          }

          // ═══ Signaux d'assiduité — un par personne, détail propre (max 5) ═══
          ;(alertes || []).filter(a => a?.type === 'assiduite_signal' && !a.lu).slice(0, 5)
            .forEach(a => {
              allNotifs.push({
                key: `alerte_${a.id}`,
                type: 'alerte',
                priority: GRAVITE_PRIORITE[a.gravite] || 'low',
                category: 'assiduite',
                actionnable: true,
                title: a.titre,
                subtitle: a.detail || a.employe || 'Signal d\'assiduité',
                photoNom: a.employe || '',
                photoUrl: photosAlertes.get(a.employee_id) || '',
                icon: 'activity',
                color: GRAVITE_COULEUR[a.gravite] || '#3B82F6',
                path: '/pointages',
                timestamp: a.quand,
              })
            })

          // ═══ Alertes classiques — UNE ligne par niveau de gravité ═══
          for (const g of agregerAlertesParGravite(alertes)) {
            const estUrgente = g.gravite === 'critique'
            allNotifs.push({
              key: `alertes_grp_${g.gravite}_${g.ids.sort().join('_')}`,
              type: 'alerte',
              priority: GRAVITE_PRIORITE[g.gravite] || 'low',
              category: 'pointages',
              actionnable: g.gravite !== 'info',
              title: estUrgente
                ? `Urgent — ${g.count} anomalie${g.count > 1 ? 's' : ''} de pointage`
                : `${g.count} anomalie${g.count > 1 ? 's' : ''} de pointage à examiner`,
              subtitle: libelleNoms(g.noms) || 'Ouvrir les pointages pour examiner',
              count: g.count,
              alerteIds: g.ids,
              // Détail de chaque alerte regroupée, pour la fenêtre explicative.
              elements: alertes
                .filter(a => g.ids.includes(a.id))
                .map(a => ({
                  titre: a.titre,
                  employe: a.employe,
                  detail: a.detail,
                  quand: a.quand,
                  photoUrl: photosAlertes.get(a.employee_id) || '',
                })),
              typesAlertes: g.ids.map(id => alertes.find(a => a.id === id)?.type || null),
              icon: 'clock',
              color: GRAVITE_COULEUR[g.gravite] || '#3B82F6',
              path: '/pointages',
              timestamp: g.quand || new Date().toISOString(),
            })
          }
          log('alertes du serveur:', (alertes || []).length, '→', agregerAlertesParGravite(alertes).length, 'ligne(s) agrégée(s)')

        } catch (e) {
          sourcesPointageDisponibles = false
          if (e?.name !== 'AbortError') log('⚠️ alertes serveur indisponibles:', e?.message)
        }
      }

      log('fetchNotifications start', {
        adminId: adminParams.id,
        role: adminParams.role,
        enterpriseId,
      })

      // ═══ 1. CONFLITS ═══
      if (!signal.aborted) {
        try {
          let query = supabase
            .from('attendance_conflicts')
            .select('id, created_at, employees(id, first_name, last_name, photo_url), absences(reason)')
            .eq('status', 'pending')
            .order('created_at', { ascending: false })
            .limit(20)

          if (!isSuperAdmin && enterpriseId) {
            query = query.eq('enterprise_id', enterpriseId)
          } else if (isSuperAdmin && adminParams.selectedEnterpriseId) {
            query = query.eq('enterprise_id', adminParams.selectedEnterpriseId)
          }

          const { data, error } = await query
          if (error || !Array.isArray(data)) throw error || new Error('Conflits indisponibles')

          // ═══ UNE seule ligne, jamais une par conflit ═══
          // Le conflit reste « non résolu » tant qu'il est `pending` en
          // base : le lire ici ne le fait pas disparaître du compteur.
          if ((data || []).length > 0) {
            const noms = (data || [])
              .map(c => `${c.employees?.first_name || ''} ${c.employees?.last_name || ''}`.trim())
              .filter(Boolean)
            // Photo de la ligne seulement si une seule personne est concernée.
            const uniques = new Map((data || []).filter(c => c.employees?.id).map(c => [c.employees.id, c.employees]))
            const unique = uniques.size === 1 ? [...uniques.values()][0] : null
            allNotifs.push({
              key: `conflits_grp_${(data || []).map(c => c.id).sort().join('_')}`,
              photoUrl: unique?.photo_url || '',
              photoNom: unique ? `${unique.first_name || ''} ${unique.last_name || ''}`.trim() : '',
              type: 'conflict',
              priority: 'high',
              category: 'pointages',
              actionnable: true,
              title: `${data.length} conflit${data.length > 1 ? 's' : ''} absence/pointage à résoudre`,
              subtitle: libelleNoms(noms) || 'Pointage effectué pendant une absence déclarée',
              count: data.length,
              // Détail de chaque conflit, pour la fenêtre explicative.
              elements: data.map(c => ({
                employe: `${c.employees?.first_name || ''} ${c.employees?.last_name || ''}`.trim() || 'Employé',
                detail: c.absences?.reason ? `Absence déclarée : ${c.absences.reason}` : 'Absence déclarée',
                quand: c.created_at,
                // Photo du salarié concerné (repli : initiales dans la fenêtre).
                photoUrl: c.employees?.photo_url || '',
              })),
              icon: 'shield',
              color: '#F97316',
              path: '/pointages',
              timestamp: data[0]?.created_at,
            })
          }

          log('conflicts loaded:', (data || []).length)
        } catch (e) {
          sourcesPointageDisponibles = false
          if (e.name !== 'AbortError') {
            log('conflicts skipped:', e?.message)
          }
        }
      }

      // ═══ 2. RETARDS ═══
      if (!signal.aborted) {
        try {
          let employeesQuery = supabase
            .from('employees')
            .select('id, enterprise_id')
            .eq('is_active', true)

          if (!isSuperAdmin && enterpriseId) {
            employeesQuery = employeesQuery.eq('enterprise_id', enterpriseId)
          } else if (isSuperAdmin && adminParams.selectedEnterpriseId) {
            employeesQuery = employeesQuery.eq('enterprise_id', adminParams.selectedEnterpriseId)
          }

          const { data: candidates, error: employeeError } = await employeesQuery
          if (employeeError || !Array.isArray(candidates)) throw employeeError || new Error('Salariés indisponibles')
          const { employees, timezones } =
            await loadNotificationRetardContext(supabase, candidates || [])

          if (employees.length > 0) {
            // Pour un super-admin, le périmètre Retards dépend de la sélection :
            // entreprise choisie, ou toutes si aucune n’est sélectionnée. Ne pas
            // laisser enterprise_id (éventuellement ancien) rétrécir la vue globale.
            const retardEnterpriseId = isSuperAdmin ? adminParams.selectedEnterpriseId : enterpriseId
            const maintenant = new Date()
            let jourCible
            let lignesSql
            let holidaysByEnterprise

            if (retardEnterpriseId) {
              const timezone = timezones[retardEnterpriseId]
              if (!isValidTimezone(timezone)) throw new Error('Fuseau entreprise indisponible')

              // Même journée locale que la page Retards. En UTC, 00:44 à Porto-Novo
              // est encore la veille : utiliser toISOString() ici décale l’alerte.
              jourCible = getPartsLocaux(maintenant, timezone).jourISO
              if (!jourCible) throw new Error('Date locale entreprise indisponible')

              const [holidays, rows] = await Promise.all([
                HolidayService.getHolidaysForRange(retardEnterpriseId, jourCible, jourCible, { strict: true }),
                allRetardRows(
                  supabase
                    .rpc('encheck_retards_plage', {
                      p_enterprise: retardEnterpriseId,
                      p_du: jourCible,
                      p_au: jourCible,
                    })
                    .order('jour')
                    .order('enterprise_id')
                    .order('employe_id'),
                ),
              ])
              lignesSql = rows
              holidaysByEnterprise = {
                [retardEnterpriseId]: HolidayService.buildHolidaySet(holidays.filter((h) => !h.is_worked)),
              }
            } else if (isSuperAdmin) {
              // En vue globale, la page Retards utilise une date commune (sa date
              // initiale est le jour UTC) : il n’existe pas un fuseau unique.
              jourCible = maintenant.toISOString().slice(0, 10)
              const enterpriseIds = [...new Set(employees.map((employee) => employee.enterprise_id).filter(Boolean))]
              if (enterpriseIds.length === 0) throw new Error('Entreprises Retards indisponibles')

              const [holidayEntries, rows] = await Promise.all([
                Promise.all(enterpriseIds.map(async (id) => [
                  id,
                  await HolidayService.getHolidaysForRange(id, jourCible, jourCible, { strict: true }),
                ])),
                allRetardRows(
                  supabase
                    .rpc('encheck_retards_plage', {
                      p_enterprise: null,
                      p_du: jourCible,
                      p_au: jourCible,
                    })
                    .order('jour')
                    .order('enterprise_id')
                    .order('employe_id'),
                ),
              ])
              const enterpriseIdsSet = new Set(enterpriseIds)
              lignesSql = rows.filter((row) => enterpriseIdsSet.has(row.enterprise_id))
              holidaysByEnterprise = Object.fromEntries(holidayEntries.map(([id, holidays]) => [
                id,
                HolidayService.buildHolidaySet(holidays.filter((h) => !h.is_worked)),
              ]))
            } else {
              throw new Error('Entreprise Retards indisponible')
            }

            const result = construireRetards(lignesSql, holidaysByEnterprise)
            const nombreEmployesEnRetard = new Set(result.retards.map((retard) => retard.employee.id)).size

            if (nombreEmployesEnRetard > 0) {
              allNotifs.push({
                key: `retards_${retardEnterpriseId || 'global'}_${jourCible}`,
                type: 'warning',
                priority: 'medium',
                category: 'pointages',
                // Résumé d'un fait déjà accompli — information, pas un élément
                // « non résolu » : ne compte pas dans le compteur d'action.
                actionnable: false,
                title: `${nombreEmployesEnRetard} retard${nombreEmployesEnRetard > 1 ? 's' : ''} aujourd'hui`,
                subtitle: 'Employés avec planning ayant pointé en retard',
                icon: 'alert',
                color: '#EF4444',
                path: '/retards',
                timestamp: maintenant.toISOString(),
              })
            }

            log('retards loaded:', nombreEmployesEnRetard)
          }
        } catch (e) {
          sourcesPointageDisponibles = false
          if (e.name !== 'AbortError') {
            log('retards skipped:', e?.message)
          }
        }
      }

      // ═══ 3. OUBLIS ═══
      if (!signal.aborted) {
        try {
          //  Oublis = sorties PRÉSUMÉES qui attendent un humain. Deux filtres de
          //  plus que la version d'origine, et ils changent le sens du compteur :
          //    · `estimation_validee_le IS NULL`  → une présomption validée n'est
          //      plus une alerte, c'est un pointage comme un autre ;
          //    · `estimation_remplacee_le IS NULL` → si l'employé a badgé sa vraie
          //      sortie entre-temps, l'estimation est conservée en base (pour
          //      mesurer l'erreur) mais ne doit plus être comptée comme un oubli.
          //  Un balayage qui affiche « 3 oublis » alors que 2 ont déjà été corrigés
          //  est un balayage que l'on ignore le lendemain.
          let query = supabase
            .from('attendances')
            .select('id')
            .eq('is_auto_closed', true)
            .is('estimation_validee_le', null)
            .is('estimation_remplacee_le', null)
            .gte('check_time', startOfDay)
            .lte('check_time', endOfDay)

          if (!isSuperAdmin && enterpriseId) {
            query = query.eq('enterprise_id', enterpriseId)
          } else if (isSuperAdmin && adminParams.selectedEnterpriseId) {
            query = query.eq('enterprise_id', adminParams.selectedEnterpriseId)
          }

          const { data, error } = await query
          if (error || !Array.isArray(data)) throw error || new Error('Oublis indisponibles')

          if ((data || []).length > 0) {
            allNotifs.push({
              key: `oublis_${today}`,
              type: 'warning',
              priority: 'medium',
              category: 'pointages',
              actionnable: true, // attend une validation humaine : non résolu
              title: `${data.length} sortie${data.length > 1 ? 's' : ''} présumée${data.length > 1 ? 's' : ''}`,
              //  L'ancien libellé (« auto-fermés à minuit ») était FAUX : la
              //  fermeture dépend de `auto_close_time` entreprise + des seuils, pas
              //  de minuit. Un libellé inexact fait douter de tout le reste.
              subtitle: '⏳ à valider — non comptées dans la paie',
              icon: 'clock',
              color: '#F59E0B',
              path: '/pointages',
              timestamp: new Date().toISOString(),
            })
          }

          log('oublis loaded:', (data || []).length)
        } catch (e) {
          sourcesPointageDisponibles = false
          if (e.name !== 'AbortError') {
            log('oublis skipped:', e?.message)
          }
        }
      }

      // ═══ 4. CONGÉS ═══
      if ((!voyantSeulement || domaineVoyant === 'absences') && !signal.aborted) {
        try {
          let query = supabase
            .from('absences')
            .select('id, created_at, employees(first_name, last_name)')
            .eq('status', 'en_attente')
            .order('created_at', { ascending: false })
            .limit(20)

          if (!isSuperAdmin && enterpriseId) {
            query = query.eq('enterprise_id', enterpriseId)
          } else if (isSuperAdmin && adminParams.selectedEnterpriseId) {
            query = query.eq('enterprise_id', adminParams.selectedEnterpriseId)
          }

          const { data, error } = await query
          if (error || !Array.isArray(data)) throw error || new Error('Congés indisponibles')

          if (data.length > 0) {
            allNotifs.push({
              key: `conges_pending_${today}_${data.length}`,
              type: 'action',
              priority: 'medium',
              category: 'rh',
              actionnable: true, // demande en attente d'une décision : non résolue
              title: `${data.length} demande${data.length > 1 ? 's' : ''} de congé en attente`,
              subtitle:
                libelleNoms(
                  data.map(c => `${c.employees?.first_name || ''} ${c.employees?.last_name || ''}`.trim())
                    .filter(Boolean)
                ) || 'Décider dans les absences',
              icon: 'calendar',
              color: '#8B5CF6',
              path: '/absences',
              timestamp: data[0]?.created_at || new Date().toISOString(),
            })
          }

          log('congés pending loaded:', (data || []).length)
        } catch (e) {
          sourcesDomaineDisponibles = false
          if (e.name !== 'AbortError') {
            log('congés skipped:', e?.message)
          }
        }
      }

      // ═══ 5. SCHEDULE REQUESTS ═══
      if ((!voyantSeulement || domaineVoyant === 'planning') && !signal.aborted) {
        try {
          let query = supabase
            .from('schedule_change_requests')
            .select('id, employee_id, enterprise_id, created_at, status')
            .eq('status', 'pending')
            .order('created_at', { ascending: false })
            .limit(20)

          if (!isSuperAdmin && enterpriseId) {
            query = query.eq('enterprise_id', enterpriseId)
          } else if (isSuperAdmin && adminParams.selectedEnterpriseId) {
            query = query.eq('enterprise_id', adminParams.selectedEnterpriseId)
          }

          const { data: scheduleRequests, error: scheduleError } = await query
          if (scheduleError || !Array.isArray(scheduleRequests)) throw scheduleError || new Error('Demandes indisponibles')

          if ((scheduleRequests || []).length > 0) {
            const employeeIds = [...new Set(scheduleRequests.map(r => r.employee_id).filter(Boolean))]

            let employeesMap = {}
            if (employeeIds.length > 0) {
              const { data: employeesData } = await supabase
                .from('employees')
                .select('id, first_name, last_name')
                .in('id', employeeIds)

              ;(employeesData || []).forEach(emp => {
                employeesMap[emp.id] = emp
              })
            }

            const noms = scheduleRequests
              .map(r => {
                const emp = employeesMap[r.employee_id]
                return `${emp?.first_name || ''} ${emp?.last_name || ''}`.trim()
              })
              .filter(Boolean)

            const requestIdsKey = scheduleRequests
              .map(r => r.id)
              .sort()
              .join('_')

            allNotifs.push({
              key: `schedule_requests_pending_${requestIdsKey}`,
              type: 'action',
              priority: 'high',
              category: 'planning',
              actionnable: true, // demande en attente d'une décision : non résolue
              title: `${scheduleRequests.length} demande${scheduleRequests.length > 1 ? 's' : ''} de modification d'horaires`,
              subtitle: libelleNoms(noms) || 'Des employés souhaitent modifier leur planning',
              icon: 'calendar',
              color: '#6366F1',
              path: '/planning',
              timestamp: scheduleRequests[0]?.created_at || new Date().toISOString(),
            })
          }

          log('schedule requests loaded:', (scheduleRequests || []).length)
        } catch (e) {
          sourcesDomaineDisponibles = false
          if (e.name !== 'AbortError') {
            log('schedule requests skipped:', e?.message)
          }
        }
      }

      // ═══ 6. PROSPECTS / DEVIS (SuperAdmin only) ═══
      if (!voyantSeulement && isSuperAdmin && !signal.aborted) {
        try {
          const sevenDaysAgo = new Date()
          sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7)

          const { data } = await supabase
            .from('prospects')
            .select('id, company_name, updated_at')
            .in('status', ['nouveau', 'contacte', 'en_discussion'])
            .lt('updated_at', sevenDaysAgo.toISOString())
            .order('updated_at', { ascending: true })
            .limit(10)

          if ((data || []).length > 0) {
            allNotifs.push({
              key: `prospects_relance_${data.length}`,
              type: 'info',
              priority: 'low',
              category: 'commercial',
              // Rappel commercial — un autre domaine que la présence : visible,
              // filtrable, mais ne gonfle pas le compteur d'action de la cloche.
              actionnable: false,
              title: `${data.length} prospect${data.length > 1 ? 's' : ''} à relancer`,
              subtitle: data.slice(0, 2).map(p => p.company_name).join(', ') + (data.length > 2 ? '...' : ''),
              icon: 'trending',
              color: '#10B981',
              path: '/prospection',
              timestamp: new Date().toISOString(),
            })
          }

          log('prospects loaded:', (data || []).length)
        } catch (e) {
          if (e.name !== 'AbortError') {
            log('prospects skipped:', e?.message)
          }
        }

        try {
          const fourteenDaysAgo = new Date()
          fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 14)

          const { data } = await supabase
            .from('devis')
            .select('id, numero, updated_at')
            .eq('status', 'envoye')
            .lt('updated_at', fourteenDaysAgo.toISOString())
            .order('updated_at', { ascending: true })
            .limit(10)

          if ((data || []).length > 0) {
            allNotifs.push({
              key: `devis_stale_${data.length}`,
              type: 'info',
              priority: 'low',
              category: 'commercial',
              // Rappel commercial — visible, mais pas dans le compteur d'action.
              actionnable: false,
              title: `${data.length} devis sans réponse depuis 14j+`,
              subtitle: data.slice(0, 2).map(d => d.numero).join(', ') + (data.length > 2 ? '...' : ''),
              icon: 'file',
              color: '#6366F1',
              path: '/prospection?vue=devis',
              timestamp: new Date().toISOString(),
            })
          }

          log('devis loaded:', (data || []).length)
        } catch (e) {
          if (e.name !== 'AbortError') {
            log('devis skipped:', e?.message)
          }
        }
      }

      // Radar est la source backend des alertes centralisées : la cloche et le dashboard
      // consomment ce même flux, sans lancer de détecteur depuis le navigateur.
      if (enterpriseId && !voyantSeulement) {
        try {
          const { data: radar, error: radarError } = await supabase.rpc('radar_signal_feed_for_admin', {
            p_enterprise: enterpriseId, p_limit: 100,
          })
          if (radarError) throw radarError
          const now = Date.now()
          const radarNotifs = (radar || []).filter(r => !r.snoozed_until || new Date(r.snoozed_until).getTime() <= now).map(r => {
            const priority = r.severity === 'critical' ? 'high' : r.severity === 'warning' ? 'medium' : 'low'
            const path = r.family === 'charge' ? '/heures-supplementaires' : r.family === 'rh' ? '/employes' : '/pointages'
            return { key: `radar_${r.id}`, radarSignalId: r.id, type: 'alerte', priority,
              category: r.family === 'rh' ? 'rh' : 'pointages',
              actionnable: true, title: r.title, subtitle: r.detail || r.recommended_action?.label || '',
              icon: r.family === 'rh' ? 'users' : 'activity', color: r.severity === 'critical' ? '#EF4444' : r.severity === 'warning' ? '#F59E0B' : '#3B82F6',
              path, timestamp: r.detected_at, read: Boolean(r.read_at), radar: true,
              employeeId: r.target_type === 'employee' ? r.target_id : null,
              photoNom: r.target_type === 'employee' ? r.title.replace(/^Absence non déclarée : /, '') : '' }
          })
          // Photo du salarié concerné, pour la fenêtre explicative (repli : initiales).
          const idsSalaries = [...new Set(radarNotifs.map(n => n.employeeId).filter(Boolean))]
          if (idsSalaries.length > 0) {
            try {
              const { data: salaries } = await supabase.from('employees').select('id, photo_url').in('id', idsSalaries)
              const photos = new Map((salaries || []).map(s => [s.id, s.photo_url || '']))
              radarNotifs.forEach(n => {
                if (n.employeeId) {
                  n.employePhotoUrl = photos.get(n.employeeId) || ''
                  n.photoUrl = n.employePhotoUrl
                }
              })
            } catch (e) { log('Photos radar indisponibles:', e?.message) }
          }
          allNotifs.push(...radarNotifs)
          // Les alertes urgentes/récentes apparaissent aussi en toast une seule fois par admin.
          emettreToastsRadar(radarNotifs, { adminId: adminParams.id, now, toastFn: toast })
        } catch (e) { log('Radar feed indisponible:', e?.message) }
      }

      // Vérifier si annulé avant de mettre à jour l'état
      if (signal.aborted) {
        log('❌ Fetch annulé')
        return
      }

      const readKeys = getReadKeys()

      const enriched = allNotifs.map(n => ({
        ...n,
        read: Boolean(n.read || readKeys[n.key]),
      }))

      const priorityOrder = { high: 0, medium: 1, low: 2 }
      enriched.sort((a, b) => {
        const pDiff = (priorityOrder[a.priority] ?? 2) - (priorityOrder[b.priority] ?? 2)
        if (pDiff !== 0) return pDiff
        return new Date(b.timestamp) - new Date(a.timestamp)
      })

      const newUnreadCount = enriched.filter(n => !n.read).length
      // LE COMPTEUR DE LA CLOCHE = les éléments NON RÉSOLUS, pas les non lues.
      // Une ligne agrégée reste comptée tant que son objet existe en base
      // (conflit `pending`, sortie présumée non validée, demande en attente,
      // alerte non lue) — la cocher « lu » ne la fait pas disparaître.
      const newActionCount = enriched.filter(n => n.actionnable).length
      const hasHighPrio = enriched.some(n => n.actionnable && n.priority === 'high')

      log('✅ Notifications enrichies:', enriched.length)
      log('newUnreadCount:', newUnreadCount, '· newActionCount:', newActionCount)
      log('hasHighPrio:', hasHighPrio)

      // Les clés peuvent rester identiques alors que le titre, le nombre ou
      // le statut de lecture ont changé entre deux relevés.
      setNotifications(enriched)
      setEtatPointages({ perimetre, disponible: sourcesPointageDisponibles })
      setEtatDomaine({ perimetre, domaine: domaineVoyant, disponible: sourcesDomaineDisponibles })

      setUnreadCount(newUnreadCount)
      setActionCount(newActionCount)

      if (!voyantSeulement) {
        if (hasHighPrio && newActionCount > 0) startTitleBlink(newActionCount)
        else { stopTitleBlink(); updateDocumentTitle(newActionCount, hasHighPrio) }
      }

    } catch (error) {
      if (!signal.aborted) {
        setEtatPointages({ perimetre, disponible: false })
        setEtatDomaine({ perimetre, domaine: domaineVoyant, disponible: false })
      }
      if (error.name !== 'AbortError') {
        console.error('❌ Erreur chargement notifications:', error)
      }
    } finally {
      if (expiration) window.clearTimeout(expiration)
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null
        setLoading(false)
      }
    }
  }, [adminParams, getReadKeys, startTitleBlink, stopTitleBlink, updateDocumentTitle, voyantSeulement, domaineVoyant])

  // ✅ Effect principal - dépendances minimales
  useEffect(() => {
    // Ne pas garder les lignes du périmètre précédent pendant la relève ou
    // après déconnexion.
    setNotifications([])
    setEtatPointages(null)
    setEtatDomaine(null)
    setUnreadCount(0)
    setActionCount(0)
    if (!adminParams.id) {
      setLoading(false)
      log('⚠️ Pas d\'admin, skip')
      return
    }

    fetchNotifications()

    // Polling toutes les 60 secondes
    intervalRef.current = setInterval(fetchNotifications, POLLING_INTERVAL)

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
      }
      if (titleIntervalRef.current) {
        clearInterval(titleIntervalRef.current)
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort()
      }
      if (!voyantSeulement) document.title = DEFAULT_TITLE
    }
  }, [adminParams.id, fetchNotifications, voyantSeulement])

  // ✅ Refresh au retour de l'onglet
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && adminParams.id) {
        fetchNotifications()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [adminParams.id, fetchNotifications])

  useEffect(() => {
    if (!voyantSeulement || !adminParams.id) return undefined
    const actualiser = (event) => {
      if (event.key !== `notif_read_${adminParams.id}`) return
      const lus = getReadKeys()
      setNotifications(prev => prev.map(n => ({ ...n, read: Boolean(lus[n.key]) })))
    }
    window.addEventListener('storage', actualiser)
    return () => window.removeEventListener('storage', actualiser)
  }, [voyantSeulement, adminParams.id, getReadKeys])

  const perimetre = `${adminParams.id || ''}|${adminParams.selectedEnterpriseId || adminParams.enterprise_id || ''}`
  const pointagesNonLus = notifications.filter(n => notificationPointageOuHeures(n) && !n.read).length
  const groupeInconnu = notifications.some(n => !n.read && n.key?.startsWith('alertes_grp_')
    && (!Array.isArray(n.typesAlertes) || n.typesAlertes.some(typeAlerteInconnu)))
  return {
    notifications,
    pointagesDisponibles: etatPointages?.perimetre === perimetre
      ? (etatPointages.disponible && groupeInconnu && pointagesNonLus === 0 ? false : etatPointages.disponible)
      : null,
    sourcesPointageDisponibles: etatPointages?.perimetre === perimetre ? etatPointages.disponible : null,
    domaineDisponible: etatDomaine?.perimetre === perimetre && etatDomaine?.domaine === domaineVoyant ? etatDomaine.disponible : null,
    domaineNonLus: notifications.filter(n => n.path === `/${domaineVoyant}` && !n.read).length,
    pointagesNonLus,
    unreadCount,
    // Le compteur affiché = les éléments NON RÉSOLUS (actionnable), pas les
    // « non lues ». Une ligne reste comptée tant que son objet existe en base.
    actionCount,
    loading,
    markAsRead,
    markAllAsRead,
    refresh: useCallback(() => {
      fetchNotifications()
    }, [fetchNotifications]),
    hasHighPriority: notifications.some(n => n.actionnable && n.priority === 'high'),
  }
}
