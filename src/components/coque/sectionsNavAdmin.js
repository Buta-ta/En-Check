// Les sections du rail de gauche (SidebarUnique), une seule fois pour toutes
// les pages de la coque admin. Née le 08/11 quand la fiche employé a demandé
// « la sidebar et le rail exactement comme la page employée » : copier le
// tableau de `Employes.jsx` aurait fait deux listes à entretenir — le rail
// de la fiche aurait dérivé du premier bouton oublié. Les deux pages lisent
// donc LA même fabrique ; « exactement comme » veut dire pareil pour toujours,
// pas pareil aujourd'hui.
//
// `moduleActif(champ)` : renvoyé par la page appelante — l'annuaire le calcule
// sur son `entrepriseActive`, la fiche sur l'entreprise de l'employé ouvert.
//
// `libelles` : les noms personnalisés de l'entreprise, `{ '/employes':
// 'Collaborateurs' }`. Appliqués ICI, à la naissance de la liste, et pas dans
// chaque page : une page qui oublierait de les appliquer afficherait l'ancien
// mot dans sa barre, et le client croirait le renommage perdu sur une page sur
// douze. `appliquerLibelles` ne change QUE le mot — ni l'ordre, ni les chemins,
// ni les icônes, ni la visibilité.
//
// ⚠️ LES RUBRIQUES NE SE RENOMMENT PAS (consigne du 28/11 : « on ne modifie
// pas les rubriques seulement les onglets »). Elles sont des catégories du
// produit, communes à tous les clients ; leurs icônes de rail n'ont d'ailleurs
// aucune place pour écrire un nom.
import {
  Bell,
  BookOpen,
  Building2,
  Calendar,
  CalendarDays,
  CalendarOff,
  Clock,
  Coffee,
  Cpu,
  CreditCard,
  FileSignature,
  FileSpreadsheet,
  FileText,
  HardDriveDownload,
  HeartPulse,
  LayoutDashboard,
  MapPin,
  Megaphone,
  Router,
  Scale,
  ScanFace,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Timer,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react'

import { appliquerLibelles } from '../../services/libellesNavigation'
import { MODULE_NAVIGATION_ADMIN } from '../../constants/navigationAdminModules'

export function sectionsNavAdmin({ admin, moduleActif, libelles = {} }) {
  const sections = [
    {
      id: 'accueil',
      label: 'Accueil',
      icon: LayoutDashboard,
      items: [
        { label: 'Vue d’ensemble', icon: LayoutDashboard, path: '/dashboard', show: true },
      ],
    },
    {
      id: 'equipe',
      label: 'Équipe',
      icon: Users,
      items: [
        { label: 'Employés', icon: Users, path: '/employes', show: true },
        //  ⏰ ROUGE 6 — les échéances de contrat ont leur entrée : c'est une
        //  question de RH, pas de paie. Sans entrée, la page n'aurait pas de
        //  porte d'entrée, et une échéance se décide depuis une liste, pas
        //  depuis un bulletin.
        { label: 'Contrats', icon: FileSignature, path: '/contrats', show: true },
        { label: 'Planning', icon: Calendar, path: '/planning', show: moduleActif(MODULE_NAVIGATION_ADMIN.planning) },
        { label: 'Absences', icon: CalendarOff, path: '/absences', show: moduleActif(MODULE_NAVIGATION_ADMIN.conges) },
      ],
    },
    {
      id: 'temps',
      label: 'Temps de travail',
      icon: Clock,
      items: [
        { label: 'Pointages', icon: Clock, path: '/pointages', show: true },
        { label: 'Retards', icon: Timer, path: '/retards', show: moduleActif(MODULE_NAVIGATION_ADMIN.retards) },
        { label: 'Pauses', icon: Coffee, path: '/pauses', show: true },
        { label: 'Jours fériés', icon: CalendarDays, path: '/jours-feries', show: true },
      ],
    },
    {
      id: 'paie',
      label: 'Paie',
      icon: Wallet,
      items: [
        { label: 'Heures supplémentaires', icon: Timer, path: '/heures-supplementaires', show: moduleActif(MODULE_NAVIGATION_ADMIN.heuresSupplementaires) },
        { label: 'Rémunérations', icon: Wallet, path: '/remunerations', show: moduleActif(MODULE_NAVIGATION_ADMIN.remunerations) },
        { label: 'Paie & fiscalité', icon: Shield, path: '/paie', show: moduleActif(MODULE_NAVIGATION_ADMIN.fichesPaie) || moduleActif(MODULE_NAVIGATION_ADMIN.configurationFiscale) },
        //  ⚠️ TOUJOURS VISIBLE, et ce n'est pas un oubli de garde : déclarer
        //     n'est pas vendu par module. C'est une obligation de l'employeur.
        //     Un module coupé n'éteint pas un devoir légal — masquer cet écran
        //     ferait croire que la déclaration n'existe pas.
        { label: 'Déclaration sociale', icon: FileSpreadsheet, path: '/declaration-sociale', show: true },
        //  Le registre des accidents, pour la même raison : c'est une
        //  obligation de l'employeur, pas un module qu'on active.
        { label: 'Accidents du travail', icon: HeartPulse, path: '/accidents-travail', show: true },
      ],
    },
    {
      id: 'rapports',
      label: 'Rapports',
      icon: FileText,
      items: [
        { label: 'Rapports', icon: FileText, path: '/rapports', show: true },
        { label: 'Prédictions', icon: Sparkles, path: '/predictions', show: moduleActif(MODULE_NAVIGATION_ADMIN.predictions) },
      ],
    },
    //  📚 LA DOCUMENTATION COMME LIEU, PAS SEULEMENT COMME RÉPONSE.
    //
    //  ⚠️ ELLE A SA PROPRE RUBRIQUE, ET PAS UN ONGLET DANS « RÉGLAGES ».
    //     Un onglet de réglages se lit « quelque chose à configurer ». La
    //     documentation n'a rien à configurer : elle explique ce que le
    //     produit fait. La ranger là aurait dit le contraire de son rôle.
    //
    //  ⚠️ TOUJOURS VISIBLE, JAMAIS DERRIÈRE UN MODULE.
    //     Une explication qu'on ne peut pas lire sans avoir acheté l'écran
    //     qu'elle explique est une explication qui ne sert à personne. Et un
    //     administrateur d'entreprise doit pouvoir comprendre un constat de
    //     paie même si le module de paie est coupé.
    {
      id: 'aide',
      label: 'Aide',
      icon: BookOpen,
      items: [
        { label: 'Documentation', icon: BookOpen, path: '/documentation', show: true },
      ],
    },
    {
      id: 'reglages',
      label: 'Réglages',
      icon: Settings,
      items: [
        // La porte d'entrée des réglages côté client : ses règles de temps de
        // travail, leur origine et leur historique. Toujours visible — un
        // administrateur doit pouvoir lire ce qui s'applique chez lui.
        { label: 'Mon entreprise', icon: Building2, path: '/mon-entreprise', show: true },
        { label: 'Configuration pointeuse', icon: Router, path: '/configuration-pointeuse', show: moduleActif(MODULE_NAVIGATION_ADMIN.pointeuses) || moduleActif(MODULE_NAVIGATION_ADMIN.postePointage) },
        { label: 'Géopointage', icon: MapPin, path: '/geopointage', show: moduleActif(MODULE_NAVIGATION_ADMIN.carteTempsReel) || moduleActif(MODULE_NAVIGATION_ADMIN.geolocalisation) },
        { label: 'Reconnaissance faciale', icon: ScanFace, path: '/reconnaissance-faciale', show: moduleActif(MODULE_NAVIGATION_ADMIN.reconnaissanceFaciale) },
      ],
    },
    // L'intérieur de la maison ne s'ouvre qu'au super admin.
    ...(admin?.role === 'super_admin' ? [{
      id: 'interne',
      label: 'En-Check interne',
      icon: Cpu,
      items: [
        { label: 'Entreprises', icon: Building2, path: '/entreprises', show: true },
        { label: 'Administrateurs', icon: ShieldCheck, path: '/admins', show: true },
        { label: 'Messages système', icon: Bell, path: '/system-messages', show: true },
        { label: 'Prospection', icon: TrendingUp, path: '/prospection', show: true },
        { label: 'Analytics du site', icon: TrendingUp, path: '/analytics', show: true },
        { label: 'Annonces d’accueil', icon: Megaphone, path: '/annonces-accueil', show: true },
        //  La seule copie qui survit a la disparition du projet Supabase.
        //  Placee ICI et pas ailleurs : le fichier exporte contient les
        //  empreintes de mots de passe, donc il vaut la base entiere. Un
        //  administrateur d'entreprise n'a rien a y faire.
        { label: 'Export de sauvegarde', icon: HardDriveDownload, path: '/export-sauvegarde', show: true },
        //  LE SOCLE JURIDIQUE — la loi versionnée, mise à jour sans code.
        //  Interne pour deux raisons : c'est l'éditeur du produit qui change
        //  la loi (aucun concurrent ne laisse un client le faire), et une
        //  écriture engage la conformité de TOUS les clients du pays.
        { label: 'Socle juridique', icon: Scale, path: '/socle-juridique', show: true },
      ],
    }] : []),
  ]

  //  Seuls les ONGLETS sont touchés : `appliquerLibelles` ne lit que les
  //  `path` des `items`, et une rubrique n'en a jamais.
  return appliquerLibelles(sections, libelles)
}
