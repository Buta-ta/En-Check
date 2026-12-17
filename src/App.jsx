import Signaux from './pages/Signaux'
import Documentation from './pages/Documentation'
import AdminMfaRequired from './pages/AdminMfaRequired'
import { redirectForMfaObligation } from './services/adminMfaObligation'
import { adminPasswordChangeRequired } from './services/adminPasswordCheckpoint'
import AdminRecovery from './pages/AdminRecovery'
// src/App.jsx
import { BrowserRouter, Routes, Route, Navigate, useParams } from 'react-router-dom'
import { ThemeProvider } from './contexts/ThemeContext'
import { EntrepriseActiveProvider } from './contexts/EntrepriseActiveContext'
import { Toaster } from 'react-hot-toast'
import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import useAdminMfaCheckpoint from './hooks/useAdminMfaCheckpoint'

// Landing page
import LandingPage from './pages/en-check'

// Admin pages
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import DashboardDesignPreview from './pages/DashboardDesignPreview'
import Employes from './pages/Employes'
import { SidebarProvider } from './hooks/useSidebarRepliee.jsx'
import Employee360 from './pages/Employee360'
import Pointages from './pages/Pointages'
import Entreprises from './pages/Entreprises'
import Rapports from './pages/Rapports'
import AdminAccounts from './pages/AdminAccounts'
import MyAdminAccount from './pages/MyAdminAccount'
import Planning from './pages/Planning'
import Retards from './pages/Retards'
import Pauses from './pages/Pauses'
import MessagesSysteme from './pages/MessagesSysteme'
import Absences from './pages/Absences'
import HeuresSupplementaires from './pages/HeuresSupplementaires'
import Prospection from './pages/Prospection'
import Geopointage from './pages/Geopointage'
// La reconnaissance faciale réunit les enrôlements et leurs réglages :
// une seule page, une seule porte.
import ReconnaissanceFaciale from './pages/ReconnaissanceFaciale'
import AnnoncesAccueil from './pages/AnnoncesAccueil'
import JoursFeries from './pages/JoursFeries'

// Employee pages
import EmployeeLogin from './pages/employee/EmployeeLogin'
import EmployeeDashboard from './pages/employee/EmployeeDashboard'
import EmployeeConges from './pages/employee/EmployeeConges'
import EmployeeHeures from './pages/employee/EmployeeHeures'
import EmployeeHoraires from './pages/employee/EmployeeHoraires'
import EmployeeRoute from './components/EmployeeRoute'
// Le verrou des options payantes : une adresse tapée à la main n'ouvre pas un
// écran que l'entreprise n'a pas acheté.
import VerrouOptions from './components/VerrouOptions'

// Le poste de pointage : l'écran qu'on laisse allumé à l'entrée du site — la
// tablette lit le badge de l'employé et enregistre son arrivée ou son départ.
import PostePointage from './pages/PostePointage'
// La configuration pointeuse réunit les machines ADMS et le poste de
// pointage : un seul écran pour le matériel de l'entrée.
import ConfigurationPointeuse from './pages/ConfigurationPointeuse'
import MonEntreprise from './pages/MonEntreprise'
import ExportSauvegarde from './pages/ExportSauvegarde'
import SocleJuridique from './pages/SocleJuridique'
import Contrats from './pages/Contrats'
import Remunerations from './pages/Remunerations'
import FichesPaie from './pages/FichesPaie'
import EmployeeFichesPaie from './pages/employee/EmployeeFichesPaie'
import ConfigurationFiscale from './pages/ConfigurationFiscale'
import PaieFiscalite from './pages/PaieFiscalite'
import DeclarationSociale from './pages/DeclarationSociale'
import AccidentsTravail from './pages/AccidentsTravail'
import AnalyticsSite from './pages/AnalyticsSite'
import EmployeeTasks from './pages/employee/EmployeeTasks'
import EmployeeInformations from './pages/employee/EmployeeInformations'
import EmployeeAmo from './pages/employee/EmployeeAmo'
import EmployeeHistorique from './pages/employee/EmployeeHistorique'
import EmployeeDocuments from './pages/employee/EmployeeDocuments'
import EmployeeHrDocumentsHub from './pages/EmployeeHrDocumentsHub'
import Predictions from './pages/Predictions'
import AiConnectionTest from './pages/AiConnectionTest'
import AssistantDock from './components/AssistantDock'
import { AssistantSearchProvider } from './components/AssistantSearchAccess'

