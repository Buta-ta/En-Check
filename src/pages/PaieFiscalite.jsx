import AssistantSearchSlot from '../components/AssistantSearchSlot'
import PaieWalletLoader from '../components/PaieWalletLoader'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ChevronDown, ClipboardCheck, Users, ShieldCheck, FileText, Landmark, Settings, Globe2, Gift, Upload, Percent, SlidersHorizontal, Eye, BookOpen } from 'lucide-react'
import EnCheckSearchTrigger from '../components/EnCheckSearchTrigger'
import PastilleEntreprise from '../components/paie/PastilleEntreprise'
import DrapeauPays from '../components/paie/DrapeauPays'
import { supabase } from '../lib/supabase'
import { useTheme } from '../contexts/ThemeContext'
import PageCulturalBand from '../components/PageCulturalBand'
import CoqueAdmin from '../components/coque/CoqueAdmin'
import SidebarUnique from '../components/SidebarUnique'
import { sectionsNavAdmin } from '../components/coque/sectionsNavAdmin'
import { CHAMPS_MODULES_NAVIGATION_ADMIN } from '../constants/navigationAdminModules'
import PaieEntreprises from '../components/PaieEntreprises'
import PaieGroupes from '../components/PaieGroupes'
import PaieDashboard from '../components/paie/PaieDashboard'
import ConfigurationFiscale from './ConfigurationFiscale'
import FichesPaie from './FichesPaie'
import './PaieAfroTech.css'
import './PaieWorkspace.css'

export const PAIE_SECTIONS = [
  { id: 'bulletins', label: 'Bulletins', icon: FileText, tabs: [['preparation', 'Préparation'], ['profiles', 'Profils salariés'], ['amo', 'Couverture AMO'], ['amo-declaration', 'Déclaration AMO'], ['registre', 'Registre du personnel'], ['allowances', 'Primes & retenues'], ['imports', 'Import variables'], ['preview', 'Fiches calculées']] },
  { id: 'fiscal', label: 'Fiscalité', icon: Landmark, tabs: [['pays', 'Vue d’ensemble'], ['contributions', 'Cotisations'], ['taxes', 'Barème'], ['rules', 'Règles fiscales'], ['simulation', 'Simulation']] },
  { id: 'settings', label: 'Paramètres', icon: Settings, tabs: [['settings', 'Moteur & bulletin']] },
]
const LEGACY = { moteur: 'settings', apercu: 'pays', profils: 'profiles', primes: 'allowances', fiches: 'preview' }
const TAB_ICONS = { preparation: ClipboardCheck, profiles: Users, amo: ShieldCheck, 'amo-declaration': FileText, registre: BookOpen, allowances: Gift, imports: Upload, preview: FileText, pays: Globe2, contributions: Landmark, taxes: Percent, rules: SlidersHorizontal, simulation: Eye, settings: Settings }
export function paieAccess(enterprise, superAdmin) {
  return { fiscal: superAdmin || enterprise?.module_config_fiscale === true, bulletins: superAdmin || enterprise?.module_fiches_paie === true }
}

