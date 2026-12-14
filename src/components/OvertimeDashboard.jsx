import EmployeeProfilePhoto from './EmployeeProfilePhoto'
import PageCulturalBand from './PageCulturalBand'
import { OvertimeLoadingScreen } from './OvertimeExperience'
import { useState, useRef, useEffect } from 'react'
import {
  Clock,
  Users,
  Timer,
  Search,
  SearchX,
  CalendarClock,
  Inbox,
  ChevronLeft,
  ChevronRight,
  Settings,
} from 'lucide-react'
import { useState as useStateModale } from 'react'
import ModaleCalculHeuresSup, { BoutonCalcul } from './ModaleCalculHeuresSup'
import ModaleDecompteHebdo, { BoutonDecompteHebdo } from './ModaleDecompteHebdo'
import LigneJourHeuresSup, { BandeSemaine } from './LigneJourHeuresSup'
import { Balance } from './MarqueurDroit'
import { Horloge } from './MarqueurCalcul'
import ModaleCalculJour from './ModaleCalculJour'
import { overtimeEmployees, overtimeChart } from '../utils/overtimePresentation'
import { reglesPays, DOMAINE_HS } from '../lib/conformiteTempsTravail'
import { baremeHebdomadaire, controlerSemaines } from '../lib/decompteHebdomadaire'
import { cumulSemaineParJour } from '../lib/cumulSemaineParJour'
import { formaterDureeComplete } from '../utils/timezoneUtils'

const duration = (seconds) => formaterDureeComplete(seconds || 0)

/*  ⚠️ DEUX FORMATS, DEUX USAGES — et les confondre ferait mentir l'écran.
      `duration` reçoit des SECONDES (la table journalière en produit).
      `heuresEtMinutes` reçoit des HEURES décimales (le constat hebdomadaire
      en rend : 12,467 h). Passer 12,467 à `duration` afficherait « 12sec ». */
