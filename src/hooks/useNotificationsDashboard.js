import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import useNotifications from './useNotifications'
import useNotificationsEntreprise from './useNotificationsEntreprise'
import { marquerNotificationLue } from '../services/notificationsEntrepriseService'

const PREFIXE = 'notification-entreprise:'
const PRIORITE = { critique: 'high', attention: 'medium', information: 'low' }
const COULEUR = { critique: 'var(--charte-erreur)', attention: 'var(--charte-alerte)', information: 'var(--charte-texte)' }

// La cloche garde son centre d'action existant et y présente les MÊMES
// notifications personnelles que la page des heures. Elle ne copie pas les
// lectures dans localStorage : seul le serveur peut confirmer leur marquage.
export default function useNotificationsDashboard(admin, { heuresActives = true } = {}) {
  const existantes = useNotifications(admin)
  const entrepriseId = admin?.selectedEnterprise?.id || (admin?.role === 'super_admin' ? null : admin?.enterprise_id) || null
  const [erreurLecture, setErreurLecture] = useState(null)
  const perimetre = `${admin?.id || ''}|${entrepriseId || ''}`
  const perimetreActuel = useRef(perimetre)
  useEffect(() => { perimetreActuel.current = perimetre }, [perimetre])
  const { notifications: notificationsEntreprise, disponible } = useNotificationsEntreprise(heuresActives ? entrepriseId : null, heuresActives ? admin?.id : null)

  const lignesEntreprise = useMemo(() => (
    disponible === true ? notificationsEntreprise.filter((n) => n?.id).map((n) => ({
      key: `${PREFIXE}${n.id}`,
      notificationEntrepriseId: n.id,
      category: 'rh',
      type: 'alerte',
      priority: PRIORITE[n.gravite] || 'low',
      actionnable: n.gravite === 'attention' || n.gravite === 'critique',
      title: n.titre,
      subtitle: n.corps,
      icon: 'clock',
      color: COULEUR[n.gravite] || 'var(--charte-texte)',
      path: '/heures-supplementaires#notifications-heures',
      timestamp: n.creee_le,
      read: false,
    })) : []
  ), [disponible, notificationsEntreprise])

  const notifications = useMemo(() => [...lignesEntreprise, ...existantes.notifications], [lignesEntreprise, existantes.notifications])
  const markAsRead = useCallback((key) => {
    if (typeof key === 'string' && key.startsWith(PREFIXE)) {
      const ligne = lignesEntreprise.find((n) => n.key === key)
      if (!ligne) return Promise.resolve({ ok: false })
      // Le service diffuse un signal uniquement après confirmation de la base.
      // En cas d'échec, la notification reste non lue.
      return marquerNotificationLue({ notificationId: ligne.notificationEntrepriseId })
        .catch(() => ({ ok: false }))
        .then((resultat) => {
          if (perimetreActuel.current === perimetre) setErreurLecture(resultat.ok ? null : { perimetre })
          return resultat
        })
    }
    return existantes.markAsRead(key)
  }, [existantes.markAsRead, lignesEntreprise, perimetre])
  const markAllAsRead = useCallback(() => {
    existantes.markAllAsRead()
    return Promise.all(lignesEntreprise.map((n) => (
      marquerNotificationLue({ notificationId: n.notificationEntrepriseId }).catch(() => ({ ok: false }))
    ))).then((resultats) => {
      if (perimetreActuel.current === perimetre) setErreurLecture(resultats.some((r) => !r.ok) ? { perimetre } : null)
      return resultats
    })
  }, [existantes.markAllAsRead, lignesEntreprise, perimetre])

  const etatNotificationsHeures = !heuresActives ? null : !entrepriseId ? 'hors_perimetre'
    : disponible === true ? 'disponible'
      : disponible === false ? 'indisponible' : 'chargement'

  return {
    ...existantes,
    notifications,
    unreadCount: existantes.unreadCount + lignesEntreprise.length,
    actionCount: existantes.actionCount + lignesEntreprise.filter((n) => n.actionnable).length,
    hasHighPriority: existantes.hasHighPriority || lignesEntreprise.some((n) => n.actionnable && n.priority === 'high'),
    etatNotificationsHeures,
    erreurLectureNotificationsHeures: heuresActives && erreurLecture?.perimetre === perimetre,
    markAsRead,
    markAllAsRead,
  }
}