export default function PaieFiscalite() {
  const navigate = useNavigate()
  /*  Le thème n'est plus dans le bandeau (27/11) : il vit dans le rail, une
      seule fois pour toute l'application. La page ne fait que le LIRE, pour
      son `data-theme`, et le PASSER au rail qui l'affiche. */
  const { darkMode, toggleTheme } = useTheme()
  const [params, setParams] = useSearchParams()
  const [context, setContext] = useState(null)
  const [enterpriseId, setEnterpriseId] = useState(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [bulletinsBusy, setBulletinsBusy] = useState(false)
  const [fiscalBusy, setFiscalBusy] = useState(false)
  /*  LA ZONE DE CENTRAGE DES FENÊTRES — la mesure qui écrasait les modales
      ─────────────────────────────────────────────────────────────────────
      Une capture du 02/12 montre « Vérifier et calculer » réduit à une BANDE
      de quelques pixels. La faute est ici, pas dans la fenêtre.

      `.pw-fixe` ne colle QU'EN HAUT (`position: sticky; top: 0`) : il occupe
      le haut de l'écran, et le reste de l'écran est du contenu, pas de la
      barre. Or je mesurais :

          bas = hauteurEcran − basDeLaBarre

      c'est-à-dire TOUT l'écran sous la barre. Sur 900 px de haut avec 168 px
      de barre : `bas = 732`, donc

          max-height = 900 − (168 + 732 + 32) = −32 px

      Une hauteur négative : le navigateur la ramène à zéro, la fenêtre ne
      garde que sa bordure et son ombre. C'est exactement la bande rayée de
      la capture.

      La correction tient en une phrase : la barre ne prend que sa hauteur.
      On ne publie donc QUE `haut`, et `bas` vaut 0 — il n'y a rien en bas.
      Le voile se centre dans `[basDeLaBarre, hauteurEcran]` et la fenêtre
      garde sa hauteur pleine.

      Ce que ça change à l'écran : plus rien ne peut rendre la place
      NÉGATIVE. Si la mesure n'a pas lieu (SSR, jsdom), haut = 0 : centrage
      plein écran, le comportement d'avant. */
  const barre = useRef(null)
  const [zone, setZone] = useState({ haut: 0, bas: 0 })
  useEffect(() => {
    const noeud = barre.current
    if (!noeud || typeof ResizeObserver === 'undefined') return undefined
    const mesurer = () => {
      const r = noeud.getBoundingClientRect()
      /*  `haut` : jusqu'où la barre descend dans l'écran. `bas` : RIEN. La
          barre est collée en haut ; il n'y a aucune zone réservée en bas.
          Ne jamais y remettre `hauteurEcran − r.bottom` : c'est cette
          valeur-là qui a écrasé la fenêtre. */
      setZone({ haut: Math.max(0, Math.round(Math.min(r.bottom, window.innerHeight || 0))), bas: 0 })
    }
    mesurer()
    const observateur = new ResizeObserver(mesurer)
    observateur.observe(noeud)
    window.addEventListener('resize', mesurer)
    return () => { observateur.disconnect(); window.removeEventListener('resize', mesurer) }
  }, [context])

  const busy = bulletinsBusy || fiscalBusy
  const [rubriqueOpen, setRubriqueOpen] = useState(false)
  const [fiscalRevision, setFiscalRevision] = useState(0)

  /*  ═══ LE CLIC QUI NE MENAIT NULLE PART (08/12) ═══

      « quand je clique sur rubrique ça ne mène nulle part ». Deux fautes,
      deux corrections.

      ① LA FERMETURE AVAIT LIEU AVANT LE CLIC. L'écouteur écoutait `mousedown`
         au niveau du document et fermait sans regarder où : au moment où le
         doigt se levait sur une rubrique, le menu était DÉJÀ démonté et le
         `click` tombait dans le vide. On écoute maintenant `pointerdown`, et
         l'on ignore tout ce qui se passe DANS le champ ou son menu — c'est la
         même garde que la liste déroulante native.
      ② LE MENU N'ÉTAIT PAS SOUS SON CHAMP. Il était frère du bouton, dans le
         pied : son repère était le pied entier. Il vit maintenant dans
         `.pw-rubrique-champ`, une enveloppe `position: relative` autour du
         bouton — donc sous lui, à toutes les largeurs. */
  const champRubrique = useRef(null)
  useEffect(() => {
    if (!rubriqueOpen) return undefined
    const fermer = (e) => {
      if (champRubrique.current?.contains(e.target)) return
      setRubriqueOpen(false)
    }
    document.addEventListener('pointerdown', fermer)
    return () => document.removeEventListener('pointerdown', fermer)
  }, [rubriqueOpen])

  /*  ÉCHAP REFERME LE MENU — un menu déroulant qui ne s'échappe pas au clavier
      est un piège. Le focus revient au bouton, d'où l'on vient. */
  useEffect(() => {
    if (!rubriqueOpen) return undefined
    const surTouche = (e) => {
      if (e.key !== 'Escape') return
      setRubriqueOpen(false)
      champRubrique.current?.querySelector('button')?.focus()
    }
    document.addEventListener('keydown', surTouche)
    return () => document.removeEventListener('keydown', surTouche)
  }, [rubriqueOpen])
  const [visited, setVisited] = useState({})
  const requested = LEGACY[params.get('onglet')] || params.get('onglet') || 'preparation'
  const enterprise = context?.enterprises.find(e => e.id === enterpriseId)
  const access = paieAccess(enterprise, context?.admin.role === 'super_admin')
  const visible = PAIE_SECTIONS.filter(s => access[s.id === 'settings' ? 'bulletins' : s.id])
  const section = visible.find(s => s.tabs.some(([id]) => id === requested)) || visible[0]
const tab = section?.tabs.some(([id]) => id === requested) ? requested : section?.tabs[0][0]
const fiscal = section?.id === 'fiscal'
const RubriqueIcon = TAB_ICONS[tab] || FileText

  useEffect(() => {
    let cancelled = false
    async function load() {
      setError('')
      try {
        const admin = JSON.parse(localStorage.getItem('admin') || 'null')
        if (!admin) { navigate('/login'); return }
        const { data, error: failure } = await supabase.from('enterprises')
          /*  `logo_url` n'est pas décoratif : c'est lui que la bande
              d'entreprise du rail affiche en pastille. Sans lui, la barre
              retombe sur l'initiale — la leçon du 26/11 sur la page Pauses,
              où la barre montrait des lettres au lieu des logos. */
          /*  `groupe_id` sert à l'écran « Groupes de sociétés » : sans lui, il
              ne saurait pas quelles sociétés sont déjà rattachées et proposerait
              un rattachement déjà fait (que la base refuserait). */
          .select([
            'id', 'name', 'country_code', 'currency', 'timezone', 'groupe_id', 'logo_url',
            ...CHAMPS_MODULES_NAVIGATION_ADMIN,
          ].join(', '))
          .eq('is_active', true).order('name')
        if (failure) throw failure
        // Server RLS remains the authority; the local membership list only narrows the selector.
        const allowed = new Set([admin.enterprise_id, ...(admin.entreprises || []).map(e => e.id)])
        const enterprises = admin.role === 'super_admin' ? data : data.filter(e => allowed.has(e.id))
        if (!enterprises.length) throw new Error('Aucune entreprise accessible.')
        if (cancelled) return
        const preferred = admin.selectedEnterprise?.id || admin.enterprise_id
        setContext({ admin, enterprises })
        setEnterpriseId(current => enterprises.some(e => e.id === current) ? current : enterprises.find(e => e.id === preferred)?.id || enterprises[0].id)
      } catch (err) { if (!cancelled) setError(err.message || 'Chargement impossible.') }
    }
    load()
    return () => { cancelled = true }
  }, [navigate, retry])

  useEffect(() => {
    if (!section || !enterpriseId) return
    setVisited(v => ({ ...v, [`${enterpriseId}:${fiscal ? 'fiscal' : 'bulletins'}`]: true }))
  }, [section, fiscal, enterpriseId])

  function go(next) { setParams({ onglet: next }) }
  function changeEnterprise(id) {
    if (id === enterpriseId || busy) return
    if (!window.confirm('Changer d’entreprise ? Les saisies non enregistrées et les résultats de cette session seront abandonnés.')) return
    setVisited({})
    setEnterpriseId(id)
    const updated = { ...context.admin, selectedEnterprise: context.enterprises.find(e => e.id === id) }
    localStorage.setItem('admin', JSON.stringify(updated))
    localStorage.setItem(`last_enterprise_id_${context.admin.id}`, id)
  }

  /*  Le retour et l'entreprise partagent la même garde : quitter la paie ou
      changer d'entreprise abandonne les saisies en cours, il faut le dire
      avant, pas après. */
  const confirmerSortie = () => {
    if (window.confirm('Quitter la paie ? Les saisies non enregistrées seront abandonnées.')) navigate('/dashboard')
  }

  /*  LA BARRE DE LA PAGE — le même rail que les autres pages de la coque.
      Sa demande du 27/11 : « ramène aussi la sidebar + son rail avec les
      images profil des entreprises affichées ». Les entreprises viennent de
      la MÊME lecture que le reste de la page, `logo_url` compris, donc les
      pastilles du rail montrent les logos et non des initiales. */
  const sectionsNav = context
    ? sectionsNavAdmin({
        admin: context.admin,
        moduleActif: (champ) => context.admin.role === 'super_admin'
          || Boolean(enterprise?.[champ]),
      })
    : []
  /*  OÙ L'ON EST DANS LA SECTION, ET CE QUI SUIT. Deux valeurs, calculées une
      fois : le rang de la rubrique ouverte, et le libellé de la suivante (ou
      rien, si l'on est à la dernière). */
  const rang = section ? section.tabs.findIndex(([id]) => id === tab) + 1 : 0
  const suivante = section && rang < section.tabs.length ? section.tabs[rang][1] : ''

  /*  LES MODULES ACTIFS, EN MOTS. `access` est déjà calculé plus haut : on ne
      relit rien, on écrit ce qu'il dit. */
  const modulesActifs = access.bulletins && access.fiscal
    ? 'Paie et fiscalité'
    : access.fiscal
      ? 'Fiscalité seule'
      : access.bulletins
        ? 'Paie seule'
        : 'Aucun module'

  const nomAdmin =
    `${context?.admin?.first_name || ''} ${context?.admin?.last_name || ''}`.trim()
    || context?.admin?.name || context?.admin?.email || 'Administrateur'

  /*  ═══ CE QUI DÉFILE, ET CE QUI NE DÉFILE PAS (27/11) ═══

      « Je ne veux pas que ce bloc bouge quand je scrolle, mais que tout le
      reste puisse glisser sous lui. »

      D'où deux étages, et pas un seul :

        · `.pw-fixe` porte le cadre bogolan, les onglets et les médaillons.
          Il est COLLANT (`position: sticky; top: 0`) dans la colonne de la
          coque : il reste à l'écran pendant que le reste passe dessous.

        · `.pw-defile` porte tout ce qui doit glisser — les erreurs, l'attente,
          les volets de saisie et le pied de page.

      L'ordre du DOM est celui de l'écran : ce qui est fixe vient d'abord, ce
      qui défile ensuite. Le défilement reste celui de la PAGE, pas d'un
      carcan interne : la barre collante n'a donc rien à mesurer, et le
      bouton « retour » du navigateur continue de rendre le geste attendu.

      ⚠️ Le cadre et les barres ont un fond OPAQUE. Sans lui, le contenu qui
      passe dessous se verrait à travers le bogolan. */

  return <CoqueAdmin
    sidebar={context ? (
      <SidebarUnique
            admin={context.admin}
            sections={sectionsNav}
        nomAdmin={nomAdmin}
        initialeAdmin={(context.admin?.first_name || nomAdmin || 'A').charAt(0).toUpperCase()}
        darkMode={darkMode}
        surTheme={toggleTheme}
        surDeconnexion={() => {
          localStorage.removeItem('admin')
          localStorage.removeItem('last_enterprise_id')
          navigate('/login')
        }}
        entreprises={context.enterprises}
        entrepriseActive={enterprise || null}
        surEntreprise={(e) => {
          const id = typeof e === 'string' ? e : e?.id || null
          if (id) changeEnterprise(id)
        }}
      />
    ) : null}
  >
  <div className="paie-page paie-workspace" data-theme={darkMode ? 'dark' : 'light'}>
      {/*  ═══ LES INTERCALAIRES, PUIS LA FEUILLE (maquette B, 08/12) ═══

        Le fondateur a choisi la seconde des deux planches :
        `docs/captures/maquette-paie-haut-B-intercalaires.png`. Ce bloc est
        cette image, mesure pour mesure :

          · les trois sections quittent la feuille et deviennent des
            INTERCALAIRES posés sur le cadre — l'actif entre dedans (il est
            plus haut, son contour est d'encre, son pied est la feuille) ;
          · le premier étage porte le retour, la marque, le titre et son
            trait de feutre, puis le pays/devise et l'entreprise à droite ;
          · la bande de colle de 14 px sépare les deux étages ;
          · le pied porte la rubrique et, en mots, ce que le bloc fait.

        Rien n'est retiré : les trois sections, le sélecteur Rubrique, le
        retour, l'entreprise et le pays sont là — seulement rangés autrement.
        Le bloc reste COLLANT : ce sont les intercalaires qui portent le
        `position: sticky`, le cadre étant leur enfant. */}
    <div className="pw-fixe" ref={barre} style={{ '--pw-zone-haut': `${zone.haut}px`, '--pw-zone-bas': `${zone.bas}px` }}>
      {visible.length > 0 && (
      <nav className="pw-tabs" aria-label="Paie et fiscalité">
        {visible.map((s) => {
          const Icon = s.icon
          return (
            <button
              key={s.id}
              type="button"
              aria-current={section?.id === s.id ? 'page' : undefined}
              onClick={() => go(s.tabs[0][0])}
            >
              <Icon size={13} aria-hidden="true" />
              {s.label}
            </button>
          )
        })}
      </nav>
      )}

      <div className="pw-cadre">
        <PageCulturalBand pathname="/paie" placement="cadre" />
        <div className="pw-planche">
          <header className="pw-bandeau">
            <button
              type="button"
              className="pw-retour"
              onClick={confirmerSortie}
              title="Retour au tableau de bord"
              aria-label="Retour au tableau de bord"
            >
              <ArrowLeft size={17} aria-hidden="true" />
            </button>

            <span className="pw-marque">
              <EnCheckSearchTrigger size={44} />
            </span>

            <div className="pw-bandeau-titre">
              <h1>Paie &amp; Fiscalité</h1>
              {/*  Le double feutre du titre : une passe d'argile, une passe
                  d'encre. Deux pseudo-éléments, zéro flou. */}
              {/*  Le sous-titre a quitté le bloc (08/12) : « enlève 4 entreprises,
                  on n'a pas besoin de savoir ça ». Il disait deux fois la même
                  chose — l'entreprise est déjà dans la pastille, à droite — et le
                  compte d'entreprises ne sert à personne sur un écran de paie. */}
              <span className="pw-feutre" aria-hidden="true" />
            </div>

            {context && (
              <div className="pw-bandeau-droite">
                <div className="pw-bandeau-pays" aria-label="Pays fiscal et devise">
                  <span className="pw-bandeau-pays-drapeau" aria-hidden="true">
                    <DrapeauPays code={enterprise?.country_code} />
                  </span>
                  <span className="pw-bandeau-pays-val">
                    {enterprise?.country_code || 'Non défini'}
                    <span aria-hidden="true"> / </span>
                    {enterprise?.currency || 'Non définie'}
                  </span>
                </div>

                <div className="pw-bandeau-entreprise">
                  <span className="pw-bandeau-entreprise-logo" aria-hidden="true">
                    <PastilleEntreprise entreprise={enterprise} taille={24} />
                  </span>
                  <span className="pw-bandeau-entreprise-corps">
                    <span className="pw-eyebrow">Entreprise</span>
                    <strong>{enterprise?.name || 'Aucune'}</strong>
                  </span>
                  <ChevronDown size={13} aria-hidden="true" className="pw-bandeau-entreprise-chevron" />
                </div>
              </div>
            )}
          </header>

          {/*  la bande de colle de 14 px — le pli de la feuille, entre les
              deux étages. En pseudo-élément de `.pw-bandeau` (::after). */}

          <div className="pw-rubrique">
            {section && (
              <>
                <span className="pw-rubrique-etiquette" aria-hidden="true">Rubrique<br />du bloc</span>

                {/*  ⚠️ L'ENVELOPPE N'EST PAS DÉCORATIVE : c'est elle qui donne au
                    menu son repère. Sans elle, il se posait sous le PIED — donc
                    hors du bloc. */}
                <div className="pw-rubrique-champ" ref={champRubrique}>
                  <button
                    type="button"
                    className="pw-rubrique-badge pw-rubrique-badge-tampon"
                    aria-label={`Rubrique : ${section.tabs.find(([id]) => id === tab)?.[1] || ''}`}
                    aria-haspopup="listbox"
                    aria-expanded={rubriqueOpen}
                    onClick={(e) => { e.stopPropagation(); setRubriqueOpen(!rubriqueOpen) }}
                  >
                    <span className="pw-rubrique-icone" aria-hidden="true"><RubriqueIcon size={16} /></span>
                    <span className="pw-rubrique-corps">
                      <span className="pw-rubrique-section">{section.label}</span>
                      <span className="pw-rubrique-label">{section.tabs.find(([id]) => id === tab)?.[1] || ''}</span>
                    </span>
                    <ChevronDown size={14} aria-hidden="true" />
                  </button>

                  {rubriqueOpen && (
                    <div className="pw-rubrique-menu" role="listbox" aria-label="Rubriques de la section" onClick={(e) => e.stopPropagation()}>
                      {section.tabs.map(([id, label]) => {
                        const ItemIcon = TAB_ICONS[id] || FileText
                        return (
                          <button
                            key={id}
                            type="button"
                            role="option"
                            aria-selected={id === tab}
                            className={`pw-rubrique-menu-item${id === tab ? ' pw-rubrique-menu-item--active' : ''}`}
                            onClick={() => { go(id); setRubriqueOpen(false) }}
                          >
                            <span className="pw-rubrique-icone" aria-hidden="true"><ItemIcon size={16} /></span>
                            <span className="pw-rubrique-menu-label">{label}</span>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/*  L'ÉTAPE — 08/12 : « propose des textes utiles et dynamiques ».
                    « 7 rubriques · les 7 restent à un clic » disait un compte et
                    une évidence. On dit maintenant OÙ L'ON EST et CE QUI SUIT,
                    et l'on ajoute l'avancement de la section. Les trois nombres
                    sont vrais pour les trois sections (7, 5 et 1 rubrique) et le
                    mot « Étape » ne s'accorde jamais. */}
                <span className="pw-rubrique-etape">
                  <strong>Étape {rang} sur {section.tabs.length}</strong>
                  <span>{suivante ? `puis ${suivante}` : 'dernière rubrique de la section'}</span>
                  <span className="pw-rubrique-jauge" aria-hidden="true">
                    <i style={{ width: `${Math.round((rang / section.tabs.length) * 100)}%` }} />
                  </span>
                </span>

                {/*  À DROITE DU PIED : les modules réellement ouverts pour cette
                    entreprise, en MOTS, puis leur tampon. « Le bloc reste collé
                    au défilement » parlait au développeur, pas au comptable ; et
                    ce que l'écran a d'utile à dire ici, c'est ce qu'on a acheté
                    et ce qu'on n'a pas. Une seule source : `access`, déjà lu pour
                    décider des sections. */}
                <div className="pw-fixe-etat">
                  <span className="pw-fixe-etat-mot">Modules actifs</span>
                  <span className="pw-badge-fige" title="Modules ouverts pour cette entreprise">
                    <i aria-hidden="true" />{modulesActifs}
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>

    <div className="pw-defile">
      <AssistantSearchSlot />
      {error ? <div className="pw-error" role="alert">{error}<button className="paie-btn" onClick={() => setRetry(n => n + 1)}>Réessayer</button></div>
      : !context ? <PaieWalletLoader label="Chargement de votre espace Paie & Fiscalité…"/>
      : !section ? <p className="pw-loading">Les modules Paie et Fiscalité ne sont pas activés pour cette entreprise.</p>
      : <>
        <main className="pw-main" key={enterpriseId}>
          {/* Keep both editors mounted across tabs: drafts and the chosen period survive navigation.
              A new enterprise gets a fresh keyed subtree; stale responses cannot paint into it. */}
          {access.bulletins && (visited[`${enterpriseId}:bulletins`] || !fiscal) && <div hidden={fiscal}>
            {/*  Vue par défaut : tableau de bord de complétude (zéro saisie).
                 Les onglets de gestion détaillée (profils, primes, retenues…)
                 restent accessibles via FichesPaie. */}
            {tab === 'preparation' ? (
              <PaieDashboard enterpriseId={enterpriseId} enterprise={enterprise} onNavigate={go} onFiscalNavigate={access.fiscal ? go : undefined} />
            ) : (
              <FichesPaie integre entrepriseIdForce={enterpriseId} zoneHaute={zone.haut} zoneBasse={zone.bas} ongletExterne={tab} onOngletChange={go} onBusyChange={setBulletinsBusy}/>
            )}
          </div>}
          {access.fiscal && (visited[`${enterpriseId}:fiscal`] || fiscal) && <div hidden={!fiscal}>
            {context.admin.role === 'super_admin' && fiscal && tab === 'pays' && <PaieEntreprises entreprises={context.enterprises} entrepriseCouranteId={enterpriseId} darkMode={darkMode} onCopieEffectuee={() => setFiscalRevision(n => n + 1)}/>}
            {fiscal && tab === 'pays' && (context.enterprises || []).length > 1 && <PaieGroupes entreprises={context.enterprises} entrepriseCouranteId={enterpriseId} darkMode={darkMode} onChange={() => setRetry(n => n + 1)}/>}
            <ConfigurationFiscale refreshVersion={fiscalRevision} integre entrepriseIdForce={enterpriseId} ongletExterne={tab === 'simulation' ? 'preview' : fiscal ? tab : 'pays'} onContextChange={() => setRetry(n => n + 1)} onBusyChange={setFiscalBusy}/>
          </div>}
        </main>
      </>}
        <footer className="pw-footer"><div className="pw-bogolan pw-bogolan-bottom" aria-hidden="true"/><p>En-Check · Gestion des équipes</p></footer>
      </div>
    </div>
  </CoqueAdmin>
}