const heuresEtMinutes = (heures) => {
  const total = Math.round((Number(heures) || 0) * 60)
  if (total <= 0) return '0 h'
  const h = Math.floor(total / 60)
  const m = total % 60
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`
}

/*  Un lundi `AAAA-MM-JJ` est une ÉTIQUETTE de calendrier, pas un instant :
      `new Date('2026-12-07')` la lit en UTC, et l'afficher dans le fuseau du
      navigateur peut reculer d'un jour. On formate donc en UTC, en clair. */
const formaterDateCourte = (iso) => {
  if (typeof iso !== 'string' || iso.length < 10) return '—'
  const [annee, mois, jour] = iso.slice(0, 10).split('-')
  return `${jour}/${mois}/${annee}`
}

/*  Le tiroir ne connaît plus le thème : il ne PEUT pas le connaître. Sa feuille
    est la feuille de la page, qui lit les jetons de la maison, et `[data-theme]`
    les retourne déjà à la racine. Le prop `darkMode` était le deuxième circuit —
    celui par lequel `.ot-dark` survivait. */
export function OvertimeRulesDrawer({ children, onClose, busy }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    const trigger = document.activeElement
    dialog.showModal()
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
      dialog.close()
      if (trigger?.isConnected) trigger.focus()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className="ot-page ot-drawer"
      aria-label="Règles de calcul des heures supplémentaires"
      /*  ═══ UN CLIC DANS LE VIDE REFERME LE TIROIR (13/12/2026) ═══
          Demande du fondateur : « je veux que le modal se ferme si je clique
          dans le vide ». Vécu : il fallait viser la croix ou « Annuler »,
          sinon la planche restait ouverte sur un formulaire qu'on avait fini
          de lire.

          ⚠️ POURQUOI `onClick` SUR LE `<dialog>` ET PAS SUR LE VOILE : le
             `::backdrop` d'une modale n'est pas un élément du DOM, on ne peut
             pas l'écouter. En revanche un clic sur le voile ATTERRIT sur le
             `<dialog>` lui-même — le corps, lui, est un enfant. « La cible est
             le dialogue » veut donc dire « on a cliqué dehors », et c'est
             exactement le test ci-dessous.

          ⚠️ ON NE FERME PAS PENDANT UNE ÉCRITURE (`busy`) : un enregistrement
             en vol qui voit sa fenêtre disparaître laisse la personne sans le
             `Enregistré` qu'elle attend. Le clic est alors ignoré, et le
             formulaire reste là — c'est le seul moment où fermer serait
             perdre quelque chose.

          ⚠️ LE CLIC DANS LE TIROIR NE REMONTE PAS JUSQU'ICI : le corps et le
             pied sont des enfants, leur `e.target` n'est jamais le `<dialog>`.
             Aucun `stopPropagation` n'est nécessaire — en ajouter un sur chaque
             étage ferait exactement le contraire, en masquant les clics sur le
             fond du corps. */
      onClick={(e) => {
        if (busy) return
        if (e.target === ref.current) onClose()
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Tab') return
        const items = [
          ...ref.current.querySelectorAll(
            'button:not(:disabled), input:not(:disabled), select:not(:disabled), summary, [tabindex="0"]',
          ),
        ].filter((item) => item.getClientRects().length > 0)
        const first = items[0]
        const last = items.at(-1)
        if (!first) {
          e.preventDefault()
          return
        }
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onClose()
      }}
    >
      {/*  ═══ LE TIROIR PORTE LE BOGOLAN DE LA MAISON ═══
          Demande du 13/12/2026, capture à l'appui : le bandeau plat qui ouvre
          les réglages détonnait. Le motif est FORCÉ ici et seulement ici : la
          page garde son aso-oke, le tiroir prend la toile de la maison.
          ⚠️ LE 14/12, CE MOTIF N'ÉTAIT TOUJOURS PAS LE BON — et c'était mon
             erreur, pas celle du fichier : le fondateur avait envoyé une image,
             je l'avais nommée « bogolan » et posée. Mais le bogolan de la
             maison, celui que portent Paie, Contrat, Absences et Références,
             est `paie-bogolan-haut.webp` / `paie-bogolan-bas.webp`. Un nom de
             fichier n'est pas une charte : les rayures bleues que j'avais
             posées juraient avec le reste du produit.
          ⚠️ Et l'échelle compte autant que le dessin : à 28 px, une tuile de
             ce fichier ne fait que 566 px pour un tiroir de 760 — le raccord se
             voit. À 76 px (sa hauteur d'origine), elle en fait 1 536 : une
             seule tuile, aucun raccord, et le pied à 32 px suit la même échelle.
             Le motif `bogolan` sait déjà faire ça : on lui passe la main. */}
      <PageCulturalBand pathname="/heures-supplementaires" placement="top" motif="bogolan" />
      {children}
      <PageCulturalBand pathname="/heures-supplementaires" placement="bottom" motif="bogolan" />
    </dialog>
  )
}

export default function OvertimeDashboard({
  rows,
  dates,
  mode,
  setMode,
  selectedDate,
  setDate,
  loading,
  error,
  retry,
  enterprises,
  enterpriseId,
  setEnterprise,
  isSuperAdmin,
  canEdit,
  onSettings,
}) {
  const [search, setSearch] = useState('')

  //  ⚖️ ROUND 176 — L'ÉCRAN LIT ENFIN LA FICHE PAYS.
  //
  //  ⚠️ CE QUI ÉTAIT FAUX : ce tableau de bord parlait de taux sans jamais
  //     dire de QUEL pays ils venaient. Une entreprise béninoise y lisait
  //     « 25 % / 50 % » — les valeurs par défaut du produit — comme si
  //     c'étaient les siennes.
  //
  //  ⚠️ `enterprises` est déjà passé par la page : pas de requête de plus.
  //     Le pays vient de l'entreprise sélectionnée, pas d'une constante.
  const paysCourant = enterprises?.find((e) => e.id === enterpriseId)?.country_code || null
  const baremePays = paysCourant
    ? baremeHebdomadaire(reglesPays(paysCourant, DOMAINE_HS))
    : null
  /*  UN AVIS, PAS UN MESSAGE D'ERREUR. Deux boutons de cet écran savaient déjà
        se rendre indisponibles (`disabled`) et c'est exactement ce que le
        fondateur a signalé le 27/11 : « les boutons Exporter CSV et Règles de
        calcul ne sont pas fonctionnels ». Ils l'étaient : le clic était avalé
        sans un mot. Un bouton inerte n'apprend rien ; ici il reste VIVANT et il
        répond — le motif est écrit, la raison aussi, et le focus part vers la
        commande qui débloque. Le `disabled` ne garde que sa justification
        légitime : ce qui est en train d'arriver (chargement, erreur réseau). */
  const [avis, setAvis] = useState(null)
  /*  ⚠️ DEUX MODALES, UN SEUL ÉTAT : on n'en ouvre qu'une à la fois. Deux
      booléens permettraient de les empiler, et deux voiles superposés sont
      une chose qu'on ne sait plus fermer au clavier. */
  const [modale, setModale] = useStateModale(null)
  /*  ⚠️ LE JOUR OUVERT, à part de `modale` : c'est la même fenêtre pour
      cinquante journées. Un état par jour serait cinquante booléens.
      Il porte aussi LA VUE : l'horloge ⏱️ ouvre le calcul, la balance ⚖️
      ouvre le droit. Deux signes, deux contenus — un seul état suffit. */
  const [jourOuvert, setJourOuvert] = useStateModale(null)
  const selecteur = (id) => document.getElementById(id)
  const viser = (id) => {
    selecteur(id)?.focus()
  }
  /*  l'avis meurt avec la situation qui l'a fait naître : changer de période,
        d'entreprise ou de vue le rend faux, donc il part. */
  useEffect(() => setAvis(null), [enterpriseId, selectedDate, mode])
  const regles = () => {
    /*  Le refus ne vaut que là où le sélecteur existe : un admin d'une seule
        entreprise n'a jamais « Toutes » à déselectionner — son entreprise est
        collée à son compte. Le refuser là serait envoyer un clic vers un champ
        que l'écran ne montre pas. */
    if (enterpriseId === 'all' && isSuperAdmin) {
      setAvis({
        motif: 'Une entreprise à la fois',
        raison:
          'Les seuils et les taux s’enregistrent par entreprise : choisissez-en une, puis rouvrez ces réglages.',
      })
      viser('ot-filtre-entreprise')
      return
    }
    setAvis(null)
    onSettings()
  }
  const employees = overtimeEmployees(rows)

  /*  🚧 ROUND 186 — « CE JOUR-LÀ, DANS SA SEMAINE ».
      ⚠️ Le tableau du dessous liste des JOURNÉES. Une journée de 16 h 53 y
         paraissait porter « 8 h 53 d'heures sup » alors que la semaine entière
         n'en paie que 2 h 27. Le chiffre n'était pas faux au jour près : il
         était faux comme réponse à la question qu'on se pose devant un
         bulletin. Chaque journée porte donc maintenant le cumul de SA semaine.
      ⚠️ Le cumul se lit sur TOUTES les lignes chargées, pas sur l'employé
         filtré : une semaine compte ce qu'elle a porté, pas ce qu'on regarde. */
  const cumuls = cumulSemaineParJour(
    rows.map((r) => ({ dateStr: r.dateStr, totalSecondes: r.totalSecondes })),
  )

  const visible = employees.filter(({ employee: e }) =>
    `${e.first_name} ${e.last_name} ${e.matricule || ''}`
      .toLocaleLowerCase('fr')
      .includes(search.toLocaleLowerCase('fr')),
  )
  /*  ═══════════════════════════════════════════════════════════════════════
      ⚖️ LE DÉCOMPTE HEBDOMADAIRE — LA RÈGLE QUE LE FONDATEUR A CHOISIE
      ═══════════════════════════════════════════════════════════════════════
      ⚠️ CE BLOC EXISTE PARCE QUE L'ÉCRAN DISAIT LE CONTRAIRE DE LA LOI.
         Tout ce tableau est calculé AU JOUR (`calculation_mode = daily`,
         seuil 8 h). Or la décision du 24/10/2026 est le décompte à la
         SEMAINE, et c'est ce que fait le bulletin (art. 147 : 12 % de la
         41e à la 48e heure, 35 % au-delà).

         Les deux lectures ne disent pas la même chose, et l'écart est
         spectaculaire sur les vraies données : deux journées de 12 h 27 et
         1 h 25 font 13 h 53 « au jour » — donc 13 h 53 d'heures sup — et
         ZÉRO à la semaine, sous le seuil de 40 h.

      ⚠️ ON N'EFFACE PAS LE JOURNALIER. Il reste juste et utile (article 146 :
         plafond de 12 h par jour, repos quotidien). On met le constat légal
         À CÔTÉ, jamais à sa place : c'est la même doctrine que le round 178.
      ═══════════════════════════════════════════════════════════════════════ */
  const constatHebdo = baremePays
    ? controlerSemaines({
      jours: rows.map((r) => ({ dateStr: r.dateStr, totalSeconds: r.totalSecondes })),
      bareme: baremePays,
    })
    : null
  const chart = overtimeChart(rows, dates, mode)
  const max = Math.max(1, ...chart.map((r) => r.seconds))
  const totalWorked = employees.reduce((sum, r) => sum + r.worked, 0)
  const totalOvertime = employees.reduce((sum, r) => sum + r.overtime, 0)
  const shift = (direction) => {
    const date = new Date(`${selectedDate}T12:00:00Z`)
    if (mode === 'monthly') {
      date.setUTCDate(1)
      date.setUTCMonth(date.getUTCMonth() + direction)
    } else
      date.setUTCDate(
        date.getUTCDate() + direction * (mode === 'weekly' ? 7 : 1),
      )
    setDate(date.toISOString().slice(0, 10))
  }
  return (
    <>
      {/*  ⚠️ LE TITRE EST PARTI DANS LE BENTO (13/12/2026).
          Il était ici en `<h1>` ; le bento en pose un aussi. Deux `<h1>` pour
          un même écran, c'est deux fois le titre à l'œil et deux fois
          l'annonce au lecteur d'écran. Ce qui reste ici, c'est ce qui
          n'appartient qu'à cette rangée : l'action secondaire et l'avis. */}
      {(canEdit || avis) && (
        <div className="ot-actions">
          {canEdit && (
            <button className="ch-btn-contour" onClick={regles}>
              <Settings size={17} aria-hidden="true" />
              Règles de calcul
            </button>
          )}
          {/*  ⚖️🕐 LA LÉGENDE DES DEUX SIGNES — SUR LA RANGÉE DU BOUTON
              (14/12/2026). Demande du fondateur : « mettre sous la même ligne
              que le bouton de règles de calcul, une légende pour définir les
              icônes (balances judiciaires et horloge) ».

              ⚠️ ELLE N'EST PAS DÉCORATIVE, ELLE RÉPARE UNE ILLÉGALITÉ DE
                 LECTURE. Les deux signes vivent dans `LigneJourHeuresSup`,
                 plus bas : quiconque ne les a jamais vus doit deviner. Une
                 balance sans légende ne dit pas « le droit en vigueur » — elle
                 dit « balance ». Le mot est donc mis sous le dessin.

              ⚠️ LES MÊMES TRACÉS, PAS DES APPROCHANTS. On importe `Balance`
                 et `Horloge` des composants qui les dessinent sur la page.
                 Une icône « balance » de `lucide-react` serait un second
                 dessin pour un même sens : deux formes, deux lectures.

              ⚠️ ELLE NE REMPLACE PAS LE BOUTON, ELLE LE SUIT. Rangée
                 partagée, mais la pastille contour reste l'action et la
                 légende reste en `--ot-muted` : le regard doit trouver le
                 bouton d'abord.

              ⚠️ ELLE S'ÉTEINT AVEC LA LISTE. Un signe qui s'affiche sans
                 contenu ment (`MarqueurCalcul` le dit déjà). Pas de journée
                 affichée, pas de signe à légender : la légende part avec les
                 lignes. */}
          {canEdit && visible.length > 0 && (
            <p className="ot-legende">
              <span className="ot-legende-item">
                <Balance taille={14} epaisseur={2} />
                <span>droit en vigueur</span>
              </span>
              <span className="ot-legende-sep" aria-hidden="true">·</span>
              <span className="ot-legende-item">
                <Horloge taille={14} epaisseur={2} />
                <span>le calcul expliqué</span>
              </span>
            </p>
          )}
          {avis && (
            <p className="ot-controle-indisponible ot-avis" role="status">
              <strong className="ot-controle-mot">{avis.motif}</strong>
              <span>{avis.raison}</span>
            </p>
          )}
        </div>
      )}
      <section
        className="ot-filters"
        aria-label="Filtres des heures supplémentaires"
      >
        {isSuperAdmin && (
          <label>
            Entreprise
            <select
              id="ot-filtre-entreprise"
              value={enterpriseId}
              onChange={(e) => setEnterprise(e.target.value)}
            >
              <option value="all">Toutes les entreprises</option>
              {enterprises.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div>
          <span className="ot-label">Période</span>
          <div className="ot-period">
            <button
              className="ch-btn-contour ot-carre"
              aria-label="Période précédente"
              onClick={() => shift(-1)}
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <input
              id="ot-filtre-date"
              aria-label="Date de référence"
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value))
                  setDate(e.target.value)
              }}
            />
            <button
              className="ch-btn-contour ot-carre"
              aria-label="Période suivante"
              onClick={() => shift(1)}
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
        <div>
          <span className="ot-label">Vue</span>
          <div
            className="ot-segments"
            role="group"
            aria-label="Durée de la période"
          >
            {[
              ['daily', 'Jour'],
              ['weekly', 'Semaine'],
              ['monthly', 'Mois'],
            ].map(([value, label]) => (
              <button
                key={value}
                aria-pressed={mode === value}
                onClick={() => setMode(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>
      <p className="ot-period-caption">
        {dates.length > 1
          ? `Du ${dates[0]} au ${dates.at(-1)} · calcul jour par jour`
          : `Journée du ${selectedDate}`}{' '}
        · seuls les temps de pointage clôturés sont comptés.
      </p>
      {loading ? (
        <OvertimeLoadingScreen />
      ) : error ? (
        <div className="ot-state" role="alert">
          <p>{error}</p>
          {/*  l'erreur réseau est le seul écran où « Réessayer » EST l'action
                principale : c'est là, et nulle part ailleurs, que la pleine du
                kit se pose sur cette page. */}
          <button className="ch-btn-pleine" onClick={retry}>
            Réessayer
          </button>
        </div>
      ) : (
        <>
          <section className="ot-stats" aria-label="Résumé de la période">
            {[
              [Clock, 'Heures travaillées', duration(totalWorked)],
              [Timer, 'Heures supplémentaires', duration(totalOvertime)],
              [
                Users,
                'Employés concernés',
                employees.filter((r) => r.overtime > 0).length,
              ],
            ].map(([Icon, label, value]) => (
              <article key={label}>
                <span className="ot-coin">
                  <Icon size={25} />
                </span>
                <div>
                  <p>{label}</p>
                  <strong>{value}</strong>
                </div>
              </article>
            ))}
          </section>
          <div className="ot-insights">
            <section className="ot-panel">
              <h2>Répartition des heures supplémentaires</h2>
              <p className="ot-muted">
                {mode === 'daily'
                  ? 'Par employé · les 8 plus grands dépassements'
                  : mode === 'monthly'
                    ? 'Par tranches de 7 jours du mois'
                    : 'Par jour de la semaine'}
              </p>
              {totalOvertime > 0 ? (
                <div
                  className="ot-chart"
                  aria-label="Heures supplémentaires en durée"
                >
                  <div className="ot-bars">
                    {chart.map((bar, i) => (
                      <div className="ot-bar-column" key={i}>
                        <span>{duration(bar.seconds)}</span>
                        <div className="ot-bar-track">
                          <div
                            className="ot-bar"
                            style={{ height: `${(bar.seconds / max) * 100}%` }}
                          />
                        </div>
                        <span title={bar.label}>{bar.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                /*  L'ÉTAT VIDE DU GRAPHE. Avant : une phrase de 11 px perdue
                      dans les 205 px du trou. Un trou n'explique rien — et ici
                      le silence veut dire deux choses opposées : « personne n'a
                      pointé » ou « tout le monde est resté sous le seuil ». La
                      page sait lequel, elle le dit, avec le nombre qu'elle a
                      déjà calculé. Le bloc garde la cote du graphe (le trou ne
                      bouge pas d'un pixel quand les données arrivent) et prend
                      la figure du lavis + règle d'encre, PAS une carte cerclée
                      dans une carte cerclée. */
                <div className="ot-vide ot-vide-creux" role="status">
                  <span className="ot-coin">
                    <Inbox size={20} aria-hidden="true" />
                  </span>
                  <div className="ot-vide-texte">
                    <p className="ot-vide-titre">
                      Aucune heure supplémentaire sur cette période.
                    </p>
                    <p className="ot-vide-cause">
                      <strong className="ot-vide-nombre">
                        {duration(totalWorked)}
                      </strong>{' '}
                      travaillées sur{' '}
                      <strong className="ot-vide-nombre">{dates.length}</strong>{' '}
                      journée{dates.length > 1 ? 's' : ''} examinée
                      {dates.length > 1 ? 's' : ''} · aucune ne dépasse le seuil
                      du planning.
                    </p>
                  </div>
                </div>
              )}
            </section>
            {/*  ⏱️⚖️ LA RANGÉE DES DEUX OUTILS.
                Le guide et le décompte ne sont plus des cartes empilées : deux
                lignes, deux icônes, et le contenu part dans deux modales. La
                page ne bouge plus d'un pixel quand on les ouvre. */}
            <div className="mc-rangee">
              <BoutonCalcul onClick={() => setModale('calcul')} />
              {constatHebdo && (
                <BoutonDecompteHebdo
                  heuresSupp={constatHebdo.total.heuresSupp}
                  onClick={() => setModale('hebdo')}
                />
              )}
            </div>
          </div>
          <section className="ot-panel ot-list">
            <div className="ot-list-heading">
              <h2>
                Détail par employé <small>({visible.length})</small>
              </h2>
              <label className="ot-search">
                <Search size={17} />
                <input
                  aria-label="Rechercher un employé"
                  placeholder="Rechercher un employé"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
            </div>
            {visible.length > 0 && (
              <div className="ot-table-head" aria-hidden="true">
                <span>Employé</span>
                <span>Heures travaillées</span>
                <span>Heures supplémentaires</span>
                <span>Majoration / détail</span>
              </div>
            )}
            {/*  LES DEUX VIDES DE LA LISTE ne sont pas le même fait, et ils ne
                    se lisent plus de la même façon : « personne n'a pointé »
                    mène à la période, « aucun nom ne correspond » mène à la
                    recherche. Le geste est donc DIFFÉRENT sous chaque phrase —
                    c'est ça, l'UI d'un état vide : une cause et une sortie, pas
                    un adjectif de plus. Les deux chiffres viennent des données
                    déjà chargées, rien n'est simulé. */}
            {!visible.length && (
              <div className="ot-vide" role="status">
                <span className="ot-coin">
                  {employees.length ? (
                    <SearchX size={20} aria-hidden="true" />
                  ) : (
                    <CalendarClock size={20} aria-hidden="true" />
                  )}
                </span>
                <div className="ot-vide-texte">
                  <p className="ot-vide-titre">
                    {employees.length
                      ? 'Aucun employé ne correspond à la recherche.'
                      : 'Aucun pointage clôturé sur cette période.'}
                  </p>
                  <p className="ot-vide-cause">
                    {employees.length ? (
                      <>
                        <strong className="ot-vide-nombre">
                          {employees.length}
                        </strong>{' '}
                        employé{employees.length > 1 ? 's' : ''} ont des heures
                        sur la période · le filtre lit le nom et le matricule.
                      </>
                    ) : (
                      <>
                        {dates.length > 1
                          ? `Du ${dates[0]} au ${dates.at(-1)}`
                          : `Journée du ${selectedDate}`}{' '}
                        ·{' '}
                        <strong className="ot-vide-nombre">
                          {dates.length}
                        </strong>{' '}
                        journée{dates.length > 1 ? 's' : ''} examinée
                        {dates.length > 1 ? 's' : ''} · seuls les couples entrée
                        et sortie clôturés comptent.
                      </>
                    )}
                  </p>
                  <div className="ot-vide-gestes">
                    {employees.length ? (
                      <button
                        className="ch-btn-contour"
                        onClick={() => setSearch('')}
                      >
                        Effacer la recherche
                      </button>
                    ) : (
                      <button
                        className="ch-btn-contour"
                        onClick={() => shift(-1)}
                      >
                        Période précédente
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
            {visible.map((r) => (
              <details key={r.employee.id} className="ot-employee">
                <summary>
                  <span className="ot-person">
                    <EmployeeProfilePhoto
                      employee={r.employee}
                      className="ot-avatar"
                    />
                    <span>
                      {r.employee.first_name} {r.employee.last_name}
                      <small>
                        {r.employee.matricule}{' '}
                        {isSuperAdmin && r.employee.enterprises?.name}
                      </small>
                    </span>
                  </span>
                  <span>
                    <small className="ot-mobile-label">Travaillé</small>
                    {duration(r.worked)}
                  </span>
                  <strong>
                    <small className="ot-mobile-label">Heures sup.</small>
                    {duration(r.overtime)}
                  </strong>
                  <span className="ot-see">Voir les taux et les jours</span>
                </summary>
                <div className="ot-days">
                  {/*  ⚠️ LA BANDE DE LA SEMAINE, UNE SEULE FOIS (13/12/2026).
                      Elle était recopiée sur chacune des cinq journées — 27
                      mots × 5. Ce qu'elle dit est vrai pour les cinq : sa place
                      est ici, pas dans chaque ligne. */}
                  <BandeSemaine
                    cumul={r.days.length ? cumuls.parJour.get(r.days[0].dateStr) : null}
                    onOuvrir={() => setModale('hebdo')}
                  />
                  {r.days.map((day) => (
                    <LigneJourHeuresSup
                      key={day.dateStr}
                      jour={day}
                      onCalcul={(j) => setJourOuvert({ jour: j, vue: 'calcul' })}
                      onDroit={(j) => setJourOuvert({ jour: j, vue: 'droit' })}
                    />
                  ))}
                </div>
              </details>
            ))}
          </section>
        </>
      )}

      {/* ═══ LES DEUX MODALES ═══
          ⚠️ MONTÉES HORS DU FLUX DE LA PAGE, À LA FIN. Dans le flux, elles
          hériteraient du `overflow` et du `z-index` des cartes qui les
          précèdent ; ici, elles sont sœurs de tout le reste. */}
      {modale === 'calcul' && (
        <ModaleCalculHeuresSup
          bareme={baremePays}
          pays={paysCourant}
          surFermer={() => setModale(null)}
        />
      )}
      {jourOuvert && (
        <ModaleCalculJour
          jour={jourOuvert.jour}
          vue={jourOuvert.vue}
          pays={paysCourant}
          surFermer={() => setJourOuvert(null)}
        />
      )}
      {modale === 'hebdo' && (
        <ModaleDecompteHebdo
          constat={constatHebdo}
          bareme={baremePays}
          pays={paysCourant}
          totalOvertime={totalOvertime}
          surFermer={() => setModale(null)}
        />
      )}
    </>
  )
}