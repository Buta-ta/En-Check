// ═══════════════════════════════════════════════════════════════════════════
//  ⚖️ CE QUE LE PAYS EXIGE, FACE À CE QUE L'ENTREPRISE A RÉGLÉ
//
//  ⚠️ CE QUI A CHANGÉ, ET POURQUOI (revue du 09/12/2026).
//
//     La première version rendait 609 mots à elle seule, au-dessus des
//     chiffres, avant toute heure calculée. Elle était JUSTE et ILLISIBLE :
//
//       · la phrase du décompte était affichée deux fois, mot pour mot ;
//       · 65 mots pour dire « vous décomptez à la journée, la loi à la
//         semaine » ;
//       · le seul écart qui peut coûter de l'argent était rangé au même
//         niveau qu'une majoration déjà conforme ;
//       · un bandeau VERT annonçait « Conforme » en contenant l'écart ;
//       · « Ce que le texte ne fixe pas » déversait quatre puces de 40 à 60
//         mots dont AUCUNE ne parlait d'heures supplémentaires.
//
//     La règle tient maintenant en trois niveaux :
//
//       1. une bande de verdict, une ligne ;
//       2. un tableau, une ligne par règle, avec le marqueur de droit au bout ;
//       3. le détail, dans le panneau qui s'ouvre au clic.
//
//  ⚠️ CE QUI N'A PAS CHANGÉ, ET NE DOIT PAS CHANGER.
//     Le module de calcul n'est pas touché : les trois états (conforme / non
//     conforme / NON VÉRIFIABLE) restent distincts, une règle absente n'est
//     jamais un « OK », et la hiérarchie loi > convention > entreprise tient.
//     On a changé la MISE EN PAGE, pas le droit.
//
//  ⚠️ CE QUE LA LOI NE FIXE PAS A QUITTÉ CET ÉCRAN.
//     Ces listes ne décrivent pas une règle d'heures supplémentaires : elles
//     décrivent les silences du texte. Leur place est dans la fiche pays, où
//     on va les chercher exprès — pas en travers d'une page de calcul.
// ═══════════════════════════════════════════════════════════════════════════

import { useMemo, useState } from 'react'
import { AlertTriangle, Check, HelpCircle } from 'lucide-react'
import { controlerConfiguration, contingent, baremePays, nonFixeParLaLoi, DOMAINE_HS } from '../lib/conformiteTempsTravail'
import MarqueurDroit from './MarqueurDroit'
import MarqueurCalcul from './MarqueurCalcul'
import PanneauDroit, { nomDuPays } from './PanneauDroit'
import './ConformiteTempsTravail.css'

/*  Les états d'une ligne. Un seul mot par état, et une pastille de statut :
    la couleur ne porte jamais le sens seule (C7). */
const ETAT = {
  PLANCHER: { mot: 'Au minimum', ton: 'ok' },
  FAVORABLE: { mot: 'Plus favorable', ton: 'ok' },
  INFRACTION: { mot: 'Sous le plancher', ton: 'alerte' },
  ECART_A_LA_LOI: { mot: 'Écart', ton: 'alerte' },
  NON_REGLE: { mot: 'Non réglé', ton: 'inconnu' },
  NON_DECLARE: { mot: 'Non vérifiable', ton: 'inconnu' },
  /*  ⚠️ Le plafond journalier n'est PAS un plancher : être en dessous est la
      situation normale. Le module le range sous `PLANCHER` (le sens de la
      comparaison s'y inverse), mais l'afficher comme « Au minimum » ferait
      croire que 10 h est un plancher légal. Il a donc son propre mot. */
  SOUS_PLAFOND: { mot: 'Sous le plafond', ton: 'ok' },
  DEPASSEMENT: { mot: 'Au-dessus du plafond', ton: 'alerte' },
}

/** Quelle ligne est un plafond, et non un plancher. */
const estUnPlafond = (c) => c.plafond !== undefined && c.plafond === c.plancher

/*  Les deux vocabulaires du décompte. La base dit `daily` / `weekly` (anglais,
    nom de colonne), la loi dit « journalier » / « hebdomadaire ». Afficher
    `daily` dans une colonne intitulée « Vous » est du jargon de base de
    données livré au dirigeant — et ça se voyait sur la capture du 09/12. */
const MOT_DECOMPTE = {
  daily: 'journalier', journalier: 'journalier', jour: 'journalier',
  weekly: 'hebdomadaire', hebdomadaire: 'hebdomadaire', semaine: 'hebdomadaire',
  monthly: 'mensuel', mensuel: 'mensuel', mois: 'mensuel',
}
const motDecompte = (v) => (v == null ? null : MOT_DECOMPTE[String(v).toLowerCase()] || v)

