// ═══════════════════════════════════════════════════════════
// LA CLOCHE — chaque notification porte l'icône de sa page
//
// Refonte : plus un seul style en ligne, plus une seule couleur
// sombre en dur. Le panneau suit le thème de la page, et le
// médaillon d'une notification reprend l'icône de la barre
// latérale : une sortie manquante montre l'horloge de Pointages,
// une demande de congé le calendrier d'Absences. La puce nomme la
// page pour qu'on sache où le clic mène avant de cliquer.
// ═══════════════════════════════════════════════════════════

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { explicationNotification, initialesEmploye } from '../lib/explicationNotification'
import {
  AlertTriangle, Bell, Building2, CalendarDays, CalendarOff, Check,
  CheckCheck, ChevronRight, Clock, Coffee, FileText, MapPin, Megaphone,
  ScanFace, ShieldCheck, Sparkles, Timer, TrendingUp, Users, Wallet, X,
} from 'lucide-react'
import './NotificationBell.css'

// La page visée par une notification, avec SON icône et SON nom.
const PAGES = {
  '/dashboard': { libelle: 'Vue d’ensemble', Icone: Bell },
  '/pointages': { libelle: 'Pointages', Icone: Clock },
  '/retards': { libelle: 'Retards', Icone: Timer },
  '/pauses': { libelle: 'Pauses', Icone: Coffee },
  '/absences': { libelle: 'Absences', Icone: CalendarOff },
  '/planning': { libelle: 'Planning', Icone: CalendarDays },
  '/employes': { libelle: 'Équipe', Icone: Users },
  '/jours-feries': { libelle: 'Jours fériés', Icone: CalendarDays },
  '/heures-supplementaires': { libelle: 'Heures supplémentaires', Icone: Clock },
  '/rapports': { libelle: 'Rapports', Icone: FileText },
  '/paie': { libelle: 'Paie & fiscalité', Icone: ShieldCheck },
  '/remunerations': { libelle: 'Rémunérations', Icone: Wallet },
  '/prospection': { libelle: 'Prospection', Icone: TrendingUp },
  '/entreprises': { libelle: 'Entreprises', Icone: Building2 },
  '/admins': { libelle: 'Administrateurs', Icone: ShieldCheck },
  '/system-messages': { libelle: 'Messages système', Icone: Megaphone },
  '/analytics': { libelle: 'Analytics du site', Icone: TrendingUp },
  '/geopointage': { libelle: 'Géopointage', Icone: MapPin },
  '/reconnaissance-faciale': { libelle: 'Reconnaissance faciale', Icone: ScanFace },
  '/predictions': { libelle: 'Prédictions', Icone: Sparkles },
  '/configuration-pointeuse': { libelle: 'Configuration pointeuse', Icone: ScanFace },
}

// Les anciennes notifications ne portent qu'une clé d'icône : on la garde
// comme secours, mais la page reste la source de vérité.
const ICONES_DE_SECOURS = {
  shield: ShieldCheck,
  alert: AlertTriangle,
  clock: Clock,
  calendar: CalendarDays,
  calendarOff: CalendarOff,
  trending: TrendingUp,
  file: FileText,
  scan: ScanFace,
  megaphone: Megaphone,
}

const CATEGORIES = {
  all: 'Tout',
  pointages: 'Pointages',
  planning: 'Planning',
  rh: 'RH',
  system: 'Système',
}

function instantPresent() {
  return Date.now()
}

function cheminSeul(chemin) {
  return String(chemin || '').split('?')[0].split('#')[0]
}

/** La page d'une notification : son nom, son icône, sa teinte. */
function pageDeNotification(notification) {
  const chemin = cheminSeul(notification?.path)
  const page = PAGES[chemin]
  return {
    chemin: page ? chemin : null,
    libelle: page?.libelle || null,
    Icone: page?.Icone || ICONES_DE_SECOURS[notification?.icon] || Bell,
  }
}

const LIMITE_AFFICHAGE = 30

function tempsEcoule(horodatage) {
  if (!horodatage) return ''
  const date = new Date(horodatage)
  const minutes = Math.floor((instantPresent() - date.getTime()) / 60000)
  if (minutes < 1) return 'à l’instant'
  if (minutes < 60) return `il y a ${minutes} min`
  const heures = Math.floor(minutes / 60)
  if (heures < 24) return `il y a ${heures} h`
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })
}

