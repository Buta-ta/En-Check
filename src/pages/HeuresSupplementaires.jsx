import { messageMessager, cibleMessager, rejoindreListeMessager } from '../utils/messageMessager'
import AssistantSearchSlot from '../components/AssistantSearchSlot'
import { OvertimeLoadingScreen } from '../components/OvertimeExperience'
// ═══════════════════════════════════════════════════════════
// ⏱️ PAGE HEURES SUPPLÉMENTAIRES - AFROFUTURISTE
// ═══════════════════════════════════════════════════════════
import { useMemo, useState, useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { useNavigate } from 'react-router-dom'
/*  LA SIDEBAR ET SON RAIL — sa demande du 27/11 : « ramène la sidebar + son rail
    dans cette page, et n'oublie pas d'afficher les images des entreprises qui y
    sont ». Le patron n'est pas recopié : `CoqueAdmin` + `SidebarUnique` +
    `sectionsNavAdmin`, la même fabrique que Planning, Employés, Pauses, Retards,
    Absences et Jours fériés. La rubrique « Heures supplémentaires » y figure déjà
    (`sectionsNavAdmin.js`, ligne 73, gardée par `module_heures_supplementaires`),
    donc le rail s'allume ici tout seul.

    ⚠️ Le thème. Cette page a perdu SON bouton sombre/clair le 26/12 (« enlever
    les raccourcis, le bouton sombre/clair »), et le verrou qui le dit est dans
    `overtimeBrandAlignment.test.js`. Ce qui était défendu n'était pas de changer
    de thème : c'était d'entretenir UN SECOND thème à côté du global — une classe
    `.ot-dark` locale et son ancre `encheck.theme`. `useTheme()` n'est donc lu ici
    que pour BRANCHER la commande de la barre, jamais pour habiller la page : la
    page ne pose ni `data-theme`, ni classe, ni écriture de localStorage. */
import CoqueAdmin from '../components/coque/CoqueAdmin'
import SidebarUnique from '../components/SidebarUnique'
import { sectionsNavAdmin } from '../components/coque/sectionsNavAdmin'
import { useTheme } from '../contexts/ThemeContext'

import OvertimeDashboard, {
  OvertimeRulesDrawer,
} from '../components/OvertimeDashboard'
import ConstatHeuresComplementaires from '../components/ConstatHeuresComplementaires'
import TauxHeuresComplementaires from '../components/TauxHeuresComplementaires'
import ChangementFondement from '../components/ChangementFondement'
import EnSavoirPlusDoc from '../components/EnSavoirPlusDoc'
import { AIDE } from '../data/aide'
import {
  tauxALaDate,
  enregistrerTaux,
} from '../services/tauxHeuresComplementairesService'
import {
  demanderChangementFondement,
  actesDeChangementFondement,
  appliquerEtNotifier,
  confirmerEtNotifier,
} from '../services/notificationsEntrepriseService'
import {
  overtimePeriod,
  csvCell,
  loadOvertimeRows,
  overtimeWorkedSeconds,
} from '../utils/overtimePresentation'
import { resoudrePlafondJournalier, plafondJournalierPays } from '../services/plafondJournalierPays'
import { reglesPays, DOMAINE_HS } from '../lib/conformiteTempsTravail'
import {
  verifierConformiteMajorations,
  messageNonConformite,
  planchersDuPays,
} from '../lib/conformiteMajorations'
import { baremeHebdomadaire } from '../lib/decompteHebdomadaire'
import { baremeDuSocle } from '../services/baremeDuSocle'
import { constatHeuresComplementaires } from '../lib/constatHeuresComplementaires'
import { heuresHebdomadairesDepuisMensuel } from '../lib/contratTravail'
import './HeuresSupplementaires.css'
import EnTeteBento from '../components/EnTeteBento'
import useNotifications, { notificationPointageOuHeures } from '../hooks/useNotifications'
import useClignotementVoyants from '../hooks/useClignotementVoyants'
import RecalculBenin from '../components/RecalculBenin'
import {
  recalculerEntreprisesBenin,
  construireChampsRectification,
} from '../services/recalculEntreprisesBjn'
import { appliquerRecalcul } from '../services/recalculPays'
import { rectifierBulletin } from '../services/rectificationBulletins'
import BlocAccesRefuse from '../components/BlocAccesRefuse'
import FeatureService, { FEATURES } from '../services/featureService'
import { appliquerExceptionHoraireAuPlanning, chargerExceptionsHoraireDatees } from '../services/exceptionsHoraireDatees'
import HolidayService from '../services/holidayService'
import { Settings, Save, X, Lock, Info } from 'lucide-react'
import { formaterDureeComplete } from '../utils/timezoneUtils'
import { chargerDureeTravailPeriode } from '../services/chargerDureeTravailPeriode'

/*  ⚠️ « BJ » ne se lit pas « Bénin » dans un en-tête. La demande du
    26/10 était d'écrire le pays, pas son code : on garde les deux, le nom
    d'abord. Un pays absent de cette table s'affiche par son code — mieux vaut
    un code qu'un nom inventé. */
const NOM_PAYS_COURT = {
  BJ: 'Bénin',
  /*  ⚠️ CG EST LÀ, ET PAS PAR HASARD : « Pharmacie Blanche Gomes » y est
      enregistrée (Congo-Brazzaville, loi 45-75). Sans cette ligne, l'écran
      affichait « CG » — et un comptable lit « CG » comme un code interne, pas
      comme un pays. `CD` = Congo-Kinshasa (RDC) : ne pas confondre, les deux
      codes du travail ne portent pas les mêmes articles. */
  CG: 'Congo-Brazzaville',
  CD: 'Congo-Kinshasa (RDC)',
  CI: 'Côte d’Ivoire',
  SN: 'Sénégal',
  TG: 'Togo',
  BF: 'Burkina Faso',
  ML: 'Mali',
  NE: 'Niger',
}

export default function HeuresSupplementaires() {
  /*  LE THÈME N'EST PLUS UNE AFFAIRE DE CETTE PAGE (26/12 : « enlever les
      raccourcis, le bouton sombre/clair »). `darkMode` ne sert plus à habiller :
      les jetons de la maison s'inversent à la racine (`[data-theme='dark']`,
      tokens.css), donc la page lit le thème GLOBAL et n'a plus de classe
      `.ot-dark` à entretenir à côté — deux thèmes l'un sur l'autre, c'est celui
      qui gagne par accident. */
  const requestId = useRef(0)
  /*  Le thème vient de la racine de l'application (`[data-theme='dark']`,
      tokens.css) : cette page ne l'habille pas, elle le transmet à la barre. */
  const { darkMode, toggleTheme } = useTheme()
  const [loadError, setLoadError] = useState('')
  const [admin, setAdmin] = useState(null)
  const [entreprises, setEntreprises] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedEntrepriseId, setSelectedEntrepriseId] = useState('all')

  // Période
  const [viewMode, setViewMode] = useState('daily') // daily, weekly, monthly
  const [selectedDate, setSelectedDate] = useState(
    new Date().toISOString().split('T')[0],
  )

  // Feature & Settings
  const [accessChecked, setAccessChecked] = useState(false)
  const [hasAccess, setHasAccess] = useState(false)
  //  ⚠️ POURQUOI CE DIAGNOSTIC EXISTE
  //  Avant, l'ecran refusait l'acces en affichant TOUJOURS la meme phrase :
  //  « La gestion des heures supplementaires necessite l'activation du module ».
  //  Pour deux entreprises reelles (69d9f838, 586d6be9), c'est FAUX : leur
  //  module EST active, c'est l'abonnement qui manque. Un ecran qui dit le
  //  contraire de la verite envoie l'administrateur chercher au mauvais
  //  endroit -- et c'est moi qui avais ecrit cette phrase.
  const [diagnostic, setDiagnostic] = useState(null)
  const [overtimeSettings, setOvertimeSettings] = useState(null)
  const [showSettingsModal, setShowSettingsModal] = useState(false)
  const [settingsForm, setSettingsForm] = useState({})
  /*  🚧 ROUND 185 — le plafond journalier du PAYS de l'entreprise affichée.
      ⚠️ `null` = ce pays n'en déclare pas : l'écran le dit au lieu d'inventer.
         Jamais un 8 ou un 12 de repli (voir services/plafondJournalierPays.js). */
  /*  ⚖️ LE PLANCHER LÉGAL DES MAJORATIONS — le même module que le service qui
      refuse une sauvegarde. Ici, il sert à MONTRER : sous quel chiffre on ne
      peut pas descendre, et pourquoi. Un écran qui laisse saisir 10 % puis
      refuse à l'enregistrement n'apprend rien à personne : il faut que le
      plancher soit lisible AVANT la saisie, et que le champ le porte.
      ⚠️ Aucun chiffre n'est écrit dans ce fichier : les quatre planchers
      viennent de la fiche pays (art. 147 : 12 / 35 / 50 / 50 au Bénin). */
  const planchersMajorations = (() => {
    const id = admin?.role === 'super_admin'
      ? selectedEntrepriseId
      : (admin?.selectedEnterprise?.id || admin?.enterprise_id)
    const ent = (entreprises || []).find((e) => e.id === id)
    if (!ent?.country_code) return null
    const controle = verifierConformiteMajorations({
      pays: ent.country_code,
      reglages: settingsForm,
    })
    if (!controle.disponible) return null
    /*  ⚠️ `verifierConformiteMajorations` ne rend que les MANQUEMENTS : il ne
        dit pas quel est le plancher d'un champ encore conforme. On relit donc
        les planchers par les règles du pays — même source, même article. */
    const regles = reglesPays(ent.country_code, DOMAINE_HS)
    /*  Les quatre clés du formulaire, dans la langue de la fiche pays. */
    const CLE_PAR_CHAMP = {
      rate_normal: 'majoration_41_48',
      rate_major: 'majoration_au_dela_48',
      rate_sunday: 'majoration_dimanche_ferie_jour',
      rate_holiday: 'majoration_dimanche_ferie_jour',
    }
    const plancher = (champ) => {
      const r = regles.find((x) => x.cle === CLE_PAR_CHAMP[champ])
      if (!r || !Number.isFinite(Number(r.valeur))) return null
      return { valeur: Number(r.valeur), article: r.article || null }
    }
    return { pays: ent.country_code, manquements: controle.manquements, plancher }
  })()

  /*  ⚖️ LA FRAPPE EST LIBRE, ET C'EST UN DÉFAUT QUE J'AVAIS INTRODUIT.
      ⚠️ CE QUI SE PASSAIT : une fonction `saisirDansLePlancher` remplaçait la
         valeur par le plancher À CHAQUE FRAPPE. Sélectionner « 25 » et taper
         « 1 » donnait « 12 » ; le « 0 » suivant donnait « 120 ». Impossible
         d'écrire 10 %, le curseur sautait — il ne restait que les flèches.
      ⚠️ POURQUOI C'ÉTAIT FAUX, MÊME AVEC DE BONNES INTENTIONS : la personne
         n'avait pas demandé un clavier verrouillé, elle avait demandé un
         AVERTISSEMENT. Empêcher d'écrire et prévenir ne sont pas le même
         geste ; le premier empêche de réfléchir, le second informe.
      ⚠️ CE QUI RESTE : la borne native `min` du champ (elle ne retire rien au
         clavier), la phrase du plancher sous le champ, et l'alerte rouge
         ci-dessous. Le refus de l'ILLÉGAL appartient au moteur et à la paie —
         pas au clavier de la personne qui constate un écart. */
  /*  ⚖️ CE QUI EST DÉJÀ EN BASE SOUS LE PLANCHER (13/12/2026).
      ⚠️ LE DÉFAUT SIGNALÉ, DANS SA SECONDE MOITIÉ : « tu l'enregistres quand
         même et tu l'appliques quand même ». Une valeur illégale déjà écrite
         (avant que ce contrôle existe) n'est plus payée — le moteur et la paie
         la relèvent au plancher — mais l'ÉCRAN, lui, doit le DIRE. Sinon la
         personne lit « 20 % » dans son champ, le produit paie 35 %, et elle
         n'a aucun moyen de comprendre l'écart.
      ⚠️ On ne réécrit pas son réglage en silence : c'est SA déclaration, elle
         a le droit de la corriger elle-même. On lui montre le chiffre qui est
         réellement appliqué, et on l'invite à enregistrer le bon. */  /*  ⚖️ LA PHRASE SOUS CHAQUE TAUX — et l'ALERTE quand la valeur passe dessous.
      ⚠️ TROIS CAS, PAS DEUX (13/12/2026). « Ce pays ne fixe pas de taux » était
         FAUX pour le Congo : la fiche `cg.js` ne dit pas que Brazzaville n'a
         pas de majoration, elle dit qu'AUCUN TEXTE CONGOLAIS N'A ÉTÉ LU. Ce
         sont deux affirmations différentes — la première est une opinion sur
         la loi d'un pays, la seconde une honnêteté sur nos sources.
           · plancher établi   → « minimum légal 12 % (art. 147) » ;
           · fiche non lue     → « règles non établies pour ce pays » ;
           · aucune fiche      → « aucun référentiel pour ce pays ».
      ⚠️ L'ALERTE ROUGE NE S'AFFICHE QUE LÀ OÙ UN PLANCHER EST ÉTABLI. Au
         Congo, on ne peut pas affirmer qu'un taux est « inférieur au minimum
         légal » : on ne l'a pas lu. Colorer en rouge une valeur qu'on ne sait
         pas juger serait exactement le mensonge que le module s'interdit. */
  const PlancherDuChamp = ({ plancher, dit, valeur, nomPays }) => {
    const sousLePlancher = (
      plancher
      && valeur !== '' && valeur !== null && valeur !== undefined
      && Number.isFinite(Number(valeur))
      && Number(valeur) < plancher.valeur
    )
    return (
      <span className="ot-aide ot-plancher">
        <span>{dit}</span>
        {plancher ? (
          <strong className="ot-plancher-borne">
            · minimum légal {plancher.valeur} %{plancher.article ? ` (${plancher.article})` : ''}
          </strong>
        ) : (
          <span className="ot-plancher-absent">
            · {regimePays
              ? `règles non établies pour ce pays (${regimePays}) : votre valeur est appliquée telle quelle`
              : 'aucun référentiel pour ce pays : votre valeur est appliquée telle quelle'}
          </span>
        )}
        {/*  ⚠️ L'ALERTE EST UNE PHRASE, pas une bordure : « 10 % est inférieur
            au minimum légal de 12 % (art. 147) ». Le rouge la signale, le texte
            la prouve — une couleur seule ne dit rien à qui ne la distingue pas. */}
        {sousLePlancher && (
          <span className="ot-plancher-alerte" role="alert">
            <strong>{valeur} % est inférieur au minimum légal de {plancher.valeur} %</strong>
            {plancher.article ? ` (${plancher.article})` : ''}
            {nomPays ? ` — ${nomPays}` : ''}. Je n’enregistre pas sous ce
            seuil : la loi l’interdit. Le calcul et la paie appliquent le
            minimum.
          </span>
        )}
      </span>
    )
  }

  /*  ⚖️ POURQUOI CE PAYS N'A PAS DE PLANCHER — deux raisons, deux phrases.
      ⚠️ `planchersDuPays` rend un MOTIF (`NON_VALIDEE`, `ABSENTE`, …) : c'est
         lui qui décide de la phrase, jamais un texte écrit d'avance. Un pays
         dont la fiche n'est pas lue n'est pas un pays sans loi. */
  const paysDeLEntreprise = (() => {
    const id = admin?.role === 'super_admin'
      ? selectedEntrepriseId
      : (admin?.selectedEnterprise?.id || admin?.enterprise_id)
    return (entreprises || []).find((e) => e.id === id) || null
  })()
  const nomPaysAffiche = NOM_PAYS_COURT[paysDeLEntreprise?.country_code]
    || paysDeLEntreprise?.country_code || null
  const regimePays = (() => {
    const code = paysDeLEntreprise?.country_code
    if (!code) return null
    const base = planchersDuPays({ pays: code })
    if (base.disponible) return null
    /*  ⚠️ Le motif est traduit, pas recopié : « NON_VALIDEE » n'est pas une
       phrase pour un comptable. */
    if (base.motif === 'ABSENTE') return 'aucune fiche pour ce pays'
    if (base.motif === 'NON_VALIDEE') return 'fiche non validée'
    return 'référentiel non lu'
  })()

  /*  Le plancher d'UN champ, pour le `min` de son input et pour sa phrase. */
  const plancherDuChamp = (champ) => planchersMajorations?.plancher(champ) || null

  const tauxRelevesAffiches = (() => {
    if (!planchersMajorations) return []
    const releves = []
    for (const { cle, champ, libelle } of [
      { cle: 'rate_normal', champ: 'ot-rate_normal', libelle: 'taux normal' },
      { cle: 'rate_major', champ: 'ot-rate_major', libelle: 'taux majoré' },
      { cle: 'rate_sunday', champ: 'ot-rate_sunday', libelle: 'taux dimanche' },
      { cle: 'rate_holiday', champ: 'ot-rate_holiday', libelle: 'taux jours fériés' },
    ]) {
      const plancher = plancherDuChamp(cle)
      const stocke = Number(overtimeSettings?.[cle])
      if (!plancher || !Number.isFinite(stocke)) continue
      if (stocke < plancher.valeur) {
        releves.push({ champ, libelle, stocke, plancher: plancher.valeur })
      }
    }
    return releves
  })()

  const plafondPays = (() => {
    const id = admin?.role === 'super_admin'
      ? selectedEntrepriseId
      : (admin?.selectedEnterprise?.id || admin?.enterprise_id)
    const ent = (entreprises || []).find((e) => e.id === id)
    return plafondJournalierPays(ent?.country_code || null)
  })()
  /*  🚧 ROUND 186 — CE PAYS DÉCOMPTE-T-IL À LA SEMAINE ?
      ⚠️ Quand oui, `daily_threshold` et `daily_threshold_major` n'ont plus
         rien à déclencher : la paie compte à la semaine (art. 147), et laisser
         ces deux champs dans le formulaire, c'est laisser croire qu'ils
         changent quelque chose. Ils ne changent rien — et le `|| 8` de la
         sauvegarde les réécrivait en plus à chaque enregistrement.
      ⚠️ Le barème vient de la fiche pays, comme la paie. `baremePays.source`
         vaut 'pays' quand le pays déclare vraiment ses taux : c'est la seule
         preuve qui autorise à retirer les champs du formulaire. Un pays muet
         garde son formulaire complet — on ne lui retire pas un réglage au nom
         d'une règle qu'on n'a pas lue. */
  const dates = overtimePeriod(selectedDate, viewMode)

  /*  ⚖️ ROUND 191 — LE SOCLE JURIDIQUE EST MAINTENANT BRANCHÉ ICI.
      ⚠️ CE QUI ÉTAIT ÉCRIT AVANT, ET QUI ÉTAIT FAUX : le barème venait
         uniquement de `reglesPays`, c'est-à-dire de la fiche pays embarquée
         dans le code. Le socle versionné — celui qui porte la source, la
         preuve et l'article — n'était lu NULLE PART par un calcul. L'écran
         du socle disait « non branché », et c'était vrai.
      ⚠️ POURQUOI UN `useState` ET UN `useEffect`, PAS UN APPEL DIRECT :
         `construireSemaine` est SYNCHRONE (hoursCalculator l.2369) et ne peut
         pas attendre une RPC. On lit donc le socle AVANT le calcul et on lui
         passe le résultat. Un `await` glissé dans le calculateur aurait rendu
         une promesse à la place d'un barème, et la paie aurait compté zéro.
      ⚠️ ET SI LA LECTURE ÉCHOUE, LE BARÈME DE LA FICHE RESTE, MAIS LE
         RÉSULTAT PORTE `socleIllisible` : le calcul continue, l'écran le dit.
         Un repli muet ferait croire que le socle a parlé alors qu'il n'a pas
         répondu — c'est exactement ce que la maison s'interdit. */
  /*  ⚖️ ROUND 191 — LE TAUX DES HEURES COMPLÉMENTAIRES, LU POUR DE VRAI.
      ⚠️ `null` AU DÉPART N'EST PAS « 0 % ». C'est « on ne sait pas encore »,
         puis « aucun taux fixé » quand la lecture a répondu zéro ligne. Les
         trois états sont distincts et l'écran les distingue : un taux à 0 %
         affiché par défaut ferait payer zéro une heure qui vaut quelque chose.
      ⚠️ UNE LECTURE RATÉE N'EST PAS « PAS DE TAUX ». On garde `tauxErreur`
         pour que l'écran le dise au lieu de proposer une saisie comme si de
         rien n'était — sinon un admin remplirait un champ déjà rempli. */
  const [tauxActuel, setTauxActuel] = useState(null)
  const [tauxErreur, setTauxErreur] = useState(null)
  /*  ⚖️ ROUND 198 — LES ACTES DE CHANGEMENT DE FONDEMENT ET LES NOTIFICATIONS.
      ⚠️ Deux états séparés, et ils ne se déduisent pas l'un de l'autre : un
         acte peut être appliqué sans que l'entreprise ait été prévenue
         (`notifiee_le` vide), et c'est précisément ce que l'écran doit dire. */
  const [actesFondement, setActesFondement] = useState([])
  const [socleBareme, setSocleBareme] = useState(null)
  const entrepriseActiveId = (() => {
    const id = admin?.role === 'super_admin'
      ? selectedEntrepriseId
      : (admin?.selectedEnterprise?.id || admin?.enterprise_id)
    return id && id !== 'all' ? id : null
  })()
  // Le voyant reflète les seules lignes de pointage/heures de la cloche.
  const { actif: clignotementVoyants, mode: modeSignal } = useClignotementVoyants(admin?.id)
  const { pointagesNonLus, pointagesDisponibles, notifications: notificationsVoyant = [] } = useNotifications(
    accessChecked && hasAccess && entrepriseActiveId
      ? { ...admin, enterprise_id: entrepriseActiveId, selectedEnterprise: { id: entrepriseActiveId } }
      : null,
    { voyantSeulement: true },
  )
  const paysActif = (entreprises || [])
    .find((e) => e.id === entrepriseActiveId)?.country_code || null

  /*  ⚠️ CE QUE L'EN-TÊTE A LE DROIT D'ÉCRIRE.
      Le sous-titre d'avant annonçait « comprendre les dépassements, maîtriser
      les majorations » : une phrase qui ne change jamais et n'apprend rien.
      Ici, deux choses que la page SAIT et qui peuvent être fausses demain —
      donc qui valent la peine d'être lues. S'il n'y a rien de vrai à dire,
      on ne dit rien : une ligne vide vaut mieux qu'une promesse. */
  const detailEntete = (() => {
    const morceaux = []
    if (paysActif) morceaux.push(NOM_PAYS_COURT[paysActif] || paysActif)
    if (dates.length > 0) {
      const jour = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', {
        day: 'numeric', month: 'long', year: 'numeric',
      })
      morceaux.push(
        dates.length === 1 ? jour(dates[0]) : `${jour(dates[0])} → ${jour(dates.at(-1))}`,
      )
    }
    return morceaux.join(' · ')
  })()

  useEffect(() => {
    if (!entrepriseActiveId) { setTauxActuel(null); setTauxErreur(null); return undefined }
    let actif = true
    tauxALaDate({ entrepriseId: entrepriseActiveId })
      .then((r) => {
        if (!actif) return
        if (r.ok) { setTauxActuel(r.taux); setTauxErreur(null) }
        else { setTauxActuel(null); setTauxErreur(r.motif) }
      })
      .catch((e) => {
        if (!actif) return
        setTauxActuel(null)
        setTauxErreur(e?.message || 'lecture du taux impossible')
      })
    return () => { actif = false }
  }, [entrepriseActiveId])

  /* Les actes portent leur propre état de notification (`notifiee_le`).
     La liste des lectures individuelles se rafraîchit indépendamment : un
     acte appliqué ne devient pas muet parce qu'un administrateur l'a lu. */
  useEffect(() => {
    setActesFondement([])
    if (!entrepriseActiveId) return undefined
    let actif = true
    actesDeChangementFondement({ entrepriseId: entrepriseActiveId })
      .then((r) => { if (actif && r.ok) setActesFondement(r.actes) })
      .catch(() => { /* Les actes restent indisponibles sans bloquer la page. */ })
    return () => { actif = false }
  }, [entrepriseActiveId])

  useEffect(() => {
    if (!paysActif) { setSocleBareme(null); return undefined }
    let actif = true
    baremeDuSocle({
      pays: paysActif,
      reglesPays: reglesPays(paysActif, DOMAINE_HS),
      date: dates?.debut || null,
    })
      .then((b) => { if (actif) setSocleBareme(b) })
      .catch(() => { if (actif) setSocleBareme(null) })
    return () => { actif = false }
  }, [paysActif, dates?.debut])

  const decompteHebdoPays = (() => {
    if (!paysActif) return null
    /*  ⚠️ LE BARÈME EST CELUI QUI VIENT DU SOCLE DÈS QU'IL EXISTE, même quand
        il est en désaccord avec la fiche : `baremeAvecSocle` a déjà tranché
        (`valeurQuiSApplique`) et porte `desaccords`. Reprendre la fiche ici
        écraserait silencieusement cette décision.
        ⚠️ MAIS LA CONDITION `source === 'pays'` RESTE : elle dit que le pays
        déclare VRAIMENT ses taux. Un pays muet garde son formulaire complet —
        on ne lui retire pas un réglage au nom d'une règle qu'on n'a pas lue. */
    const bareme = socleBareme
      || baremeHebdomadaire(reglesPays(paysActif, DOMAINE_HS))
    return bareme.source === 'pays' ? bareme : null
  })()
  const [savingSettings, setSavingSettings] = useState(false)

  // Data
  const [overtimeData, setOvertimeData] = useState([])
  const [dureesAnnuelles, setDureesAnnuelles] = useState(null)
  const [employesAvecPeriode, setEmployesAvecPeriode] = useState([])
  /*  ⚖️ ROUND 190 — LA DURÉE DU CONTRAT, PAR SALARIÉ.
      Sans elle, le seuil de 40 h s'applique à un salarié qui a signé pour
      20 h. `employeeId → heures par semaine`, lu dans
      `employee_payroll_profiles` (la colonne est MENSUELLE là-bas).
      Un salarié absent de cette table n'est pas « à temps plein » : il est
      inconnu, et le constat le dit. */
  const [heuresContractuellesParEmploye, setHeuresContractuellesParEmploye] = useState(
    () => new Map(),
  )

  const navigate = useNavigate()

  useEffect(() => {
    const adminData = localStorage.getItem('admin')
    if (!adminData) {
      navigate('/login')
      return
    }

    const parsedAdmin = JSON.parse(adminData)
    setAdmin(parsedAdmin)

    /*  La requête des entreprises tourne pour TOUT LE MONDE depuis ce chapitre :
        le rail a besoin de l'entreprise active — sa pastille d'image et son nom —
        même quand le compte n'en voit qu'une. C'est `loadEntreprises` qui borne la
        requête au rôle, parce qu'un compte d'entreprise ne peut pas lire la table
        entière (politique d'accès), pas un `if` qui l'en prive silencieusement. */
    loadEntreprises(parsedAdmin)
    if (parsedAdmin.role !== 'super_admin') {
      const activeId =
        parsedAdmin.selectedEnterprise?.id || parsedAdmin.enterprise_id
      setSelectedEntrepriseId(activeId)
    }
  }, [navigate])

  // Ignore late permission/settings responses after an enterprise switch.
  useEffect(() => {
    let active = true
    setAccessChecked(false)
    setHasAccess(false)
    setDiagnostic(null)
    setOvertimeSettings(null)
    setSettingsForm({})
    /*  ⚠️ L'AVIS MEURT AVEC L'ENTREPRISE. Il décrivait un enregistrement sur
        l'entreprise qu'on quitte : le laisser passer sur la suivante ferait
        lire « Enregistré » à quelqu'un qui n'a rien enregistré. */
    setAvisReglages(null)
    const checkAccess = async () => {
      if (!admin) return
      const enterpriseId =
        admin.role === 'super_admin'
          ? selectedEntrepriseId
          : admin.selectedEnterprise?.id || admin.enterprise_id
      try {
        const access =
          enterpriseId === 'all'
            ? admin.role === 'super_admin'
            : !!enterpriseId &&
              (await FeatureService.hasFeature(
                enterpriseId,
                FEATURES.HEURES_SUPPLEMENTAIRES,
              ))
        //  ⚠️ `AvecOrigine` et pas `getOvertimeSettings` : la seconde fusionne
        //  les défauts avec la ligne en base et perd le fait qu'un seuil ait
        //  été CHOISI. C'est exactement le mensonge de libellé corrigé ici.
        const complet =
          access && enterpriseId !== 'all'
            ? await FeatureService.getOvertimeSettingsAvecOrigine(enterpriseId)
            : null

        //  On ne demande POURQUOI que lorsque l'acces est refuse : un appel
        //  supplementaire a chaque ouverture d'ecran serait du bruit.
        //  `diagnosticFeature` ne decide rien -- `hasFeature` a deja decide.
        //  Elle DECRIT. Si elle echoue, on garde le message generique : une
        //  panne du diagnostic ne doit pas rouvrir l'acces.
        let diag = null
        if (!access && enterpriseId && enterpriseId !== 'all') {
          try {
            diag = await FeatureService.diagnosticFeature(
              enterpriseId,
              FEATURES.HEURES_SUPPLEMENTAIRES,
            )
          } catch {
            diag = null
          }
        }

        if (!active) return
        setOvertimeSettings(complet?.settings || null)
        setSettingsForm(complet?.settings || {})
        setDiagnostic(diag)
        setHasAccess(access)
      } catch {
        if (active) setHasAccess(false)
      } finally {
        if (active) setAccessChecked(true)
      }
    }
    checkAccess()
    return () => {
      active = false
      requestId.current++
    }
  }, [admin, selectedEntrepriseId])

  useEffect(() => {
    if (admin && hasAccess && accessChecked) loadOvertimeData()
    return () => {
      requestId.current++
    }
  }, [
    admin,
    selectedDate,
    selectedEntrepriseId,
    hasAccess,
    accessChecked,
    overtimeSettings,
    viewMode,
  ])

  const loadEntreprises = async (adminData) => {
    /*  « N'oublie pas d'afficher les images des entreprises qui y sont. » — la
        leçon est déjà écrite dans la page Absences, et elle coûte cher à
        rediscover : la pastille du rail (`SelecteurEntreprise`) lit `logo_url` et
        le fait signer par `PhotoSignee`. Une requête qui ne demande PAS la colonne
        laisse la lettre du nom à l'écran, et on croit le logo perdu alors qu'il
        n'a jamais été demandé. `select('*')` la rapporte.

        Deux branches, un seul objet d'état : la liste pour le super_admin (le
        filtre « Toutes les entreprises » de l'en-tête la lit aussi), SA ligne
        pour un compte d'entreprise — `maybeSingle()` parce que la politique
        d'accès ne lui laisse pas lire la table entière, et qu'une liste vide ici
        éteindrait la pastille du rail sans un mot. */
    const requete = supabase.from('enterprises').select('*')
    if (adminData.role === 'super_admin') {
      const { data } = await requete.eq('is_active', true).order('name')
      setEntreprises(data || [])
      return
    }
    const propre =
      adminData.selectedEnterprise?.id || adminData.enterprise_id
    if (!propre) return
    const { data } = await requete.eq('id', propre).maybeSingle()
    setEntreprises(data ? [data] : [])
  }

  const loadOvertimeData = async () => {
    const request = ++requestId.current
    setLoading(true)
    setLoadError('')
    setOvertimeData([])
    setDureesAnnuelles(null)
    setEmployesAvecPeriode([])
    try {
      let targetEnterpriseId = selectedEntrepriseId
      if (admin.role !== 'super_admin') {
        targetEnterpriseId = admin.selectedEnterprise?.id || admin.enterprise_id
      }

      let employeesQuery = supabase
        .from('employees')
        .select('*, enterprises!employees_enterprise_id_fkey(name, country_code, timezone, module_planning, module_heures_supplementaires)')
        .eq('is_active', true)
        .order('id')

      if (targetEnterpriseId !== 'all') {
        employeesQuery = employeesQuery.eq('enterprise_id', targetEnterpriseId)
      }

      const employees = await loadOvertimeRows(employeesQuery)
      const employesAvecPeriode = (employees || []).filter((employee) => employee.enterprises?.module_heures_supplementaires === true)
      const periodesAnnuellesPromise = employesAvecPeriode.length
        ? chargerDureeTravailPeriode({
            supabase,
            employes: employesAvecPeriode,
            date: selectedDate,
            entrepriseId: targetEnterpriseId,
          }).catch((error) => {
            if (import.meta.env.DEV) console.warn('Cumul annuel indisponible; il ne sera pas présenté comme nul.', error)
            return null
          })
        : Promise.resolve(null)

      /*  ⚖️ ROUND 190 — LES DURÉES CONTRACTUELLES, EN UNE REQUÊTE.
          ⚠️ Une erreur ici ne doit PAS vider l'écran : les heures sup restent
             calculables, seule la tranche « complémentaires » devient
             inconnue. On signale et on continue. */
      const contrats = new Map()
      const idsEmployes = (employees || []).map((e) => e.id).filter(Boolean)
      if (idsEmployes.length) {
        const { data: profils, error: profilsErr } = await supabase
          .from('employee_payroll_profiles')
          .select('employee_id, contract_hours_per_month, is_active')
          .in('employee_id', idsEmployes)
          .eq('is_active', true)
        if (!profilsErr) {
          for (const profil of profils || []) {
            //  ⚠️ La conversion n'est pas réécrite ici : elle vit dans
            //     `contratTravail.heuresHebdomadairesDepuisMensuel`, avec les
            //     deux autres endroits qui en avaient besoin. Quatre copies
            //     d'un même 52/12 finissent par diverger.
            const heures = heuresHebdomadairesDepuisMensuel(profil.contract_hours_per_month)
            if (heures) contrats.set(profil.employee_id, heures)
          }
        }
      }

      const startOfDay = new Date(`${dates[0]}T00:00:00Z`)
      const endOfNextDay = new Date(`${dates.at(-1)}T00:00:00Z`)
      endOfNextDay.setUTCDate(endOfNextDay.getUTCDate() + 1)
      endOfNextDay.setUTCHours(16, 0, 0, 0)

      let attendancesQuery = supabase
        .from('attendances')
        .select('*')
        .gte('check_time', startOfDay.toISOString())
        .lte('check_time', endOfNextDay.toISOString())
        .order('check_time', { ascending: true })
        .order('id')

      if (targetEnterpriseId !== 'all') {
        attendancesQuery = attendancesQuery.eq(
          'enterprise_id',
          targetEnterpriseId,
        )
      }

      const attendances = await loadOvertimeRows(attendancesQuery)

      const enterpriseIds =
        targetEnterpriseId !== 'all'
          ? [targetEnterpriseId]
          : [
              ...new Set(
                employees?.map((e) => e.enterprise_id).filter(Boolean) || [],
              ),
            ]

      // Une erreur ou une réponse tronquée ne prouvent pas l'absence d'horaire.
      // Une erreur de lecture détectée rend les résultats et l'export indisponibles.
      const allSchedules = await FeatureService.loadSchedules(enterpriseIds, {
        strict: true,
        verifierComplet: true,
      })

      // Resolve settings per company; never apply one company's rates to another.
      const settingsByEnterprise = new Map()
      const loadedHolidayMap = new Map()
      await Promise.all(
        enterpriseIds.map(async (entId) => {
          settingsByEnterprise.set(
            entId,
            targetEnterpriseId !== 'all'
              ? overtimeSettings
              : await FeatureService.getOvertimeSettings(entId),
          )
          // Sequential dates bound provider concurrency to the number of enterprises.
          for (const date of dates) {
            const holiday = await HolidayService.isHoliday(entId, date)
            if (holiday) loadedHolidayMap.set(`${entId}:${date}`, holiday)
          }
        }),
      )

      // ══════════════════════════════════════════════════════════
      // ✅ NOUVEAU : Charger les plannings employés en une requête
      // ══════════════════════════════════════════════════════════
      const employeeIds = employees?.map((e) => e.id) || []

      const allEmployeeSchedules = employeeIds.length
        ? await loadOvertimeRows(
            supabase
              .from('employee_schedules')
              .select('*, work_schedules(*)')
              .in('employee_id', employeeIds)
              .eq('is_active', true)
              .order('id'),
          )
        : []

      const employeeScheduleMap = new Map()
      ;(allEmployeeSchedules || []).forEach((es) => {
        employeeScheduleMap.set(es.employee_id, es)
      })

      // Tant que le moteur légal n'intègre pas les exceptions datées, ne pas
      // calculer ni exporter des heures sup depuis l'affectation récurrente.
      const exceptionsParEmploye = new Map()
      const personnesHorairesDatees = (employees || []).filter((e) => e?.enterprises?.module_planning === true && e?.enterprises?.module_heures_supplementaires !== false && e?.enterprise_id)
      if (personnesHorairesDatees.length && dates.length) {
        const lectureExceptions = await chargerExceptionsHoraireDatees(supabase, personnesHorairesDatees, dates[0], dates[dates.length - 1])
        const lignes = Object.values(lectureExceptions.parEmploye || {})
        if (lignes.some((p) => p.statut !== 'disponible')) {
          throw new Error('Exceptions horaires indisponibles ou incomplètes. Aucun calcul ni export ne peut être confirmé.')
        }
        Object.entries(lectureExceptions.parEmploye || {}).forEach(([employeeId, lecture]) => {
          exceptionsParEmploye.set(employeeId, lecture.jours || {})
        })
      }

      /*  🚧 ROUND 185 — LE PLAFOND JOURNALIER VIENT DU PAYS (art. 146).
          ⚠️ Le calcul appliquait un seuil de 8 h qu'AUCUN texte béninois ne
             prévoit, et facturait « 8 h 52 d'heures sup » une journée de
             16 h 53 alors que la loi plafonne à 12 h. Le plafond se lit
             maintenant dans la fiche pays, par entreprise — jamais une
             constante du produit. */
      const paysParEntreprise = new Map()
      const plafondParEntreprise = new Map()
      ;(entreprises || []).forEach((e) => {
        paysParEntreprise.set(e.id, e.country_code || null)
        plafondParEntreprise.set(
          e.id,
          resoudrePlafondJournalier(e.country_code, settingsByEnterprise.get(e.id)?.plafond_journalier_heures ?? null),
        )
      })

      // ══════════════════════════════════════════════════════════

      const results =
        dates
          .flatMap((dateStr) =>
            (employees || []).map((employee) => {
              const empAttendances =
                attendances?.filter((a) => a.employee_id === employee.id) || []

              const totalSecondes = overtimeWorkedSeconds(
                empAttendances,
                dateStr,
              )

              // ══════════════════════════════════════════════════════
              // ✅ APPEL UNIQUE AU MOTEUR CENTRAL
              // ══════════════════════════════════════════════════════
              const holiday =
                loadedHolidayMap.get(`${employee.enterprise_id}:${dateStr}`) ||
                null

              const planningEmploye = employeeScheduleMap.get(employee.id) || null
              const exceptionJour = exceptionsParEmploye.get(employee.id)?.[dateStr]
              const planningDate = appliquerExceptionHoraireAuPlanning(planningEmploye, exceptionJour, dateStr)
              let overtime = FeatureService.calculateOvertimeForEmployeeDay({
                totalWorkedSeconds: totalSecondes,
                employeeSchedule: planningDate,
                enterpriseId: employee.enterprise_id,
                dateStr,
                allSchedules,
                overtimeSettings: settingsByEnterprise.get(
                  employee.enterprise_id,
                ),
                holiday,
                //  ⚖️ Le pays de CETTE entreprise, pas celui de l'écran.
                countryCode: paysParEntreprise.get(employee.enterprise_id) || null,
                plafondJourEntreprise: plafondParEntreprise.get(employee.enterprise_id)?.valeur ?? null,
              })
              // Un objet d'affectation sans aucun jour ouvré résolu ne prouve
              // pas que le seuil contractuel du jour est zéro. Ne pas convertir
              // ce manque de planning en HS sur la totalité de la présence.
              const joursPlanifies = planningDate?.use_custom_hours
                ? planningDate.custom_work_days
                : planningDate?.work_schedules?.work_days
              const absenceDeJoursPlanifies = !holiday && (
                (overtime.thresholdSource === 'employee_non_work_day'
                  && Array.isArray(joursPlanifies) && joursPlanifies.length === 0
                  && !exceptionJour)
                // Si aucun planning n'est résolu et que le moteur a malgré tout
                // renvoyé zéro comme seuil, c'est un manque de donnée, pas une
                // confirmation que toute présence est une heure supplémentaire.
                || (Number(overtime.contractualSeconds) === 0
                  && !planningDate && !overtime.appliedSchedule)
                // Quand le module Planning est désactivé, une grille générale
                // trouvée dans la base n'est pas une affectation exploitable
                // pour cet employé. Le moteur la classait à tort « jour non
                // travaillé » et appliquait zéro comme seuil.
                || (overtime.thresholdSource === 'non_work_day'
                  && employee.enterprises?.module_planning !== true
                  && !planningDate)
              )
              if (absenceDeJoursPlanifies) {
                overtime = {
                  ...overtime,
                  refus: true,
                  refusReason: 'planning_or_daily_threshold_unavailable',
                  overtimeSeconds: 0,
                  overtimeMajorSeconds: 0,
                  totalOvertimeSeconds: 0,
                  contractualSeconds: null,
                  thresholdSource: 'none',
                  rateApplied: null,
                  rateMajorApplied: null,
                  hasOvertime: false,
                }
              }
              // Le moteur réel renvoie toujours un objet, mais une régression
              // ou un adaptateur incomplet ne doit pas provoquer un accès
              // implicite à `undefined.appliedSchedule` ni produire un export partiel.
              if (!overtime || typeof overtime !== 'object' || Array.isArray(overtime)) {
                throw new Error('Résultat du calcul des heures supplémentaires indisponible.')
              }

              return {
                employee,
                dateStr,
                totalSecondes,
                overtime,
                schedule: overtime.appliedSchedule ?? null,
                attendanceCount: empAttendances.length,
                isHoliday: !!holiday,
                holidayName: holiday?.name || null,
              }
            }),
          )
          //  ⚠️ Un jour REFUSÉ reste visible même s'il n'a pas d'heures
          //     calculables : le faire disparaître cacherait justement ce que
          //     l'utilisateur doit corriger.
          .filter((r) => r.totalSecondes > 0 || r.overtime?.refus)
          .sort(
            (a, b) =>
              (b.overtime.totalOvertimeSeconds || 0) -
              (a.overtime.totalOvertimeSeconds || 0),
          ) || []

      const periodesAnnuelles = await periodesAnnuellesPromise
      if (request === requestId.current) {
        setOvertimeData(results)
        setDureesAnnuelles(periodesAnnuelles)
        setEmployesAvecPeriode(employesAvecPeriode)
        setHeuresContractuellesParEmploye(contrats)
      }
    } catch (error) {
      console.error('Erreur chargement heures sup:', error)
      if (request === requestId.current)
        setLoadError(
          'Impossible de charger les données nécessaires. Réessayez pour obtenir des résultats fiables.',
        )
    }
    if (request === requestId.current) setLoading(false)
  }

  // Save settings
  /*  ⚠️ L'AVIS DE SAUVEGARDE VIT DANS LE TIROIR, PAS DANS UN TOAST.
      Défaut vu le 13/12/2026 : les refus partaient en `toast` (`top-center`,
      z-index de la bibliothèque) et le tiroir des règles est une `<dialog>`
      modale, peinte dans la couche supérieure du navigateur. Le message
      s'affichait DONC DERRIÈRE la modal — visible à travers le voile, illisible
      par-dessus. Un message que l'utilisateur ne voit pas n'est pas un message.
      Ici, l'avis est rendu DANS le corps du tiroir, au-dessus du pied, et il
      porte trois choses : ce qui n'a pas été enregistré, pourquoi, et quoi
      corriger. Il porte aussi la réussite — parce que « ça a marché » est
      exactement la question qu'on se pose après avoir cliqué.
      ⚠️ `role="alert"` : un refus doit être annoncé, pas seulement peint. */
  const [avisReglages, setAvisReglages] = useState(null)
  /*  L'avis meurt avec la saisie qui l'a fait naître : corriger le champ
      efface le reproche. Un message qui reste après la correction fait douter
      de la correction elle-même — et un « Enregistré » qui survit à une
      nouvelle frappe décrirait un état qui n'est plus vrai.
      ⚠️ On ne met PAS l'avis dans un `useEffect` sur le formulaire : un effet
      s'exécute après le rendu, donc un clic de sauvegarde suivi d'un rendu
      aurait effacé son propre message. L'effacement est un GESTE, écrit là où
      la frappe a lieu. */
  const setSettingsFormEtEffacerAvis = (maj) => {
    setAvisReglages(null)
    setSettingsForm(maj)
  }

  /*  Un refus renvoie au CHAMP, pas au tiroir : la personne doit relire la
      ligne que le pays refuse, sans la chercher. */
  useEffect(() => {
    if (avisReglages?.champ) document.getElementById(avisReglages.champ)?.focus()
  }, [avisReglages])

  /*  ⚠️ UNE SEULE PORTE DE SORTIE POUR LE TIROIR (14/12/2026).
      Défaut signalé, capture à l'appui : « je tape un chiffre en dessous du
      taux légal, tu dis que tu n'enregistres pas, je sors de la modal, je
      reviens, et le chiffre que j'ai tapé est encore là ».
      ⚠️ La cause : le formulaire n'est rempli qu'UNE fois, au montage de la
         page (`setSettingsForm(complet?.settings)`). Fermer puis rouvrir le
         tiroir ne relisait rien : la valeur refusée restait dans l'état, en
         face d'une base où elle n'avait jamais été écrite. L'écran montrait
         donc un réglage qui n'existait pas — le pire des deux mondes.
      ⚠️ Et le fondateur a été plus précis que moi : un chiffre SOUS LE PLANCHER
         ne doit pas survivre à la sortie « pour la simple raison qu'il est en
         dessous, donc on ne l'enregistre pas ». On ne se contente donc pas de
         relire la base : on efface aussi tout ce que la loi a refusé.
      ⚠️ `fermerReglages` est la seule porte : la croix, « Annuler », « Fermer »,
         Échap et le clic extérieur y passent. Sept sorties qui oublieraient
         chacune une ligne, c'est six occasions de laisser un refus à l'écran. */
  const fermerReglages = () => {
    const enregistres = overtimeSettings && typeof overtimeSettings === 'object'
      ? overtimeSettings
      : {}
    setSettingsForm({ ...enregistres })
    setAvisReglages(null)
    setShowSettingsModal(false)
  }

  const handleSaveSettings = async () => {
    /*  ⚠️ L'AVIS MEURT AU CLIC, PAS À LA FRAPPE SUIVANTE (13/12/2026).
        Défaut signalé : « quand je clique sur sauvegarde tu dis tout le temps
        rien n'a été enregistré ». Une partie du « tout le temps » venait de là :
        le refus du clic précédent était ENCORE à l'écran, identique, si bien
        qu'un second clic semblait produire le même message. L'effacer d'abord
        garantit que ce qu'on lit vient du clic qu'on vient de faire. */
    setAvisReglages(null)
    const enterpriseId =
      admin.role === 'super_admin'
        ? selectedEntrepriseId
        : admin.selectedEnterprise?.id || admin.enterprise_id

    if (!enterpriseId || enterpriseId === 'all') {
      setAvisReglages({
        ton: 'refus',
        titre: 'Rien n’a été enregistré — aucune entreprise sélectionnée',
        raison: 'Les réglages s’enregistrent entreprise par entreprise : choisissez-en une dans le sélecteur.',
      })
      return
    }

    const fields = [
      ['overtime_major_after_hours', 0.5, 8],
      ['rate_normal', 0.01, Infinity],
      ['rate_major', 0.01, Infinity],
      ['rate_sunday', 0.01, Infinity],
      ['rate_holiday', 0.01, Infinity],
    ]
    /*  ⚠️ NOMMER LE CHAMP, PAS « VÉRIFIEZ LES VALEURS » (13/12/2026).
        Défaut signalé : « tu dis tout le temps rien n'a été enregistré, donc
        on ne comprend pas ». Un message qui ne nomme pas la ligne fautive
        oblige à relire sept champs. On regarde donc LESQUELS sont fautifs et
        on les cite — et s'il y en a plusieurs, on les compte. */
    const LIBELLES_CHAMPS = {
      overtime_major_after_hours: 'Palier avant taux majoré (0,5 à 8 h)',
      rate_normal: 'Taux normal',
      rate_major: 'Taux majoré',
      rate_sunday: 'Taux dimanche',
      rate_holiday: 'Taux jours fériés',
    }
    const fautifs = fields
      .filter(([key, min, max]) => (
        settingsForm[key] != null
        && (settingsForm[key] === ''
          || !Number.isFinite(settingsForm[key])
          || settingsForm[key] < min
          || settingsForm[key] > max)
      ))
      .map(([key]) => LIBELLES_CHAMPS[key])
    if (fautifs.length > 0) {
      setAvisReglages({
        ton: 'refus',
        titre: fautifs.length === 1
          ? `Rien n’a été enregistré — ${fautifs[0]}`
          : `Rien n’a été enregistré — ${fautifs.length} champs à corriger`,
        raison: `${fautifs.join(', ')} : les taux doivent être strictement positifs, et le palier compris entre 0,5 et 8 heures.`,
        champ: `ot-${fields.find(([k, min, max]) => (
          settingsForm[k] != null
          && (settingsForm[k] === '' || !Number.isFinite(settingsForm[k])
            || settingsForm[k] < min || settingsForm[k] > max)
        ))[0]}`,
      })
      return
    }
    /*  🚧 LE PLAFOND JOURNALIER — validé AVANT d'atteindre la base.
        ⚠️ Une valeur au-dessus du plafond légal n'est PAS une erreur de
           saisie : c'est un refus de principe. On laisse passer la sauvegarde
           (l'entreprise peut aussi choisir de baisser), mais on prévient que
           la valeur du pays sera appliquée à la place. La règle vit dans
           `resoudrePlafondJournalier`, pas ici — un écran ne décide pas du droit. */
    /*  ⚠️ `null` N'EST PAS UN ZÉRO (14/12/2026).
        Défaut signalé, capture à l'appui : on change un TAUX, on clique
        Sauvegarder, et le tiroir répond « Rien n'a été enregistré — plafond
        journalier ». Or personne n'avait touché au plafond.
        ⚠️ La cause : `null` est la valeur LÉGITIME du plafond quand
           l'entreprise laisse celui du pays (le champ dit « laisser vide pour
           8 h »), et le service la relit telle quelle. `Number(null)` vaut 0,
           donc mon garde-fou y voyait une saisie de zéro — et refusait une
           sauvegarde qui n'avait rien à voir avec lui.
        ⚠️ On ne juge donc QUE ce qu'un humain a tapé : `null`, absent, ou vide
           veulent dire « plafond du pays », et ça ne bloque rien. */
    if (settingsForm.plafond_journalier_heures !== undefined
        && settingsForm.plafond_journalier_heures !== null
        && settingsForm.plafond_journalier_heures !== '') {
      const demande = Number(settingsForm.plafond_journalier_heures)
      if (!Number.isFinite(demande) || demande <= 0) {
        /*  ⚠️ Ici on est sûr qu'une valeur a été TAPÉE (ni null, ni vide) : un
            zéro explicite reste une faute de saisie, et elle se refuse. */
        setAvisReglages({
          ton: 'refus',
          titre: 'Rien n’a été enregistré — plafond journalier',
          raison: 'Le plafond journalier doit être un nombre d’heures strictement positif.',
          champ: 'ot-plafond_journalier_heures',
        })
        return
      }
      const resolu = resoudrePlafondJournalier(
        plafondPays ? (entreprises.find((e) => e.id === enterpriseId)?.country_code || null) : null,
        demande,
      )
      if (resolu.refus) {
        setAvisReglages({
          ton: 'refus',
          titre: 'Rien n’a été enregistré — plafond au-dessus du maximum légal',
          raison: resolu.refus.motif,
          champ: 'ot-plafond_journalier_heures',
        })
        return
      }
    }

    //  Une case cochée sans seuil valide produirait une alerte fantôme : on
    //  refuse la sauvegarde plutôt que d'enregistrer un réglage inopérant.
    if (settingsForm.alerte_hebdo_activee === true) {
      const seuil = Number(settingsForm.weekly_threshold)
      if (!Number.isFinite(seuil) || seuil <= 0 || seuil > 168) {
        setAvisReglages({
          ton: 'refus',
          titre: 'Rien n’a été enregistré — seuil d’alerte hebdomadaire',
          raison: 'Indiquez un seuil entre 1 et 168 heures pour activer l’alerte, ou décochez la case.',
          champ: 'ot-weekly_threshold',
        })
        return
      }
    }
    /*  ⚖️ LE PLANCHER LÉGAL SE PRONONCE AU CLIC, PAS APRÈS LA BASE (14/12/2026).
        Demande du fondateur, mot pour mot :
          · « quand on baisse le taux (ou remplit un taux) qui est en dessous
            du taux légal, tu avertis — c'est bien — MAIS NE SAUVEGARDE PAS, et
            dis à l'utilisateur que tu ne sauvegardes et tu dis la raison » ;
          · « quand le taux est au-dessus, et que l'utilisateur clique sur
            sauvegarder, SAUVEGARDE VRAIMENT et informe-le ».
        ⚠️ Avant, l'écran laissait partir la requête et c'est la base qui
           refusait (`sous_plancher_legal`). Le résultat était juste, mais le
           refus arrivait après un aller-retour réseau : un écran qui a déjà la
           réponse n'a pas à la demander à distance, et une coupure réseau
           aurait transformé un refus de la loi en « erreur de sauvegarde ».
        ⚠️ Et la phrase est au PRÉSENT : « je n'enregistre pas », pas « rien ne
           sera enregistré sous ce seuil » au futur — qui laissait croire que CE
           clic-ci avait peut-être écrit quelque chose.
        ⚠️ On ne refuse QUE là où la loi est lue. Pays sans référentiel : aucun
           plancher, aucun refus, et la valeur passe telle quelle — c'est déjà
           ce que dit `planchersDuPays`. */
    if (planchersMajorations) {
      const CHAMP_PAR_CLE_LOI = {
        rate_normal: { champ: 'ot-rate_normal', libelle: 'Taux normal' },
        rate_major: { champ: 'ot-rate_major', libelle: 'Taux majoré' },
        rate_sunday: { champ: 'ot-rate_sunday', libelle: 'Taux dimanche' },
        rate_holiday: { champ: 'ot-rate_holiday', libelle: 'Taux jours fériés' },
      }
      const sousPlancher = []
      for (const [cle, cible] of Object.entries(CHAMP_PAR_CLE_LOI)) {
        const borne = planchersMajorations.plancher(cle)
        const saisi = settingsForm[cle]
        if (!borne || saisi === '' || saisi === null || saisi === undefined) continue
        if (!Number.isFinite(Number(saisi))) continue
        if (Number(saisi) < borne.valeur) {
          sousPlancher.push({
            ...cible,
            saisi: Number(saisi),
            plancher: borne.valeur,
            article: borne.article,
          })
        }
      }
      if (sousPlancher.length > 0) {
        const nomPays = paysDeLEntreprise?.country_code || 'la fiche pays'
        const un = sousPlancher[0]
        setAvisReglages({
          ton: 'refus',
          titre: sousPlancher.length === 1
            ? `Je n’enregistre pas — ${un.libelle.toLowerCase()} sous le minimum légal`
            : `Je n’enregistre pas — ${sousPlancher.length} taux sous le minimum légal`,
          raison: sousPlancher
            .map((x) => `${x.libelle} : ${x.saisi} % est inférieur au minimum légal de ${x.plancher} %`
              + (x.article ? ` (${x.article})` : '')
              + '.')
            .join(' ')
            + ` Rien n’a été écrit en base : la loi de ${nomPays} l’interdit,`
            + ' et ce refus vient d’elle, pas du produit.'
            + (sousPlancher.length === 1
              ? ` Passez à ${un.plancher} % ou plus pour enregistrer.`
              : ''),
          champ: un.champ,
        })
        return
      }
    }

    if (savingSettings) return
    setSavingSettings(true)
    try {
      /*  🚧 ROUND 186 — CE QUE L'ÉCRAN N'AFFICHE PAS NE S'ÉCRIT PAS.
          ⚠️ `settingsForm` contient TOUJOURS `daily_threshold` : la lecture le
             remplit avec les défauts fusionnés, même quand le champ a disparu
             de l'écran parce que le pays décompte à la semaine. Le transmettre
             tel quel aurait suffi à réécrire 8 en base à chaque sauvegarde —
             le `|| 8` serait revenu par la porte du formulaire.
          ⚠️ On retire donc explicitement les clés que cet écran ne montre pas
             dans ce cas. Retirées du payload, elles ne sont pas écrites, et la
             ligne en base garde la valeur qu'un humain a posée. */
      const chargeUtile = decompteHebdoPays
        ? Object.fromEntries(
          Object.entries(settingsForm).filter(
            ([cle]) => cle !== 'daily_threshold' && cle !== 'daily_threshold_major',
          ),
        )
        : settingsForm

      const resultat = await FeatureService.saveOvertimeSettings(
        enterpriseId,
        chargeUtile,
      )

      //  ⚖️ LE PLANCHER LÉGAL PARLE AVANT LE « OK » (round 149).
      //  Un refus n'est pas une panne : c'est le pays qui impose un minimum.
      //  On affiche le chiffre saisi, le plancher, et la source — jamais
      //  « erreur lors de la sauvegarde », qui ferait croire à un bug.
      if (resultat && resultat.ok === false) {
        /*  ⚖️ LE REFUS NOMME LE TAUX ET SON CHIFFRE (13/12/2026).
            ⚠️ Avant : le titre était « Rien n'a été enregistré », IDENTIQUE au
               plafond vide et à la panne réseau, et le focus partait toujours
               sur `ot-rate_normal` — même quand c'était le taux des jours
               fériés que la loi refusait. On lit donc le manquement renvoyé par
               le module et on écrit SON libellé, SON chiffre, SON plancher.
            ⚠️ Plusieurs manquements = plusieurs lignes. Un refus qui n'en cite
               qu'un oblige à trois allers-retours pour trouver les trois. */
        const manquements = Array.isArray(resultat.manquements) ? resultat.manquements : []
        const CHAMP_PAR_CLE = {
          rate_normal: 'ot-rate_normal',
          rate_major: 'ot-rate_major',
          rate_sunday: 'ot-rate_sunday',
          rate_holiday: 'ot-rate_holiday',
        }
        const premier = manquements[0]
        const defaut = resultat.motif === 'pays_absent'
          ? null
          : (premier ? CHAMP_PAR_CLE[premier.cle] : null)
        setAvisReglages({
          ton: 'refus',
          titre: manquements.length === 0
            ? 'Rien n’a été enregistré — la sauvegarde a été refusée'
            : (manquements.length === 1
              ? `Rien n’a été enregistré — ${premier.libelle}`
              : `Rien n’a été enregistré — ${manquements.length} taux sous le plancher`),
          raison: (manquements.length > 0
            ? manquements.map(messageNonConformite).join(' ')
            : (resultat.message || 'La sauvegarde a été refusée.'))
            + (manquements.length > 0
              ? ` La loi du pays l’emporte : ce refus vient de ${paysDeLEntreprise?.country_code || 'la fiche pays'}, il ne vient pas du produit.`
              : ''),
          champ: defaut,
        })
        return
      }

      /*  ⚠️ LA RÉUSSITE RESTE DANS LE TIROIR, PUIS LE TIROIR SE FERME.
          On ne ferme plus l'écran sur un silence : l'avis dit « enregistré »,
          et c'est LUI qu'on lit avant que la fenêtre ne parte. Le tiroir se
          ferme ensuite, une fois la phrase lue — un écran qui se referme
          instantanément réussit exactement comme il échoue : sans un mot. */
      /*  ⚠️ LE SUCCÈS DIT CE QUI A ÉTÉ ÉCRIT (13/12/2026).
          « Enregistré » seul ne permet pas de vérifier qu'on a écrit ce qu'on
          croyait — surtout après des refus répétés. On cite donc les quatre
          taux enregistrés et l'heure, et on distingue un taux relevé au
          plancher d'un taux accepté tel quel. */
      const releves = Array.isArray(resultat?.manquements) ? resultat.manquements : []
      const enregistres = `Taux enregistrés : ${settingsForm.rate_normal ?? '—'} % / ${settingsForm.rate_major ?? '—'} % / ${settingsForm.rate_sunday ?? '—'} % / ${settingsForm.rate_holiday ?? '—'} %.`
      setAvisReglages({
        ton: 'succes',
        titre: `Enregistré à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`,
        /*  ⚠️ LE SUCCÈS DIT AUSSI QU'IL N'A RIEN RELEVÉ (14/12/2026).
            Demande du fondateur : « quand le taux est au-dessus, sauvegarde
            vraiment et informe-le ». Dire « enregistré » sans dire « tel quel »
            laisse croire à un relèvement silencieux — l'inverse exact du refus
            qu'on vient d'opposer au taux trop bas. */
        raison: releves.length > 0
          ? `${enregistres} ${releves.length} taux ont été relevés au plancher légal par le calcul.`
          : `${enregistres} Tous au-dessus du minimum légal : ils sont enregistrés tels quels,`
            + ' et le calcul comme la paie les appliqueront aux prochains bulletins.',
      })
      /*  ⚠️ CE QUI A ÉTÉ ÉCRIT EST CE QUE L'ÉCRAN MONTRE (14/12/2026).
          Le message dit « 12 % enregistrés » quand la loi a relevé un 10 tapé
          au-dessus du plancher… mais le champ, lui, gardait 10. L'écran
          annonçait donc un chiffre que la base ne contenait pas — et le champ
          devenait une seconde version de la vérité.
          ⚠️ On fusionne donc : la valeur enregistrée, corrigée de ce que les
             manquements ont relevé. Le champ suit la loi, pas la frappe.
          ⚠️ Et si le service n'a rien renvoyé de détaillé, on garde ce qu'on a
             envoyé : mieux vaut aucune correction qu'une correction inventée. */
      const corriges = { ...settingsForm }
      for (const m of releves) {
        const cle = m?.cle
        if (cle && settingsForm[cle] != null) corriges[cle] = m.plancher ?? m.valeur ?? settingsForm[cle]
      }
      setOvertimeSettings(corriges)
      setSettingsForm(corriges)
    } catch {
      setAvisReglages({
        ton: 'refus',
        titre: 'Rien n’a été enregistré',
        raison: 'Erreur réseau pendant l’enregistrement. Vos modifications sont conservées : rien n’est perdu, il faut réessayer.',
      })
    } finally {
      setSavingSettings(false)
    }
  }

  /*  ⚠️ LE GARDE-FOU A DÉMÉNAGÉ AVEC LE BOUTON (13/12/2026).
      Il vivait dans `OvertimeDashboard.exporter`, avec le bouton. Le bouton est
      passé dans le bento, donc le refus doit passer ici — sinon « Exporter CSV »
      sur une période vide produit un fichier qui n'a que ses colonnes, et
      personne ne dit pourquoi. C'est la régression que
      `overtimeBoutonsRepondeurs` a attrapée. */
  const [avisExport, setAvisExport] = useState(null)
  const exporterOuRefuser = () => {
    if (!overtimeData.length) {
      setAvisExport({
        motif: 'Rien à exporter',
        raison:
          'Aucun pointage clôturé sur la période affichée : le fichier n’aurait que ses colonnes.',
      })
      document.getElementById('ot-filtre-date')?.focus()
      return
    }
    setAvisExport(null)
    exportCSV()
  }

  const exportCSV = () => {
    const headers = [
      'Date',
      'Matricule',
      'Nom',
      'Prénom',
      'Poste',
      'Temps travaillé',
      'Seuil',
      'Heures Sup',
      'H.Sup Majorées',
      'Total H.Sup',
      'Taux Normal',
      'Taux Majoré',
    ]

    const rows = overtimeData.map((r) => [
      r.dateStr,
      r.employee.matricule,
      r.employee.last_name,
      r.employee.first_name,
      r.employee.position || '',
      formaterDureeComplete(r.totalSecondes),
      formaterDureeComplete(r.overtime.contractualSeconds || 0),
      r.overtime.hasOvertime
        ? formaterDureeComplete(r.overtime.overtimeSeconds)
        : '0',
      r.overtime.overtimeMajorSeconds
        ? formaterDureeComplete(r.overtime.overtimeMajorSeconds)
        : '0',
      r.overtime.hasOvertime
        ? formaterDureeComplete(r.overtime.totalOvertimeSeconds)
        : '0',
      r.overtime.hasOvertime ? `${r.overtime.rateApplied}%` : '',
      r.overtime.overtimeMajorSeconds ? `${r.overtime.rateMajorApplied}%` : '',
    ])

    const csvContent = [
      headers.map(csvCell).join(','),
      ...rows.map((r) => r.map(csvCell).join(',')),
    ].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `heures_sup_${dates[0]}_${dates.at(-1)}.csv`
    /*  L'ancre est AJOUTÉE au document avant le clic, puis retirée. Une ancre
          détachée ne déclenche le téléchargement que selon le navigateur — et un
          bouton qui « ne fait rien » est exactement le reproche reçu ce matin.
          Ce point n'est PAS verrouillé par un test : il n'y a pas de navigateur
          dans ce dépôt, et `URL.createObjectURL` n'existe pas en jsdom. */
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }


  /* ═══ LA BARRE ET SON RAIL — la demande du 27/11 ═══
      Une seule fabrique de sections pour toutes les pages de l'admin : cette
      page ne se décrit pas une navigation, elle la demande. La rubrique
      « Heures supplémentaires » y figure déjà (`sectionsNavAdmin.js`), gardée
      par `module_heures_supplementaires` — le rail s'allume donc ici tout seul,
      et le jour où la liste change, cette page suit sans y toucher.

      `moduleActif` : pour le super_admin, tout est montré — la page voisine
      s'ouvre par SA propre porte, pas par un grisonnement décidé ici. Pour un
      compte d'entreprise, c'est la ligne lue en base qui décide. */
  const sectionsNav = sectionsNavAdmin({
    admin,
    moduleActif: (champ) => {
      if (admin?.role === 'super_admin') return true
      const propre = admin?.selectedEnterprise?.id || admin?.enterprise_id
      const ligne = entreprises.find((e) => e.id === propre)
      return Boolean(ligne?.[champ])
    },
  })
  const nomAdmin =
    `${admin?.first_name || ''} ${admin?.last_name || ''}`.trim() ||
    admin?.name ||
    admin?.email ||
    'Administrateur'
  /*  L'entreprise que la pastille du rail doit montrer. Pour un compte
      d'entreprise, la liste n'a qu'une ligne et le filtre de l'en-tête reste à
      `null` : on retombe donc sur cette ligne, sinon la pastille s'éteindrait
      sans un mot (la leçon est la même qu'à la page Absences). */
  const entrepriseActive =
    entreprises.find((e) => e.id === selectedEntrepriseId) ||
    (admin?.role !== 'super_admin' ? entreprises[0] : null) ||
    null

  /*  Le rail change d'entreprise comme le filtre de l'en-tête : la même
      séquence, pas un second chemin — un `requestId` qui ne s'incrémenterait pas
      ici laisserait la réponse en retard de la période précédente écrire sur la
      nouvelle. Le tiroir des règles se referme avec le changement : ses champs
      portent les réglages de l'entreprise que l'on quitte. */
  const surEntreprise = (choix) => {
    const id = typeof choix === 'string' ? choix : choix?.id || null
    if (id === selectedEntrepriseId) return
    requestId.current++
    setOvertimeData([])
    setLoading(true)
    setSelectedEntrepriseId(id)
    /*  ⚠️ Ici on ne « revient » pas aux valeurs enregistrées : elles sont
        celles de l'ENTREPRISE QU'ON QUITTE. On vide, et le rechargement qui
        suit l'entreprise remplit avec les siennes. Garder l'ancienne ligne
        ferait écrire les taux d'une société sur une autre. */
    setSettingsForm({})
    setAvisReglages(null)
    setShowSettingsModal(false)
  }

  /*  ⚖️ LE CONSTAT DES HEURES COMPLÉMENTAIRES (round 190).
      ⚠️ Il se calcule à partir des lignes DÉJÀ rendues par le moteur : cet
         écran ne reconstruit aucune semaine, il relit un total de secondes.
         Le calcul vit dans `constatHeuresComplementaires` — un écran ne
         décide pas du droit, il l'affiche.
      ⚠️ `useMemo` ET PAS une affectation nue : recalculer ce regroupement à
         chaque rendu (il y en a beaucoup, cette page est animée) ferait
         clignoter le tri par gravité. */
  const constatComplementaires = useMemo(
    () => constatHeuresComplementaires({
      lignes: overtimeData,
      paysParEntreprise: new Map(
        (entreprises || []).map((e) => [e.id, e.country_code || null]),
      ),
      heuresContractuellesParEmploye,
      /*  ⚖️ ROUND 193 — LE CONSTAT REÇOIT LE TAUX POUR NE PAS MENTIR.
          ⚠️ Sans lui, l'encadré affirmait « comptées et non valorisées »
             pendant que le bulletin payait le taux. Le constat ne calcule
             toujours aucun montant : il dit seulement si un taux existe, sur
             quoi il repose, et depuis quand personne n'a relu le texte. */
      tauxHeuresComplementaires: tauxActuel,
    }),
    [overtimeData, entreprises, heuresContractuellesParEmploye, tauxActuel],
  )

  return (
    <CoqueAdmin
      sidebar={
        <SidebarUnique
            admin={admin}
            sections={sectionsNav}
          nomAdmin={nomAdmin}
          initialeAdmin={
            (admin?.first_name || nomAdmin || 'A').charAt(0).toUpperCase()
          }
          darkMode={darkMode}
          surTheme={toggleTheme}
          surDeconnexion={() => {
            localStorage.removeItem('admin')
            localStorage.removeItem('last_enterprise_id')
            navigate('/login')
          }}
          entreprises={entreprises}
          entrepriseActive={entrepriseActive}
          surEntreprise={surEntreprise}
        />
      }
    >
    <div className="ot-page">
      {/*  ⚠️ UN SEUL TITRE, ET LA PLANCHE DE PAIE COMME RÉFÉRENCE (13/12/2026).
          La veille, j'avais posé un rang de trois tuiles dans un cadre de
          tissu. Retour : « je ne valide pas ». Ce qui est demandé, c'est le
          rendu de Paie & Fiscalité — le bogolan qui entoure, deux étages, le
          bouton retour rond au contour d'encre, le double feutre sous le titre.
          `EnTeteBento` reprend donc l'anatomie de `pw-cadre`. */}
      <EnTeteBento
        titre="Heures supplémentaires"
        detail={detailEntete}
        pays={entrepriseActive?.country_code || null}
        devise={entrepriseActive?.currency || null}
        entreprise={entrepriseActive}
        action={{
          libelle: 'Exporter CSV',
          onClick: exporterOuRefuser,
          desactive: loading || !!loadError,
        }}
        sous={{ modules: 'Heures supplémentaires' }}
        notifications={pointagesNonLus}
        notificationsDisponibles={pointagesDisponibles}
        clignotement={clignotementVoyants}
        modeSignal={modeSignal}
        messageSignal={pointagesDisponibles === true ? messageMessager(notificationsVoyant, 'heures') : null}
        cibleSignal={pointagesDisponibles === true ? cibleMessager(notificationsVoyant, 'heures', entrepriseActiveId) : null}
        onConsulterSignal={(cible) => {
          if (cible.path.split(/[?#]/)[0] !== '/heures-supplementaires') { navigate(cible.path); return }
          if (cible.date) { setSelectedDate(cible.date); setViewMode('daily') }
          rejoindreListeMessager('.ot-list, .ot-main')
        }}
        cleSignal={JSON.stringify([admin?.id, entrepriseActiveId, 'heures', notificationsVoyant.filter(n => !n.read && notificationPointageOuHeures(n)).map(n => n.key).sort()])}
      />
      <AssistantSearchSlot />
      {/*  L'avis reste SOUS l'en-tête, à l'endroit où il tombe quand on clique :
          le poser dans le bento ferait bouger le tissu à chaque message. */}
      {avisExport && (
        <p className="ot-controle-indisponible ot-avis ot-avis--entete" role="status">
          <strong className="ot-controle-mot">{avisExport.motif}</strong>
          <span>{avisExport.raison}</span>
        </p>
      )}
      <main className="ot-main">
        {!accessChecked ? (
          <OvertimeLoadingScreen checkingAccess />
        ) : !hasAccess ? (
          <BlocAccesRefuse diagnostic={diagnostic} onRetour={() => navigate('/pointages')} />
        ) : (
          <>
            {/*  ⚖️ LE RECALCUL — RÉSERVÉ AU SUPER_ADMIN.
                 ⚠️ Il réécrit la paie de TOUTES les entreprises béninoises :
                    ce n'est pas une action d'entreprise, c'est une action de
                    plateforme. Un administrateur d'entreprise ne voit même pas
                    le bouton — et le service, lui, ne dépend pas de l'écran. */}
            {admin?.role === 'super_admin' && (
              <RecalculBenin
                preparer={async () => {
                  //  ⚠️ Aucune entreprise n'est passée : le périmètre vient du
                  //     pays, pas de l'écran. C'est là que « ne concerne que
                  //     les entreprises enregistrées au Bénin » est appliqué.
                  return recalculerEntreprisesBenin()
                }}
                appliquer={(lignes) => appliquerRecalcul({
                  lignes,
                  rectifier: rectifierBulletin,
                  regulariserBaisse: true,
                  construireChamps: (l) => construireChampsRectification(l, {
                    original: l.originalComplet || {},
                    enterprise: entreprises.find((e) => e.id === l.enterpriseId) || {},
                  }),
                })}
              />
            )}
            {/*  ⚖️ ROUND 190 — CE QUE LE CONTRAT CHANGE AU CONSTAT.
                 Le constat est rendu par un composant à part : il se teste
                 sur ses vraies données, sans monter les cinq lectures de
                 cette page. Un écran qui ne peut pas être testé finit par ne
                 plus être vérifié du tout. */}
            <ConstatHeuresComplementaires constat={constatComplementaires} />

            {/*  ⚖️ ROUND 191 — LE TAUX SE SAISIT LÀ OÙ IL SE LIT.
                 ⚠️ Ce bloc existait dans le round 191 sous forme de module
                    testé, mais AUCUN écran ne le montait : c'est exactement la
                    dette qu'on vient de payer (une règle déclarée et jamais
                    branchée). Il est donc monté ici, à côté du constat qu'il
                    explique — pas dans un écran qui ne le calcule pas. */}
            {!tauxErreur && (admin?.role === 'super_admin' || entrepriseActiveId) ? (
              <TauxHeuresComplementaires
                tauxActuel={tauxActuel}
                desactive={Boolean(tauxErreur)}
                onEnregistrer={async (saisie) => {
                  const r = await enregistrerTaux({
                    entrepriseId: entrepriseActiveId,
                    saisie,
                  })
                  //  ⚠️ Un refus de la base doit REMONTER au composant, qui
                  //     l'affiche tel quel : l'avaler ici ferait croire à un
                  //     enregistrement réussi.
                  if (!r.ok) throw new Error(r.motif)
                  const relu = await tauxALaDate({ entrepriseId: entrepriseActiveId })
                  if (relu.ok) setTauxActuel(relu.taux)
                }}
              />
            ) : null}

            {/*  ⚖️ ROUND 198 — L'ÉCRAN QUI MANQUAIT À L'ACTE.
                ⚠️ Il est monté À CÔTÉ du taux, pas ailleurs : c'est le même
                   objet (ce taux, ce fondement), et le séparer obligerait à
                   se souvenir de deux écrans pour une seule décision. */}
            {entrepriseActiveId || admin?.role === 'super_admin' ? (
              <ChangementFondement
                regle={tauxActuel}
                actes={actesFondement}
                role={admin?.role}
                desactive={Boolean(tauxErreur)}
                onDemander={async (saisie) => {
                  const r = await demanderChangementFondement({
                    entrepriseId: entrepriseActiveId,
                    ...saisie,
                  })
                  if (!r.ok) throw new Error(r.motif)
                  const relus = await actesDeChangementFondement({ entrepriseId: entrepriseActiveId })
                  if (relus.ok) setActesFondement(relus.actes)
                }}
                onConfirmer={async (acte) => {
                  const r = await confirmerEtNotifier({ acteId: acte.id, accepter: true })
                  if (!r.ok) throw new Error(r.motif)
                  const relus = await actesDeChangementFondement({ entrepriseId: entrepriseActiveId })
                  if (relus.ok) setActesFondement(relus.actes)
                }}
                onRefuser={async (acte, { motif }) => {
                  const r = await confirmerEtNotifier({ acteId: acte.id, accepter: false, motif })
                  if (!r.ok) throw new Error(r.motif)
                  const relus = await actesDeChangementFondement({ entrepriseId: entrepriseActiveId })
                  if (relus.ok) setActesFondement(relus.actes)
                }}
                onAppliquer={async (acte, { sansConfirmation, motif }) => {
                  /*  ⚠️ ON APPELLE LA VARIANTE NOTIFIANTE, JAMAIS `appliquer`
                      seul : une application silencieuse est exactement le
                      défaut que ce round ferme. */
                  const r = await appliquerEtNotifier({
                    acteId: acte.id, sansConfirmation, motif,
                  })
                  if (!r.ok) throw new Error(r.motif)
                  const relus = await actesDeChangementFondement({ entrepriseId: entrepriseActiveId })
                  if (relus.ok) setActesFondement(relus.actes)
                  const reluTaux = await tauxALaDate({ entrepriseId: entrepriseActiveId })
                  if (reluTaux.ok) setTauxActuel(reluTaux.taux)
                }}
              />
            ) : null}

            <OvertimeDashboard
              rows={overtimeData}
              dates={dates}
              dureesAnnuelles={dureesAnnuelles}
              employesAvecPeriode={employesAvecPeriode}
              mode={viewMode}
              setMode={setViewMode}
              selectedDate={selectedDate}
              setDate={setSelectedDate}
              loading={loading}
              error={loadError}
              retry={loadOvertimeData}
              enterprises={entreprises}
              enterpriseId={selectedEntrepriseId}
              setEnterprise={(id) => {
                requestId.current++
                setOvertimeData([])
                setLoading(true)
                setSelectedEntrepriseId(id)
                //  Même règle que `surEntreprise` : vider, puis relire.
                setSettingsForm({})
                setAvisReglages(null)
                setShowSettingsModal(false)
              }}
              isSuperAdmin={admin?.role === 'super_admin'}
              /*  ⚠️ « RESPONSABLE » AUSSI — MESURÉ EN BASE LE 13/12/2026.
                  La garde n'admettait que `super_admin` et `admin`. Or les deux
                  comptes qui administrent réellement EN-NOUS et la Pharmacie
                  Blanche Gomes portent le rôle `manager`, que la page des
                  comptes affiche « Responsable » : ils voyaient les heures
                  supplémentaires sans jamais pouvoir régler les seuils.
                  La base ne bloquait rien de tel — `overtime_settings` est
                  gardée par `admin_has_access_to_enterprise`, qui vérifie
                  l'APPARTENANCE, pas le rôle. Cacher le bouton à qui la base
                  laisse écrire n'est pas une protection, c'est une impasse.
                  ⚠️ `viewer` reste dehors : aucune écriture ne lui est due. */
              canEdit={['super_admin', 'admin', 'manager'].includes(admin?.role)}
              onSettings={() => { setAvisReglages(null); setShowSettingsModal(true) }}
              />
          </>
        )}
      </main>

      {showSettingsModal && (
        <OvertimeRulesDrawer
          busy={savingSettings}
          onClose={fermerReglages}
        >
          <div className="ot-rules-header">
            <div className="ot-rules-titre">
              <span className="ot-coin">
                <Settings size={20} aria-hidden="true" />
              </span>
              <div>
                <h2>Règles de calcul</h2>
                <span className="ot-aide">Configuration des seuils et taux</span>
              </div>
            </div>
            <button
              aria-label="Fermer les règles"
              disabled={savingSettings}
              onClick={fermerReglages}
              className="ch-btn-contour ot-carre"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <div className="ot-rules-body">
            <details>
              <summary>Comment les seuils sont-ils définis ?</summary>
              <div className="ot-info">
                <Info size={16} className="ot-info-icone" aria-hidden="true" />
                <div>
                  <p className="ot-info-titre">Le Planning définit le seuil de base</p>
                  <p className="ot-info-texte">
                    Les heures contractuelles sont calculées automatiquement
                    depuis le planning (ex: 08h-17h avec 1h pause = 8h de
                    seuil). Ces paramètres définissent uniquement les{' '}
                    <strong>taux de majoration</strong> et{' '}
                    <strong>l'écart déclenchant le taux majoré</strong>.
                  </p>
                </div>
              </div>
            </details>
            {/*  🚧 ROUND 185 — LE PLAFOND JOURNALIER, SÉPARÉ DU DÉCLENCHEMENT.
                ⚠️ Deux notions que le produit confondait :
                   · le DÉCLENCHEMENT (ci-dessous) décide quand une heure
                     devient supplémentaire ;
                   · le PLAFOND (ici) dit jusqu'où la loi autorise à aller.
                   Une journée au-delà du plafond n'est pas « plus d'heures
                   sup » : c'est une journée hors cadre légal. */}
            <div className="ot-rules-section">
              <h3>Plafond journalier</h3>
              {plafondPays ? (
                <>
                  <p className="ot-aide">
                    <strong>{plafondPays.valeur} h par jour</strong>
                    {plafondPays.article ? ` — ${plafondPays.article}` : ''}.
                    C'est un <strong>maximum</strong> : vous pouvez le baisser, jamais
                    le relever. Ce n'est pas un seuil de déclenchement — les
                    heures supplémentaires se décomptent à la semaine.
                  </p>
                  <div className="ot-champ">
                    <label className="ot-etiquette" htmlFor="ot-plafond_journalier_heures">
                      Votre plafond (heures) — laisser vide pour {plafondPays.valeur} h
                    </label>
                    <input
                      id="ot-plafond_journalier_heures"
                      disabled={savingSettings}
                      type="number"
                      step="0.5"
                      min="0.5"
                      max={plafondPays.valeur}
                      placeholder={String(plafondPays.valeur)}
                      value={settingsForm.plafond_journalier_heures ?? ''}
                      onChange={(e) =>
                        setSettingsFormEtEffacerAvis({
                          ...settingsForm,
                          plafond_journalier_heures:
                            e.target.value === '' ? '' : Number(e.target.value),
                        })
                      }
                      className="ot-champ-cadre"
                    />
                    <span className="ot-aide">
                      {settingsForm.plafond_journalier_heures
                        && Number(settingsForm.plafond_journalier_heures) > plafondPays.valeur
                        ? `⚠️ ${settingsForm.plafond_journalier_heures} h dépasse le plafond légal de ${plafondPays.valeur} h : ${plafondPays.valeur} h sera appliqué et le dépassement signalé.`
                        : `Au-delà de cette durée, la journée est signalée comme dépassement — elle n'est pas majorée davantage.`}
                    </span>
                  </div>
                </>
              ) : (
                <EnSavoirPlusDoc
                  entree={AIDE.HEURES_SUPPLEMENTAIRES_PLAFOND}
                  quand="pays_muet"
                  titre="Pourquoi le produit n’invente pas de plafond"
                  className="ot-aide"
                />
              )}
            </div>

            {decompteHebdoPays ? (
              /*  🚧 ROUND 186 — UN PAYS QUI DÉCOMPTE À LA SEMAINE N'A RIEN À
                  DÉCLENCHER AU JOUR.

                  ⚠️ CE QUI ÉTAIT AFFICHÉ ICI. Un champ « après combien d'heures
                     sup » et un exemple qui posait 8 h de travail contractuel
                     EN DUR : « 0h → 8h = temps contractuel ». Au Bénin, la
                     semaine légale est de 40 h (art. 142) et le décompte se fait
                     sur la semaine (art. 147) : ce champ ne déclenchait rien du
                     tout, et l'exemple décrivait une règle qui n'existe pas.
                  ⚠️ Le champ n'est pas seulement masqué : il QUITTE le
                     formulaire. Une valeur absente ne s'écrit pas, donc la ligne
                     en base garde celle qu'un humain a posée — c'est la moitié
                     du nettoyage du `|| 8`. */
              <div className="ot-rules-section">
                <h3>Déclenchement</h3>
                <p className="ot-aide">
                  Ce pays décompte les heures supplémentaires{' '}
                  <strong>à la semaine</strong> : le déclenchement est le seuil
                  hebdomadaire de {decompteHebdoPays.seuilHebdo} h
                  {decompteHebdoPays.article ? ` (${decompteHebdoPays.article})` : ''},
                  puis {decompteHebdoPays.tauxPalier1} % jusqu'à{' '}
                  {decompteHebdoPays.palier1Jusqua} h et{' '}
                  {decompteHebdoPays.tauxPalier2} % au-delà. Il n'y a pas de
                  seuil journalier de déclenchement à régler : la journée n'est
                  là que pour le plafond du dessus.
                </p>
                <EnSavoirPlusDoc
                  entree={AIDE.HEURES_SUPPLEMENTAIRES_DECOMPTE}
                  quand="pays_decompte_semaine"
                  titre="Pourquoi une journée longue ne déclenche rien"
                  className="ot-aide"
                />
                {/*  ⚖️ ROUND 191 — D'OÙ VIENT CE BARÈME, ET CE QU'ON N'A PAS PU LIRE.
                    ⚠️ Un chiffre sans provenance est un chiffre qu'on croit
                       tombé du ciel. Ici, deux provenances coexistent : la
                       fiche pays (dans le code) et le socle versionné (en
                       base). Dire laquelle a parlé évite qu'un lecteur
                       attribue à la loi ce qu'un fichier de code a écrit.
                    ⚠️ ET QUAND LA BASE N'A PAS RÉPONDU, ON LE DIT. Un
                       `socleIllisible` silencieux ferait passer le barème de
                       la fiche pour un barème vérifié. */}
                {/*  ⚠️ `phrase` EST DÉJÀ ÉCRITE PAR `baremeSocleBranche`. On ne
                    la réécrit pas ici : deux formulations finiraient par ne plus
                    dire la même chose, et c'est celle du module qui est testée. */}
                {decompteHebdoPays.origineSocle > 0 && (
                  <p className="ot-aide">
                    <strong>Provenance :</strong>{' '}
                    {decompteHebdoPays.origineSocle > 1
                      ? `${decompteHebdoPays.origineSocle} règles viennent du socle versionné`
                      : 'une règle vient du socle versionné'}
                    , avec sa source et sa date de lecture en base.
                  </p>
                )}
                <p className="ot-aide">{decompteHebdoPays.phrase}</p>
                {/*  ⚖️ ROUND 192 (R7) — L'ÂGE DES TEXTES QUI ONT FONDU CE BARÈME.
                    ⚠️ Rien n'est affiché quand aucune règle du socle n'a servi
                       (`ton: 'aucune'`) : la fiche pays n'est pas une preuve
                       lue, et lui coller une date serait un mensonge de plus. */}
                {decompteHebdoPays.fraicheurTexte && (
                  <p className="ot-aide">
                    <strong>Âge de la preuve :</strong>{' '}
                    {decompteHebdoPays.fraicheurTexte}
                  </p>
                )}
              </div>
            ) : (
              <div className="ot-rules-section">
                <h3>Déclenchement</h3>
                <div className="ot-champ">
                  <label className="ot-etiquette" htmlFor="ot-overtime_major_after_hours">
                    Après combien d'heures sup (heures)
                  </label>
                  <input
                    id="ot-overtime_major_after_hours"
                    disabled={savingSettings}
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="8"
                    value={settingsForm.overtime_major_after_hours ?? 2}
                    onChange={(e) =>
                      setSettingsFormEtEffacerAvis({
                        ...settingsForm,
                        overtime_major_after_hours:
                          e.target.value === '' ? '' : Number(e.target.value),
                      })
                    }
                    className="ot-champ-cadre"
                  />
                  <span className="ot-aide">
                    Ex: 2 → les 2 premières heures sup à taux normal, le reste à
                    taux majoré
                  </span>
                </div>

                {/*  ⚠️ L'EXEMPLE NE CODE PLUS « 8 h » EN DUR.
                        Il lisait 8 h de travail contractuel alors que le seuil
                        de l'entreprise est un réglage : un pays à 10 h voyait un
                        exemple faux. On lit le seuil réellement enregistré, et
                        quand il n'est pas connu, on le DIT au lieu d'inventer. */}
                <details>
                  <summary>Exemple de répartition par palier</summary>
                  {(() => {
                    const seuilJour = Number(settingsForm.daily_threshold)
                    const majorApres = Number(
                      settingsForm.overtime_major_after_hours ?? 2,
                    )
                    if (!Number.isFinite(seuilJour) || seuilJour <= 0) {
                      return (
                        <div className="ot-palier">
                          <p className="ot-palier-titre">
                            Aperçu indisponible
                          </p>
                          <p className="ot-aide">
                            Aucun seuil journalier n'est enregistré pour cette
                            entreprise : l'aperçu ne peut pas poser ses bornes
                            sans les inventer.
                          </p>
                        </div>
                      )
                    }
                    return (
                      <div className="ot-palier">
                        <p className="ot-palier-titre">
                          Aperçu du calcul (seuil enregistré : {seuilJour} h)
                        </p>
                        <p>
                          0h → {seuilJour}h = temps contractuel (pas de
                          majoration)
                        </p>
                        <p className="ot-palier-nombre">
                          {seuilJour}h → {seuilJour + majorApres}h = +{majorApres}h
                          à {settingsForm.rate_normal ?? 25}% (taux normal)
                        </p>
                        <p className="ot-palier-nombre">
                          Au-delà de {seuilJour + majorApres}h = taux majoré{' '}
                          {settingsForm.rate_major ?? 50}%
                        </p>
                      </div>
                    )
                  })()}
                </details>
              </div>
            )}

            {/*  ⚖️ L'ÉCART ENTRE CE QUI EST DÉCLARÉ ET CE QUI EST PAYÉ.
                ⚠️ Placé AVANT les champs : si on l'écrivait dessous, la
                   personne lirait « 20 % » d'abord et l'explication ensuite —
                   c'est l'écart qui est l'information, pas le chiffre périmé.
                ⚠️ Le produit applique le plancher, il ne refuse pas de payer :
                   la phrase dit donc « c'est X % qui est appliqué », pas
                   « erreur ». Un bulletin doit pouvoir être expliqué. */}
            {tauxRelevesAffiches.length > 0 && (
              <div className="ot-rules-section ot-releve">
                <h3>Votre réglage passe sous la loi</h3>
                <p className="ot-aide">
                  {tauxRelevesAffiches.length === 1
                    ? 'Un taux enregistré est inférieur au plancher légal de votre pays.'
                    : `${tauxRelevesAffiches.length} taux enregistrés sont inférieurs au plancher légal de votre pays.`}{' '}
                  Le produit <strong>ne les paie pas</strong> : c'est le plancher
                  qui s'applique, parce qu'une paie ne descend pas sous la loi.
                  Vos champs gardent votre valeur — c'est votre déclaration —
                  mais le calcul, lui, est déjà corrigé.
                </p>
                <ul className="ot-releve-liste">
                  {tauxRelevesAffiches.map((r) => (
                    <li key={r.champ}>
                      <strong>{r.libelle}</strong> : déclaré {r.stocke} %, appliqué{' '}
                      <strong>{r.plancher} %</strong>
                    </li>
                  ))}
                </ul>
                <p className="ot-aide">
                  Pour que votre déclaration dise la vérité, saisissez au moins
                  le plancher puis enregistrez.
                </p>
              </div>
            )}

            <div className="ot-rules-section">
              <h3>Majorations</h3>
              <div className="ot-rang">
                <div className="ot-champ">
                  <label className="ot-etiquette" htmlFor="ot-rate_normal">
                    Taux normal (%)
                  </label>
                  <input
                    id="ot-rate_normal"
                    /*  ⚖️ LE PLANCHER DU PAYS EST LA BORNE BASSE DU CHAMP.
                        Le navigateur refuse alors 10 % avant même l'appel au
                        service — et `handleSaveSettings` le refuse de toute façon,
                        par le MÊME module. Le chiffre vient de la fiche pays. */
                    min={plancherDuChamp('rate_normal')?.valeur ?? 0.01}
                    step="0.01"
                    disabled={savingSettings}
                    type="number"
                    value={settingsForm.rate_normal ?? 25}
                    onChange={(e) =>
                      setSettingsFormEtEffacerAvis({
                        ...settingsForm,
                        rate_normal:
                          e.target.value === '' ? '' : Number(e.target.value),
                      })
                    }
                    className="ot-champ-cadre"
                  />
                  <PlancherDuChamp plancher={plancherDuChamp('rate_normal')}
                    dit="Premières heures supplémentaires" valeur={settingsForm.rate_normal} nomPays={nomPaysAffiche} />
                </div>
                <div className="ot-champ">
                  <label className="ot-etiquette" htmlFor="ot-rate_major">
                    Taux majoré (%)
                  </label>
                  <input
                    id="ot-rate_major"
                    /*  ⚖️ LE PLANCHER DU PAYS EST LA BORNE BASSE DU CHAMP.
                        Le navigateur refuse alors 10 % avant même l'appel au
                        service — et `handleSaveSettings` le refuse de toute façon,
                        par le MÊME module. Le chiffre vient de la fiche pays. */
                    min={plancherDuChamp('rate_major')?.valeur ?? 0.01}
                    step="0.01"
                    disabled={savingSettings}
                    type="number"
                    value={settingsForm.rate_major ?? 50}
                    onChange={(e) =>
                      setSettingsFormEtEffacerAvis({
                        ...settingsForm,
                        rate_major:
                          e.target.value === '' ? '' : Number(e.target.value),
                      })
                    }
                    className="ot-champ-cadre"
                  />
                  <PlancherDuChamp plancher={plancherDuChamp('rate_major')}
                    dit={`Après ${settingsForm.overtime_major_after_hours ?? 2} h sup`}
                    valeur={settingsForm.rate_major} nomPays={nomPaysAffiche} />
                </div>
              </div>
            </div>

            <div className="ot-rules-section">
              <h3>
                Jours particuliers
              </h3>
              <div className="ot-rang">
                <div className="ot-champ">
                  <label className="ot-etiquette" htmlFor="ot-rate_sunday">
                    Taux dimanche (%)
                  </label>
                  <input
                    id="ot-rate_sunday"
                    /*  ⚖️ LE PLANCHER DU PAYS EST LA BORNE BASSE DU CHAMP.
                        Le navigateur refuse alors 10 % avant même l'appel au
                        service — et `handleSaveSettings` le refuse de toute façon,
                        par le MÊME module. Le chiffre vient de la fiche pays. */
                    min={plancherDuChamp('rate_sunday')?.valeur ?? 0.01}
                    step="0.01"
                    disabled={savingSettings}
                    type="number"
                    value={settingsForm.rate_sunday ?? 100}
                    onChange={(e) =>
                      setSettingsFormEtEffacerAvis({
                        ...settingsForm,
                        rate_sunday:
                          e.target.value === '' ? '' : Number(e.target.value),
                      })
                    }
                    className="ot-champ-cadre"
                  />
                  <PlancherDuChamp plancher={plancherDuChamp('rate_sunday')}
                    dit="Dimanche" valeur={settingsForm.rate_sunday} nomPays={nomPaysAffiche} />
                </div>
                <div className="ot-champ">
                  <label className="ot-etiquette" htmlFor="ot-rate_holiday">
                    Taux jours fériés (%)
                  </label>
                  <input
                    id="ot-rate_holiday"
                    /*  ⚖️ LE PLANCHER DU PAYS EST LA BORNE BASSE DU CHAMP.
                        Le navigateur refuse alors 10 % avant même l'appel au
                        service — et `handleSaveSettings` le refuse de toute façon,
                        par le MÊME module. Le chiffre vient de la fiche pays. */
                    min={plancherDuChamp('rate_holiday')?.valeur ?? 0.01}
                    step="0.01"
                    disabled={savingSettings}
                    type="number"
                    value={settingsForm.rate_holiday ?? 100}
                    onChange={(e) =>
                      setSettingsFormEtEffacerAvis({
                        ...settingsForm,
                        rate_holiday:
                          e.target.value === '' ? '' : Number(e.target.value),
                      })
                    }
                    className="ot-champ-cadre"
                  />
                  <PlancherDuChamp plancher={plancherDuChamp('rate_holiday')}
                    dit="Jour férié" valeur={settingsForm.rate_holiday} nomPays={nomPaysAffiche} />
                </div>
              </div>
              <label className="ot-bascule">
                <input
                  disabled={savingSettings}
                  type="checkbox"
                  checked={settingsForm.include_weekends || false}
                  onChange={(e) =>
                    setSettingsFormEtEffacerAvis({
                      ...settingsForm,
                      include_weekends: e.target.checked,
                    })
                  }
                />
                <span>Calculer les heures sup le weekend</span>
              </label>
            </div>

            {/*  ⏰ Seuil et alerte : deux objets distincts (décision 24/10/2026).
                Le seuil peut servir de point de repère sans que personne ne
                veuille être prévenu — d'où la case séparée. Et aucune alerte
                ne se déduit d'une valeur : seule la case l'allume. */}
            <div className="ot-rules-section">
              <h3>
                Alerte hebdomadaire
              </h3>
              <div className="ot-rang">
                <div className="ot-champ">
                  <label className="ot-etiquette" htmlFor="ot-weekly_threshold">
                    Seuil hebdomadaire (heures)
                  </label>
                  <input
                    id="ot-weekly_threshold"
                    min="1"
                    max="168"
                    step="0.5"
                    disabled={savingSettings}
                    type="number"
                    value={settingsForm.weekly_threshold ?? ''}
                    onChange={(e) =>
                      setSettingsFormEtEffacerAvis({
                        ...settingsForm,
                        weekly_threshold:
                          e.target.value === '' ? '' : Number(e.target.value),
                      })
                    }
                    className="ot-champ-cadre"
                  />
                </div>
              </div>
              <label className="ot-bascule">
                <input
                  id="ot-alerte_hebdo_activee"
                  disabled={savingSettings}
                  type="checkbox"
                  checked={settingsForm.alerte_hebdo_activee === true}
                  onChange={(e) =>
                    setSettingsFormEtEffacerAvis({
                      ...settingsForm,
                      alerte_hebdo_activee: e.target.checked,
                    })
                  }
                />
                <span>M’alerter au-delà de ce seuil</span>
              </label>
              <small className="ot-aide">
                Le seuil et l’alerte sont deux choses : vous pouvez fixer un
                seuil sans être prévenu. Sans case cochée, aucune alerte n’est
                produite. 48 h est une valeur proposée par le produit, pas une
                obligation.
              </small>
            </div>
          </div>

          {/*  ⚠️ L'AVIS EST DANS LE CORPS, PAS DANS UN TOAST.
              Voir l'en-tête de `avisReglages` : la bibliothèque de toasts
              s'affiche SOUS une `<dialog>` modale, donc derrière le voile.
              Ce bloc-ci est dans le flux du tiroir : il pousse le pied d'une
              ligne au lieu de flotter, et il reste lisible tant qu'on ne
              touche à rien. */}
          {avisReglages && (
            <div
              className={`ot-rules-avis ot-rules-avis--${avisReglages.ton}${avisReglages.champ ? ' ot-rules-avis--situe' : ''}`}
              role={avisReglages.ton === 'refus' ? 'alert' : 'status'}
            >
              <span className="ot-rules-avis-titre">{avisReglages.titre}</span>
              <span className="ot-rules-avis-raison">{avisReglages.raison}</span>
            </div>
          )}

          <div className="ot-rules-footer">
            {/*  Le kit ne connaît qu'une seule espèce de bouton — l'argile pleine.
                « Annuler » n'a donc pas le droit d'être un troisième objet : il
                prend le CONTOUR du kit (même gabarit, même cerclage, encre sur
                papier) et laisse la charge à « Sauvegarder ». */}
            <button
              disabled={savingSettings}
              onClick={fermerReglages}
              className="ch-btn-contour"
            >
              {/*  ⚠️ « Annuler » DEVIENT « Fermer » UNE FOIS ENREGISTRÉ, et c'est
                  juste : il n'y a plus rien à annuler, il reste à sortir. Ce
                  qui n'était pas juste, c'est que le bouton d'à côté prenait le
                  même mot — deux « Fermer », donc deux fois la même action, et
                  plus aucun moyen d'enregistrer. */}
              {avisReglages?.ton === 'succes' ? 'Fermer' : 'Annuler'}
            </button>
            {/*  LA PLEINE DE L'ÉCRAN est ici : c'est le seul geste qui écrit.
                ⚠️ Elle DISPARAÎT une fois enregistré. La laisser sous un avis
                « Enregistré » inviterait à cliquer une seconde fois sur une
                écriture qui a déjà eu lieu — et le doute sur « est-ce que ça a
                marché ? » revient par un bouton, pas par une phrase. */}
            {/*  ⚠️ LE BOUTON NE SE TRANSFORME PLUS EN SON VOISIN (14/12/2026).
                Défaut signalé, capture à l'appui : une fois enregistré, ce
                bouton devenait « Fermer » — et « Annuler » aussi. Deux boutons
                identiques, et surtout PLUS AUCUN moyen de sauvegarder à nouveau
                sans quitter le tiroir.
                ⚠️ Un bouton qui a fait son travail ne se change pas en un autre
                   bouton : il se DÉSACTIVE. On garde donc toujours
                   « Sauvegarder » à sa place, et c'est son état qui parle. */}
            <button
              className="ch-btn-pleine"
              onClick={handleSaveSettings}
              disabled={savingSettings || avisReglages?.ton === 'succes'}
            >
              <Save size={16} />
              {savingSettings
                ? 'Sauvegarde…'
                : (avisReglages?.ton === 'succes' ? 'Enregistré' : 'Sauvegarder')}
            </button>
          </div>
        </OvertimeRulesDrawer>
      )}
    </div>
    </CoqueAdmin>
  )
}