/** Ce qu'une ligne change pour le lecteur, en une phrase de survol. */
function resumeDeLigne(c) {
  const est = ETAT[c.sens]?.mot || 'À vérifier'
  if (c.sens === 'ECART_A_LA_LOI') {
    return `Vous décomptez à la ${motDecompte(c.regle_entreprise) === 'journalier' ? 'journée' : motDecompte(c.regle_entreprise)}, la loi à la semaine.`
  }
  if (estUnPlafond(c)) {
    return c.sens === 'INFRACTION'
      ? `${c.regle_entreprise} h dépassent le plafond de ${c.plancher} h.`
      : `${c.regle_entreprise} h restent sous le plafond de ${c.plancher} h.`
  }
  if (c.sens === 'FAVORABLE') {
    return `${c.regle_entreprise} % au lieu du minimum de ${c.plancher} % : c’est plus favorable.`
  }
  if (c.sens === 'PLANCHER') {
    return `${c.regle_entreprise ?? c.plancher} : c’est exactement le minimum légal.`
  }
  return `${c.libelle} — ${est.toLowerCase()}.`
}

/** La valeur telle qu'elle se LIT, pas telle qu'elle est stockée. */
function presenter(cle, valeur) {
  if (valeur === null || valeur === undefined || valeur === '') return '—'
  if (cle === 'calculation_mode') return motDecompte(valeur)
  return valeur
}

/*  ⏱️ CE QUE L'HORLOGE EXPLIQUE, PAR LIGNE.
    Un texte court, une entrée par règle. Ce n'est pas une seconde version du
    droit : c'est la mécanique du chiffre — d'où il vient, ce qu'il inclut, ce
    qu'il ne compte pas. Aucune de ces phrases ne cite d'article : c'est le
    rôle de la balance. */
const CALCUL_LIGNE = {
  rate_normal: {
    resume: 'Le pourcentage appliqué aux heures faites entre la 41e et la 48e heure.',
    explication:
      'Toute heure au-delà du seuil hebdomadaire, jusqu’à la 48e, est payée avec '
      + 'ce pourcentage en plus du salaire normal. Le montant est calculé par la paie, '
      + 'sur le taux horaire du salarié.',
    neDitPas: 'Ce pourcentage ne dit pas combien d’heures seront concernées : cela dépend des semaines travaillées.',
  },
  rate_major: {
    resume: 'Le pourcentage appliqué au-delà de la 48e heure.',
    explication:
      'À partir de la 49e heure, chaque heure est payée avec ce pourcentage. '
      + 'C’est un second palier, plus élevé que le premier.',
    neDitPas: 'Le passage au second palier se fait par semaine, pas par jour.',
  },
  rate_sunday: {
    resume: 'Le pourcentage appliqué aux heures du dimanche, en journée.',
    explication:
      'Une heure travaillée le dimanche est majorée de ce pourcentage, qu’elle soit '
      + 'ou non supplémentaire. Les deux majorations ne s’additionnent pas : la paie '
      + 'applique la plus favorable.',
    neDitPas: 'Le cumul dimanche + nuit n’est tranché par aucun texte lu : le produit refuse de cumuler plutôt que de deviner.',
  },
  rate_holiday: {
    resume: 'Le pourcentage appliqué aux heures d’un jour férié, en journée.',
    explication:
      'Même mécanique que le dimanche : la majoration s’applique aux heures '
      + 'travaillées ce jour-là, et ne se cumule pas avec la majoration de nuit.',
    neDitPas: 'La liste des jours fériés vient du calendrier de l’entreprise, pas de ce pourcentage.',
  },
  calculation_mode: {
    resume: 'À quoi on compare les heures pour décider qu’elles sont supplémentaires.',
    explication:
      'En décompte journalier, une heure au-delà du seuil d’une JOURNÉE est '
      + 'supplémentaire. En décompte hebdomadaire, on additionne la semaine avant de '
      + 'comparer au seuil : une journée longue peut être compensée par une journée courte.',
    neDitPas: 'Le choix change le nombre d’heures payées en majoration, mais pas le temps travaillé.',
  },
  daily_threshold_major: {
    resume: 'Le nombre d’heures à partir duquel une journée produit des heures sup.',
    explication:
      'C’est le seuil de la journée. Au-delà, les heures sont supplémentaires. '
      + 'Il ne peut pas dépasser le plafond de durée effective : ce plafond compte les '
      + 'heures supplémentaires, ce n’est pas un seuil de déclenchement.',
    neDitPas: 'Ce seuil ne s’applique qu’en décompte journalier.',
  },
}

const calcul = {
  de: (c) => CALCUL_LIGNE[c.cle] || null,
  resume: (c) => CALCUL_LIGNE[c.cle]?.resume || '',
}

