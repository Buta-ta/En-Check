import { AlertTriangle } from 'lucide-react'

export function transformerAlertesRadarPourDashboard(notifications = [], { navigate = () => {}, markAsRead = () => {} } = {}) {
  return (notifications || []).filter((n) => n?.radarSignalId).slice(0, 3).map((n) => ({
    key: `dashboard-${n.key}`,
    kind: n.priority === 'high' ? 'missing' : n.priority === 'medium' ? 'late' : 'review',
    icon: AlertTriangle,
    title: n.title,
    description: n.subtitle || 'Ouvrir la page métier pour examiner ce signal.',
    actionLabel: 'Consulter',
    onAction: () => { markAsRead(n.key); navigate(n.path || '/signaux') },
  }))
}