// La page de démo est disponible en local et sur les déploiements Vercel Preview,
// mais jamais dans le site de production.
const isVercelPreview = import.meta.env.VITE_VERCEL_ENV === 'preview'
const canShowDashboardPreview = import.meta.env.DEV || isVercelPreview

// ═══════════════════════════════════════════════════════════
// 🔐 COMPOSANT DE PROTECTION DES ROUTES ADMIN (VD-14 / Constat V5)
// ═══════════════════════════════════════════════════════════
// POURQUOI : La session Supabase Auth et le rôle serveur font foi.
// Un utilisateur qui modifie `localStorage.getItem('admin')` dans la console
// F12 (ex. en changeant `role: "super_admin"` ou `expiresAt`) est bloqué.
// Un identifiant de tâche dans l'adresse, et rien d'autre : la redirection
// n'a pas d'écran à montrer, elle ne fait que porter l'identifiant jusqu'à
// l'onglet qui sait l'ouvrir.
function RedirectionTache() {
  const { taskId } = useParams()
  const cible = new URLSearchParams({ vue: 'taches', tache: taskId || '' })
  return <Navigate to={`/employes?${cible.toString()}`} replace />
}

function AdminRoute({ children, requireSuperAdmin = false }) {
  const {ensureMfa,challenge}=useAdminMfaCheckpoint()
  const [checking, setChecking] = useState(true)
  const [authorized, setAuthorized] = useState(false)
  const [passwordRequired, setPasswordRequired] = useState(false)

  useEffect(() => {
    let cancelled = false

    const denyAndClean = () => {
      if (cancelled) return
      localStorage.removeItem('admin')
      localStorage.removeItem('last_enterprise_id')
      void supabase.auth.signOut({scope:'local'}).catch(() => {})
      if (!cancelled) {
        setAuthorized(false)
        setChecking(false)
      }
    }

    const checkAuth = async () => {
      try {
        const adminRaw = localStorage.getItem('admin')
        if (!adminRaw) {
          if (!cancelled) {
            setAuthorized(false)
            setChecking(false)
          }
          return
        }

        const admin = JSON.parse(adminRaw)

        // 1. Vérifier l'expiration locale de session
        if (!admin?.id || !admin.expiresAt || Date.now() > admin.expiresAt) {
          denyAndClean()
          return
        }

        // 2. La session Supabase Auth est la seule source de vérité
        const { data: { session }, error: sessionError } = await supabase.auth.getSession()
        if (sessionError || !session?.user) {
          denyAndClean()
          return
        }

        // 3. Empêcher l'usurpation d'identité par modification du localStorage :
        //    l'email de la session Supabase doit correspondre au profil admin stocké.
        if (
          admin.email &&
          session.user.email &&
          admin.email.trim().toLowerCase() !== session.user.email.trim().toLowerCase()
        ) {
          console.warn('[Sécurité VD-14] Incohérence entre session Supabase et profil local.')
          denyAndClean()
          return
        }

        if (cancelled) return
        if (await redirectForMfaObligation()) return
        await ensureMfa()
        if (await adminPasswordChangeRequired()) {
          if (!cancelled) { setPasswordRequired(true); setChecking(false) }
          return
        }
        const { data: serverAdmin, error: roleError } = await supabase.from('admins')
          .select('id, role, is_active').eq('id', admin.id).eq('user_id', session.user.id).maybeSingle()
        if (roleError || !serverAdmin || serverAdmin.is_active !== true || (requireSuperAdmin && serverAdmin.role !== 'super_admin')) {
          denyAndClean(); return
        }

        if (!cancelled) {
          setAuthorized(true)
          setChecking(false)
        }
      } catch {
        denyAndClean()
      }
    }

    checkAuth()
    return () => { cancelled = true }
  }, [requireSuperAdmin,ensureMfa])

  if (challenge) return challenge
  if (passwordRequired) return <Navigate to="/admin/changer-mot-de-passe" replace />

  if (checking) {
    return (
      <div style={{
        minHeight: '100vh',
        background: '#0A0A0F',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
        <div style={{
          width: '40px', height: '40px',
          border: '3px solid rgba(245,158,11,0.2)',
          borderTopColor: '#F59E0B',
          borderRadius: '50%',
          animation: 'spin 0.8s linear infinite',
        }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    )
  }

  if (!authorized) {
    return <Navigate to="/login" replace />
  }

  return <AssistantSearchProvider>{children}<AssistantDock /></AssistantSearchProvider>
}

// ═══════════════════════════════════════════════════════════
// 🔄 LISTENER DE SESSION SUPABASE
// ═══════════════════════════════════════════════════════════
function SessionListener() {
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_OUT' || event === 'TOKEN_REFRESHED') {
        if (!session) {
          // Se reconnecter alors qu'une session existe dans le stockage émet
          // SIGNED_OUT (ancienne session) juste avant SIGNED_IN (nouvelle).
          // Attendre un instant et re-vérifier avant de conclure que la
          // session est perdue : un forçage immédiat vers /login tue sinon
          // le défi MFA en cours (« code demandé puis page renvoyée »).
          await new Promise((resolve) => setTimeout(resolve, 800))
          const { data } = await supabase.auth.getSession()
          if (data?.session) return
          // Session expirée côté Supabase → nettoyer le localStorage
          localStorage.removeItem('admin')
          localStorage.removeItem('last_enterprise_id')
          window.location.href = '/login'
        }
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  return null
}

// ═══════════════════════════════════════════════════════════
// 🚀 APP
// ═══════════════════════════════════════════════════════════
function App() {
  return (
    <ThemeProvider>
      <EntrepriseActiveProvider>
      <SidebarProvider>
      <BrowserRouter>
        <Toaster position="top-center" />
        <SessionListener />
        <VerrouOptions>
        <Routes>
          {canShowDashboardPreview && (
            <Route path="/dashboard-preview" element={<DashboardDesignPreview />} />
          )}

          {/* Le lien Vercel Preview ouvre directement la démo; la production garde l'accueil public. */}
          <Route path="/" element={isVercelPreview ? <DashboardDesignPreview /> : <LandingPage />} />

          {/* ═══ AUTH ═══ */}
          <Route path="/admin/mfa-obligatoire" element={<AdminMfaRequired />} />
          <Route path="/login" element={<Login />} />
          <Route path="/admin/mot-de-passe-oublie" element={<AdminRecovery />} />
          <Route path="/admin/recuperation" element={<AdminRecovery mode="reset" />} />
          <Route path="/admin/changer-mot-de-passe" element={<AdminRecovery mode="reset" />} />
          <Route path="/admin/activation" element={<AdminRecovery mode="invite" />} />


          <Route path="/employee/login" element={<EmployeeLogin />} />

          {/* Le poste de pointage : aucun compte à ouvrir, la tablette se lie à
              l'entreprise une seule fois avec son code, puis elle sert tout le monde. */}
          <Route path="/poste" element={<PostePointage />} />

          {/* ═══ ADMIN ROUTES PROTÉGÉES ═══ */}
          <Route path="/dashboard" element={
            <AdminRoute>
              <Dashboard />
            </AdminRoute>
          } />


          <Route path="/employes" element={
            <AdminRoute>
              <Employes />
            </AdminRoute>
          }>
            <Route path="coffre-rh" element={<EmployeeHrDocumentsHub />} />
          </Route>
          <Route path="/employes/:id" element={
            <AdminRoute>
              <Employee360 />
            </AdminRoute>
          } />
          {/*  ⚖️ ROUGE 3 — LA PAGE CONTRAT UNIQUE.
               ⚠️ Elle ne crée aucune donnée : elle lit la fiche salarié et
                  son profil de paie, et les confronte ensemble à la fiche
                  pays. C'est la première page qui réunit le type, le terme,
                  l'essai et la durée — trois écrans qui ne se parlaient pas.
               ⚠️ La page autonome `/contrat/:id` a été supprimée : le contrat
                  s'ouvre désormais dans un modal depuis la liste `/contrats`
                  ou depuis la fiche employé. */}
          {/*  ⏰ ROUGE 6 — LA LISTE DES ÉCHÉANCES.
               Page dédiée (pluriel), distincte de `/contrat/:id` (singulier,
               inchangée). Liste des contrats de l'entreprise du compte
               connecté, style post-it brut adouci. */}
          <Route path="/contrats" element={
            <AdminRoute>
              <Contrats />
            </AdminRoute>
          } />
          <Route path="/pointages" element={
            <AdminRoute>
              <Pointages casesPartageesInterne={import.meta.env.DEV && import.meta.env.VITE_RECETTE_CASES_PLANNING === 'true' && new URLSearchParams(window.location.search).get('recetteCases') === '1'} />
            </AdminRoute>
          } />
          <Route path="/entreprises" element={
            <AdminRoute requireSuperAdmin>
              <Entreprises />
            </AdminRoute>
          } />
          {/* L'ecran qui manquait : sans lui, une option payante ne pouvait
              etre activee NULLE PART, alors que la regle « les deux » l'exige.
              Reserve au super-admin : c'est une decision commerciale. */}
          <Route path="/abonnements" element={
            <AdminRoute requireSuperAdmin>
              <Navigate to="/entreprises?vue=abonnements" replace />
            </AdminRoute>
          } />
          <Route path="/rapports" element={
            <AdminRoute>
              <Rapports />
            </AdminRoute>
          } />
          <Route path="/admins" element={<AdminRoute requireSuperAdmin><AdminAccounts /></AdminRoute>} />
          <Route path="/admins/gestion-existante" element={<AdminRoute requireSuperAdmin><Navigate to="/admins" replace /></AdminRoute>} />
          <Route path="/mon-compte" element={<AdminRoute><MyAdminAccount /></AdminRoute>} />
          {/* La seule copie qui survit a la disparition du projet Supabase.
              Reservee au super-admin : le fichier contient les empreintes de
              mots de passe, donc il vaut la base entiere. */}
          <Route path="/export-sauvegarde" element={
            <AdminRoute requireSuperAdmin>
              <ExportSauvegarde />
            </AdminRoute>
          } />
          {/* LE SOCLE JURIDIQUE — la loi versionnée, mise à jour sans code.
              ⚠️ Réservé au super-admin, et pas seulement par ce routeur : les
              RPC refusent tout autre rôle (`encheck_est_super_admin`). Une page
              qui ne serait plus gardée ici resterait inutilisable là-bas.
              Round 189 : R1 (le socle) + R2 (cet éditeur). */}
          <Route path="/socle-juridique" element={
            <AdminRoute requireSuperAdmin>
              <SocleJuridique />
            </AdminRoute>
          } />
          <Route path="/planning" element={
            <AdminRoute>
              <Planning casesPartageesInterne={import.meta.env.DEV && import.meta.env.VITE_RECETTE_CASES_PLANNING === 'true' && new URLSearchParams(window.location.search).get('recetteCases') === '1'} />
            </AdminRoute>
          } />
          <Route path="/retards" element={
            <AdminRoute>
              <Retards />
            </AdminRoute>
          } />
          <Route path="/pauses" element={
            <AdminRoute>
              <Pauses />
            </AdminRoute>
          } />
          {/* Les annonces, les push et les courriels ne font plus qu'une page. */}
          <Route path="/system-messages" element={
            <AdminRoute requireSuperAdmin>
              <MessagesSysteme />
            </AdminRoute>
          } />

          <Route path="/test-ia" element={
            <AdminRoute requireSuperAdmin>
              <AiConnectionTest />
            </AdminRoute>
          } />

          <Route path="/push-notifications" element={<Navigate to="/system-messages?vue=push" replace />} />
          <Route path="/absences" element={
            <AdminRoute>
              <Absences />
            </AdminRoute>
          } />
          <Route path="/heures-supplementaires" element={
            <AdminRoute>
              <HeuresSupplementaires />
            </AdminRoute>
          } />
          <Route path="/jours-feries" element={
            <AdminRoute>
              <JoursFeries />
            </AdminRoute>
          } />
          {/* Les fiches de paie vivent dans la coque « Paie & fiscalité » :
              l’ancienne adresse reste utilisable, elle ouvre le bon onglet. */}
          <Route path="/fiches-paie" element={<Navigate to="/paie?onglet=fiches" replace />} />

          {/*  🛡️ ROUND 194 — R1-fin : la page des signaux, en LECTURE SEULE.
               ⚠️ Sans elle, sept détecteurs produisent des signaux que personne
               ne lit — une bouteille à la mer mieux remplie. */}
          <Route path="/signaux" element={
            <AdminRoute>
              <Signaux />
            </AdminRoute>
          } />
          {/*  📚 LA PAGE DE DOCUMENTATION.
               ⚠️ Accessible à tout compte connecté : c'est une explication du
               produit, pas une donnée d'entreprise. La garder derrière un rôle
               obligerait un administrateur à demander la réponse à quelqu'un
               d'autre pour comprendre son propre écran. */}
          <Route path="/documentation" element={
            <AdminRoute>
              <Documentation />
            </AdminRoute>
          } />
          {/* La paie et la fiscalité ne font plus qu'une page.
              L'ancienne route reste vivante pour les liens déjà partagés. */}
          <Route path="/paie" element={
            <AdminRoute>
              <PaieFiscalite />
            </AdminRoute>
          } />
          <Route path="/configuration-fiscale" element={<Navigate to="/paie" replace />} />
          {/* LA DÉCLARATION PÉRIODIQUE — l'imprimé de la caisse.
              ⚠️ L'écran ne connaît aucun pays : il lit la forme dans la fiche.
              Une adresse à part, et non un onglet de la paie, parce qu'elle
              s'adresse aussi à l'employeur qui déclare sans calculer la paie
              ici (les bulletins sont lus, pas saisis). */}
          <Route path="/declaration-sociale" element={
            <AdminRoute>
              <DeclarationSociale />
            </AdminRoute>
          } />
          {/* LE REGISTRE DES ACCIDENTS DU TRAVAIL — le délai court à partir du
              moment où l'employeur APPREND l'accident. Un écran à part de la
              déclaration périodique : l'un est mensuel, l'autre a 48 heures. */}
          <Route path="/accidents-travail" element={
            <AdminRoute>
              <AccidentsTravail />
            </AdminRoute>
          } />
          {/* Le plateau et les zones ne font plus qu'un écran : « Géopointage ».
              Les deux anciennes adresses restent vivantes pour les liens
              déjà partagés — elles ouvrent la page commune. */}
          <Route path="/geopointage" element={
            <AdminRoute>
              <Geopointage />
            </AdminRoute>
          } />
          <Route path="/geofencing" element={<Navigate to="/geopointage" replace />} />
          <Route path="/carte-temps-reel" element={<Navigate to="/geopointage" replace />} />
          <Route path="/reconnaissance-faciale" element={
            <AdminRoute>
              <ReconnaissanceFaciale />
            </AdminRoute>
          } />
          {/* Les deux anciennes adresses ouvrent la page commune : un
              signet ou un lien ancien ne tombe pas dans le vide. */}
          <Route path="/enrollements-faciaux" element={<Navigate to="/reconnaissance-faciale" replace />} />
          <Route path="/config-reco-faciale" element={<Navigate to="/reconnaissance-faciale" replace />} />
          {/* « Mon entreprise » : le client lit ses règles et leur origine.
              Ouvert à tout administrateur ; le choix de l'entreprise reste
              réservé au super-admin, et le serveur revérifie l'accès. */}
          <Route path="/mon-entreprise" element={
            <AdminRoute>
              <MonEntreprise />
            </AdminRoute>
          } />
          <Route path="/configuration-pointeuse" element={
            <AdminRoute>
              <ConfigurationPointeuse />
            </AdminRoute>
          } />
          <Route path="/annonces-accueil" element={
            <AdminRoute requireSuperAdmin>
              <AnnoncesAccueil />
            </AdminRoute>
          } />
          {/* L'ancienne adresse des pointeuses ouvre la page commune.
              `/poste` reste l'écran de la tablette : il n'est pas un écran
              d'administration, et une tablette doit pouvoir l'ouvrir seule. */}
          <Route path="/pointeuses" element={<Navigate to="/configuration-pointeuse" replace />} />
          {/* Le coût salarial a rejoint les rémunérations : l'ancienne adresse
              continue de fonctionner, elle ouvre la vue coût. */}
          <Route
            path="/cout-salarial"
            element={<Navigate to="/remunerations?vue=cout" replace />}
          />
          <Route path="/remunerations" element={
            <AdminRoute>
              <Remunerations />
            </AdminRoute>
          } />

          {/* Anciens favoris du hub : redirection vers le panneau global. */}
          <Route path="/search" element={<Navigate to="/dashboard?assistant=1" replace />} />


          {/* ═══ ROUTES SUPER ADMIN UNIQUEMENT ═══ */}
          <Route path="/prospection" element={
            <AdminRoute requireSuperAdmin>
              <Prospection />
            </AdminRoute>
          } />
          {/* Les devis ont rejoint la prospection : l'ancienne adresse ouvre
              la page commune sur sa vue devis. */}
          <Route path="/devis" element={<Navigate to="/prospection?vue=devis" replace />} />
          {/* Le journal, la carte et les visites ne font plus qu'une page. */}
          <Route path="/analytics" element={
            <AdminRoute requireSuperAdmin>
              <AnalyticsSite />
            </AdminRoute>
          } />
          <Route path="/connexions" element={<Navigate to="/analytics" replace />} />
          <Route path="/connexions-map" element={<Navigate to="/analytics?vue=carte" replace />} />



          {/* ═══ EMPLOYEE ROUTES ═══ */}
          <Route path="/employee/dashboard" element={
            <EmployeeRoute>
              <EmployeeDashboard />
            </EmployeeRoute>
          } />
          <Route path="/employee/conges" element={
            <EmployeeRoute requiredFeature="conges">
              <EmployeeConges />
            </EmployeeRoute>
          } />
          <Route path="/employee/heures" element={
            <EmployeeRoute requiredFeature="heures_supplementaires">
              <EmployeeHeures />
            </EmployeeRoute>
          } />
          <Route path="/employee/horaires" element={
            <EmployeeRoute requiredFeature="planning">
              <EmployeeHoraires />
            </EmployeeRoute>
          } />
          <Route path="/employee/fiches-paie" element={
            <EmployeeRoute requiredFeature="fiches_paie">
              <EmployeeFichesPaie />
            </EmployeeRoute>
          } />

          <Route path="/employee/taches" element={
            <EmployeeRoute requiredFeature="gestion_taches">
              <EmployeeTasks />
            </EmployeeRoute>
          } />

          {/*  👁️ Le registre des informations : le versant employé du devoir
              d'informer (§3.5.g). Toujours ouvert — ce qu'on a dit à quelqu'un
              ne dépend d'aucune option payante. */}
          <Route path="/employee/informations" element={
            <EmployeeRoute>
              <EmployeeInformations />
            </EmployeeRoute>
          } />

          {/* Historique personnel en lecture seule : la RPC déduit la fiche
              depuis la session et ne renvoie qu'une liste blanche de champs. */}
          <Route path="/employee/historique" element={
            <EmployeeRoute>
              <EmployeeHistorique />
            </EmployeeRoute>
          } />

          <Route path="/employee/documents" element={
            <EmployeeRoute>
              <EmployeeDocuments />
            </EmployeeRoute>
          } />

          {/* 🛡️ MA COUVERTURE AMO — toujours ouverte, elle aussi.
              Une assurance dont la part est retenue sur le salaire doit être
              consultable par celui qui la paie. La fonction SQL déduit
              l'employé de la session : aucun identifiant dans l'URL. */}
          <Route path="/employee/amo" element={
            <EmployeeRoute>
              <EmployeeAmo />
            </EmployeeRoute>
          } />

          {/* ═══ ÉQUIPES ET TÂCHES ONT REJOINT L'ANNUAIRE ═══
              Une seule page porte les trois vues : /employes?vue=equipes
              et ?vue=taches. Les anciennes adresses restent valables :
              elles renvoient vers la bonne vue, pour ne casser aucun
              lien déjà envoyé (favoris, messages, raccourcis). */}
          <Route path="/equipes" element={<Navigate to="/employes?vue=equipes" replace />} />
          <Route path="/taches" element={<Navigate to="/employes?vue=taches" replace />} />



          {/* LA PAGE DE DÉTAIL D'UNE TÂCHE N'EST PLUS (22/11) : la fiche se lit
              dans une fenêtre posée sur l'onglet « Tâches ». L'adresse, elle,
              reste vivante — un lien déjà envoyé (message, favori, résultat
              de l'assistant) atterrit sur la vue, la fenêtre ouverte. */}
          <Route path="/taches/:taskId" element={
            <AdminRoute>
              <RedirectionTache />
            </AdminRoute>
          } />

          <Route path="/predictions" element={
            <AdminRoute>
              <Predictions />
            </AdminRoute>
          } />



          {/* ═══ CATCH-ALL → Landing ═══ */}
          <Route path="*" element={<Navigate to="/" replace />} />

        </Routes>
        </VerrouOptions>
      </BrowserRouter>
      </SidebarProvider>
      </EntrepriseActiveProvider>
    </ThemeProvider>
  )
}

export default App