export default function ConformiteTempsTravail({ pays, config }) {
  const controle = useMemo(
    () => (pays ? controlerConfiguration(pays, config || {}) : null),
    [pays, config],
  )
  const plafondAnnuel = useMemo(() => (pays ? contingent(pays) : null), [pays])
  /*  ⚠️ LA DURÉE EFFECTIVE MAXIMALE N'EST PAS DU BAVARDAGE.
      En compactant, la première version de ce fichier avait supprimé la ligne
      « 12 h par jour et 60 h par semaine » — c'est un test qui l'a rattrapée.
      Elle borne la durée EFFECTIVE, heures supplémentaires comprises : ce n'est
      PAS un seuil de déclenchement, et confondre les deux fait payer des heures
      qui n'en sont pas. Elle tient en une ligne, elle reste. */
  const duree = useMemo(() => (pays ? baremePays(pays)?.duree : null), [pays])
  const [ouvert, setOuvert] = useState(null)

  if (!pays) {
    return (
      <div className="ct-bande ct-bande--inconnu" role="status">
        <HelpCircle size={15} aria-hidden="true" />
        <span>
          <strong>Pays de l’entreprise inconnu</strong> — aucune règle ne peut être
          comparée sans lui. Renseignez-le dans la fiche de l’entreprise.
        </span>
      </div>
    )
  }

  if (!controle) return null

  /*  ⚠️ « Non vérifiable » AVANT « conforme ». Sans règle pays, on ne sait
      rien — et un écran qui ne dit rien se lit comme un accord. */
  if (controle.conforme === null) {
    return (
      <div className="ct-bande ct-bande--inconnu" role="status">
        <HelpCircle size={15} aria-hidden="true" />
        <span><strong>Non vérifiable</strong> — {controle.verdict}</span>
      </div>
    )
  }

  const aCorriger = controle.infractions.length + controle.ecarts.length
  const tonBande = controle.infractions.length > 0
    ? 'alerte'
    : aCorriger > 0
      ? 'attention'
      : controle.complet
        ? 'ok'
        : 'inconnu'

  /*  Le verdict en UNE ligne : c'est lui qui remplace les 19 mots
      « Conforme au plancher, 2 réglage(s) plus favorable(s) que la loi, et
      1 écart(s) à la règle de décompte légale » — avec ses parenthèses
      automatiques et son jargon. */
  const motVerdict = controle.infractions.length > 0
    ? `${controle.infractions.length} règle${controle.infractions.length > 1 ? 's' : ''} sous le plancher légal`
    : aCorriger > 0
      ? `Conforme — ${aCorriger} point${aCorriger > 1 ? 's' : ''} à corriger`
      : controle.complet
        ? 'Conforme'
        : 'Conforme, mais incomplet'

  const iconeBande = tonBande === 'ok'
    ? <Check size={15} aria-hidden="true" />
    : tonBande === 'inconnu'
      ? <HelpCircle size={15} aria-hidden="true" />
      : <AlertTriangle size={15} aria-hidden="true" />

  const neDitPas = pays ? nonFixeParLaLoi(pays, DOMAINE_HS) : []

  const lignePanneau = (c) => (
    <PanneauDroit
      titre={c.libelle}
      pays={pays}
      article={c.article}
      ton={ETAT[c.sens]?.ton === 'ok' ? 'ok' : ETAT[c.sens]?.ton === 'inconnu' ? 'inconnu' : 'alerte'}
      verdict={ETAT[c.sens]?.mot}
      explication={c.texte}
      consequence={
        c.sens === 'ECART_A_LA_LOI'
          ? 'Ce n’est pas une infraction : aucun texte n’interdit de décompter autrement. Mais ce n’est pas la loi.'
          : null
      }
      neDitPas={neDitPas}
      surFermer={() => setOuvert(null)}
    />
  )

  return (
    <>
      <section className="ct-bloc" aria-labelledby="ct-titre">
        <header className={`ct-bande ct-bande--${tonBande}`}>
          {iconeBande}
          <strong className="ct-bande-mot">{motVerdict}</strong>
          <span className="ct-bande-pays">
            Règles du pays : <strong>{nomDuPays(pays)}</strong>
          </span>
          <MarqueurDroit
            variante="bouton"
            resume={`Ce que ${nomDuPays(pays)} impose, face à ce que vous avez réglé.`}
            etiquette={`Les règles du ${nomDuPays(pays)}`}
            surOuvrir={() => setOuvert('synthese')}
          >
            Voir le droit
          </MarqueurDroit>
        </header>

        <table className="ct-table">
          <thead>
            <tr>
              <th scope="col">Réglage</th>
              <th scope="col">Vous</th>
              <th scope="col">{nomDuPays(pays)}</th>
              <th scope="col">État</th>
              <th scope="col"><span className="ct-sr">Le droit applicable</span></th>
            </tr>
          </thead>
          <tbody>
            {controle.controles.map((c) => {
              const etat = estUnPlafond(c)
                ? (c.sens === 'INFRACTION' ? ETAT.DEPASSEMENT : ETAT.SOUS_PLAFOND)
                : (ETAT[c.sens] || ETAT.NON_DECLARE)
              return (
                <tr key={c.cle} className={etat.ton === 'alerte' ? 'ct-ligne--alerte' : undefined}>
                  <th scope="row">{c.libelle}</th>
                  <td className="ct-valeur">{presenter(c.cle, c.regle_entreprise)}</td>
                  <td className="ct-valeur ct-valeur--loi">{presenter(c.cle, c.plancher)}</td>
                  <td>
                    <span className={`ct-etat ct-etat--${etat.ton}`}>
                      <i aria-hidden="true" />
                      {etat.mot}
                    </span>
                  </td>
                  <td className="ct-marqueur">
                    <span className="md-paire">
                      {/*  ⏱️ L'HORLOGE D'ABORD : ce que le chiffre veut dire.
                          Elle n'apparaît que s'il y a un calcul à expliquer. */}
                      {calcul.de(c) && (
                        <MarqueurCalcul
                          variante={etat.ton === 'alerte' ? 'pastille' : 'nu'}
                          resume={calcul.resume(c)}
                          etiquette={c.libelle}
                          surOuvrir={() => setOuvert(`calcul:${c.cle}`)}
                        />
                      )}
                      {/*  ⚖️ LA BALANCE ENSUITE, et seulement s'il y a une
                          référence juridique à montrer. */}
                      {c.article && (
                        <MarqueurDroit
                          variante={etat.ton === 'alerte' ? 'pastille' : 'nu'}
                          resume={resumeDeLigne(c)}
                          etiquette={c.libelle}
                          surOuvrir={() => setOuvert(c.cle)}
                        />
                      )}
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>

        {(plafondAnnuel || duree?.plafond_journalier || duree?.plafond_hebdomadaire) && (
          <div className="ct-plafonds">
            {plafondAnnuel && (
              <p>
                <strong>{plafondAnnuel.est_un_plafond ? 'Plafond' : 'Contingent'} annuel :</strong>{' '}
                {plafondAnnuel.valeur} {plafondAnnuel.unite}. Au-delà, l’accomplissement n’est
                pas interdit : il demande l’autorisation préalable de l’inspecteur du travail.
              </p>
            )}
            {(duree?.plafond_journalier || duree?.plafond_hebdomadaire) && (
              <p>
                <strong>Durée effective maximale :</strong>{' '}
                {[
                  duree?.plafond_journalier && `${duree.plafond_journalier.valeur} h par jour`,
                  duree?.plafond_hebdomadaire && `${duree.plafond_hebdomadaire.valeur} h par semaine`,
                ].filter(Boolean).join(' et ')}
                {duree?.plafond_journalier?.article && ` (${duree.plafond_journalier.article})`}.
                {' '}Ce plafond compte les heures supplémentaires, ce n’est pas un seuil de
                déclenchement.
              </p>
            )}
          </div>
        )}
      </section>

      {/*  La synthèse : le même panneau, ouvert par le bouton « Voir le droit ». */}
      {ouvert === 'synthese' && (
        <PanneauDroit
          titre={`Les règles du ${nomDuPays(pays)}`}
          pays={pays}
          article="heures supplémentaires"
          ton={tonBande === 'alerte' ? 'alerte' : 'ok'}
          verdict={motVerdict}
          explication={controle.verdict}
          neDitPas={neDitPas}
          surFermer={() => setOuvert(null)}
        />
      )}
      {ouvert?.startsWith('calcul:') && (() => {
        const c = controle.controles.find((x) => x.cle === ouvert.slice(7))
        const calc = c && CALCUL_LIGNE[c.cle]
        if (!calc) return null
        return (
          <PanneauDroit
            titre={c.libelle}
            pays={pays}
            article="comment c’est calculé"
            verdict="Le calcul"
            ton={ETAT[c.sens]?.ton === 'ok' ? 'ok' : 'inconnu'}
            explication={calc.explication}
            consequence={`Votre réglage : ${presenter(c.cle, c.regle_entreprise) ?? '—'} · Bénin : ${presenter(c.cle, c.plancher) ?? '—'}`}
            neDitPas={calc.neDitPas ? [{ cle: 'calcul', libelle: 'À savoir', motif: calc.neDitPas }] : []}
            sansSources
            surFermer={() => setOuvert(null)}
          />
        )
      })()}
      {ouvert && ouvert !== 'synthese' && !ouvert.startsWith('calcul:') && lignePanneau(
        controle.controles.find((c) => c.cle === ouvert),
      )}
    </>
  )
}