/**
 * Le centre de notifications : onglets, éléments, détail d'un signal.
 * Partagé entre la cloche (panneau) et la carte « Notifications » de l'accueil :
 * une seule liste, mêmes filtres, mêmes compteurs, mêmes actions.
 */
export function ListeNotifications({
  notifications = [],
  actionCount = 0,
  markAsRead,
  onNavigate,
  onFermer,
  variante = 'panneau',
}) {
  const [categorieActive, setCategorieActive] = useState('all')
  const [detailOuvert, setDetailOuvert] = useState(false)
  const [selection, setSelection] = useState(null)
  const navigate = useNavigate()

  const filtrees = categorieActive === 'all'
    ? notifications
    : notifications.filter((notification) => notification.category === categorieActive)

  // Les pastilles des onglets comptent les éléments NON RÉSOLUS par
  // catégorie — un objet « lu » mais toujours `pending` en base compte
  // encore, c'est lui le signal utile.
  const compteurs = notifications.reduce((accumulateur, notification) => {
    if (notification.actionnable) {
      accumulateur[notification.category] = (accumulateur[notification.category] || 0) + 1
    }
    return accumulateur
  }, {})

  const ouvrirNotification = (notification) => {
    if (markAsRead) markAsRead(notification.key)
    // Chaque annonce s'explique d'abord ; la page n'est ouverte qu'à la demande.
    setSelection(notification)
    setDetailOuvert(true)
  }

  const quitterLeDetailVers = (notification) => {
    setDetailOuvert(false)
    if (!notification?.path) return
    if (onFermer) onFermer()
    if (onNavigate) onNavigate()
    navigate(notification.path)
  }

  return (
    <div className={`cloche-corps cloche-corps--${variante}`}>
      <div className="cloche-onglets">
        {Object.entries(CATEGORIES).map(([cle, libelle]) => {
          const nombre = cle === 'all' ? actionCount : (compteurs[cle] || 0)
          return (
            <button
              key={cle}
              type="button"
              className={`cloche-onglet${categorieActive === cle ? ' est-actif' : ''}`}
              aria-pressed={categorieActive === cle}
              onClick={() => setCategorieActive(cle)}
            >
              {libelle}
              {nombre > 0 && <span className="cloche-onglet-nombre">{nombre}</span>}
            </button>
          )
        })}
      </div>

      <div className="cloche-liste">
        {filtrees.length === 0 ? (
          <div className="cloche-vide">
            <span className="cloche-vide-icone" aria-hidden="true"><Check size={24} /></span>
            <p>Aucune notification</p>
            <span>{categorieActive === 'all' ? 'Tout est en ordre.' : 'Dans cette catégorie.'}</span>
          </div>
        ) : (
          <>
            {filtrees.slice(0, LIMITE_AFFICHAGE).map((notification) => {
              const { libelle, Icone } = pageDeNotification(notification)
              return (
                <button
                  key={notification.key}
                  type="button"
                  className={`cloche-item${notification.read ? '' : ' est-non-lue'}`}
                  style={{ '--notif-teinte': notification.color || '#c1743c' }}
                  onClick={() => ouvrirNotification(notification)}
                >
                  {/* Le ×N est accroché à l'icône, pas au titre : il dit combien d'éléments sont regroupés. */}
                  <span className="cloche-item-medaillon">
                    {notification.photoNom ? (
                      notification.photoUrl ? (
                        <img className="cloche-item-photo" src={notification.photoUrl} alt={`Photo de ${notification.photoNom}`} />
                      ) : (
                        <span className="cloche-item-photo cloche-item-initiales" aria-hidden="true">{initialesEmploye(notification.photoNom)}</span>
                      )
                    ) : (
                      <Icone size={18} aria-hidden="true" />
                    )}
                    {notification.count > 1 && (
                      <span className="cloche-item-compteur" aria-label={`${notification.count} éléments regroupés`}>
                        ×{notification.count}
                      </span>
                    )}
                  </span>
                  <span className="cloche-item-corps">
                    <span className="cloche-item-titre">{notification.title}</span>
                    <span className="cloche-item-texte">{notification.subtitle}</span>
                    <span className="cloche-item-pied">
                      {libelle && (
                        <span className="cloche-page">
                          <span className="cloche-page-point" aria-hidden="true" />
                          {libelle}
                        </span>
                      )}
                      <span className="cloche-item-temps">{tempsEcoule(notification.timestamp)}</span>
                    </span>
                  </span>
                  <ChevronRight size={15} className="cloche-item-chevron" aria-hidden="true" />
                </button>
              )
            })}
            {filtrees.length > LIMITE_AFFICHAGE && (
              <p className="cloche-liste-plafond">
                + {filtrees.length - LIMITE_AFFICHAGE} autre{filtrees.length - LIMITE_AFFICHAGE > 1 ? 's' : ''} dans la page liée
              </p>
            )}
          </>
        )}
      </div>

      <footer className="cloche-pied">
        {filtrees.length > 0
          ? `${filtrees.length} ligne${filtrees.length > 1 ? 's' : ''} · ${actionCount} à traiter`
          : 'Aucune notification'}
        {notifications.length > 0 ? ' · actualisation auto' : ''}
      </footer>

      {detailOuvert && selection && createPortal(
        <div
          className="cloche-voile"
          onMouseDown={(evenement) => { if (evenement.target === evenement.currentTarget) setDetailOuvert(false) }}
        >
          <div className="cloche-fenetre" role="dialog" aria-modal="true" aria-labelledby="cloche-detail-titre">
            <header className="cloche-fenetre-tete">
              <span className="cloche-fenetre-pastille">
                {(() => { const { Icone, libelle } = pageDeNotification(selection); return <><Icone size={14} aria-hidden="true" />{libelle && <span>{libelle}</span>}</> })()}
              </span>
              <button type="button" className="cloche-fermer" onClick={() => setDetailOuvert(false)} aria-label="Fermer le détail">
                <X size={15} aria-hidden="true" />
              </button>
            </header>
            <div className="cloche-fenetre-corps">
              {(() => {
                const explication = explicationNotification(selection)
                return (
                  <>
                    <h2 id="cloche-detail-titre">{explication.titre}</h2>
                    <p className="cloche-fenetre-meta">
                      {explication.quandAnnonce ? `Signalé le ${explication.quandAnnonce}` : ''}
                      {' · '}{tempsEcoule(selection.timestamp)}
                    </p>
                    <section className="cloche-explication">
                      <h3>Ce qui s’est passé</h3>
                      <p>{explication.quoi || 'Aucun détail supplémentaire.'}</p>
                    </section>
                    <section className="cloche-explication">
                      <h3>Pourquoi c’est signalé</h3>
                      <p>{explication.pourquoi}</p>
                    </section>
                    <section className="cloche-explication">
                      <h3>Personnes ou journées concernées</h3>
                      {explication.listeDisponible ? (
                        <ul className="cloche-explication-liste">
                          {explication.elements.map((element, index) => (
                            <li key={index} className="cloche-explication-ligne">
                              {element.photoUrl ? (
                                <img className="cloche-explication-photo" src={element.photoUrl} alt={`Photo de ${element.employe || 'l’employé'}`} />
                              ) : (
                                <span className="cloche-explication-photo cloche-explication-initiales" aria-hidden="true">
                                  {initialesEmploye(element.employe)}
                                </span>
                              )}
                              <span className="cloche-explication-texte">
                                <strong>{element.employe || 'Employé'}</strong>
                                {element.detail && <span>{element.detail}</span>}
                                {element.quand && <span className="cloche-explication-quand">{element.quand}</span>}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="cloche-explication-vide">
                          La liste détaillée n’est pas disponible ici. Ouvrez la page indiquée pour la voir.
                        </p>
                      )}
                    </section>
                  </>
                )
              })()}
            </div>
            <footer className="cloche-fenetre-pied">
              {selection.path && (
                <button type="button" className="cloche-bouton-plein" onClick={() => quitterLeDetailVers(selection)}>
                  Ouvrir la page
                </button>
              )}
              <button type="button" className="cloche-bouton-creux" onClick={() => setDetailOuvert(false)}>
                Fermer
              </button>
            </footer>
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}

export default function NotificationBell({
  notifications = [],
  unreadCount = 0,
  // Le compteur de la pastille = les éléments NON RÉSOLUS (actionnable).
  // Les « non lues » restent visibles dans l'en-tête du panneau.
  actionCount = 0,
  hasHighPriority = false,
  markAsRead,
  markAllAsRead,
  onNavigate,
}) {
  const [ouvert, setOuvert] = useState(false)
  const panneauRef = useRef(null)
  const clocheRef = useRef(null)
  const [position, setPosition] = useState(null)

  //  Le panneau est rendu hors de la barre (portail sur <body>) : la barre a
  //  un débordement masqué qui le coupait. On le cale sous la cloche.
  useLayoutEffect(() => {
    if (!ouvert) return undefined
    const placer = () => {
      const rect = clocheRef.current?.getBoundingClientRect()
      if (!rect) return
      if (window.innerWidth <= 520) { setPosition(null); return }
      setPosition({ top: rect.bottom + 10, right: Math.max(13, window.innerWidth - rect.right) })
    }
    placer()
    window.addEventListener('resize', placer)
    window.addEventListener('scroll', placer, true)
    return () => {
      window.removeEventListener('resize', placer)
      window.removeEventListener('scroll', placer, true)
    }
  }, [ouvert])

  // L'urgence suit les éléments NON RÉSOLUS, pas les simples non-lues.
  const urgente = hasHighPriority || actionCount >= 3

  useEffect(() => {
    if (!ouvert) return undefined
    const surClic = (evenement) => {
      // Le détail d'un signal est une fenêtre à part : cliquer dedans ne ferme pas le panneau.
      if (evenement.target instanceof Element && evenement.target.closest('.cloche-voile')) return
      if (panneauRef.current && !panneauRef.current.contains(evenement.target)
        && clocheRef.current && !clocheRef.current.contains(evenement.target)) {
        setOuvert(false)
      }
    }
    const surTouche = (evenement) => { if (evenement.key === 'Escape') setOuvert(false) }
    document.addEventListener('mousedown', surClic)
    document.addEventListener('keydown', surTouche)
    return () => {
      document.removeEventListener('mousedown', surClic)
      document.removeEventListener('keydown', surTouche)
    }
  }, [ouvert])

  return (
    <div className="notification-bell">
      <button
        ref={clocheRef}
        type="button"
        className={`cloche-bouton${ouvert ? ' est-ouvert' : ''}${actionCount > 0 ? ' a-des-non-lues' : ''}${urgente ? ' est-urgente' : ''}`}
        aria-label={actionCount > 0 ? `À traiter, ${actionCount} élément${actionCount > 1 ? 's' : ''} non résolu${actionCount > 1 ? 's' : ''}` : 'Notifications'}
        aria-expanded={ouvert}
        aria-haspopup="dialog"
        onClick={() => setOuvert((valeur) => !valeur)}
      >
        <Bell size={20} aria-hidden="true" />
        {/* La pastille compte les éléments NON RÉSOLUS, pas les non lues. */}
        {actionCount > 0 && (
          <span className={`cloche-pastille${urgente ? ' est-urgente' : ''}`} aria-hidden="true">
            {actionCount > 99 ? '99+' : actionCount}
          </span>
        )}
      </button>

      {ouvert && createPortal(
        <div className="cloche-panneau" ref={panneauRef} role="dialog" aria-label="Notifications" style={position ? { top: position.top, right: position.right } : undefined}>
          <header className="cloche-tete">
            <span className="cloche-tete-icone" aria-hidden="true"><Bell size={17} /></span>
            <div className="cloche-tete-texte">
              <h2>Notifications</h2>
              <p>
                {actionCount > 0
                  ? `${actionCount} à traiter`
                  : unreadCount > 0
                    ? `${unreadCount} non lue${unreadCount > 1 ? 's' : ''} — rien à traiter`
                    : 'Tout est traité'}
              </p>
            </div>
            <div className="cloche-tete-actions">
              {unreadCount > 0 && markAllAsRead && (
                <button type="button" className="cloche-tout-lu" onClick={markAllAsRead}>
                  <CheckCheck size={13} aria-hidden="true" />
                  <span>Tout lire</span>
                </button>
              )}
              <button type="button" className="cloche-fermer" onClick={() => setOuvert(false)} aria-label="Fermer les notifications">
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          </header>
          <ListeNotifications
            notifications={notifications}
            actionCount={actionCount}
            markAsRead={markAsRead}
            onNavigate={onNavigate}
            onFermer={() => setOuvert(false)}
          />
        </div>,
        document.body
      )}
    </div>
  )
}
