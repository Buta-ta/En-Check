// src/pages/employee/EmployeeAmo.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 🛡️ MA COUVERTURE AMO — ce que je paie, et ce que ça m'achète
//
// POURQUOI CET ÉCRAN EXISTE
//
//   Mesure du 24 octobre 2026 : la table `employee_amo` n'accordait la lecture
//   qu'aux administrateurs. Le salarié ne pouvait pas voir une couverture dont
//   la part est RETENUE SUR SON SALAIRE. Prélever de l'argent à quelqu'un sans
//   qu'il puisse vérifier ce qu'il achète n'est pas acceptable — et c'est
//   intenable le jour où il conteste.
//
// CE QUE CET ÉCRAN REFUSE DE FAIRE
//
//   · Il n'affiche JAMAIS « 0 F » pour une couverture absente. Il écrit
//     « aucune couverture enregistrée » — parce que l'AMO est OBLIGATOIRE, et
//     qu'un zéro dirait « vous n'avez rien à payer ».
//   · Il ne calcule AUCUN montant : les parts viennent de la base, calculées
//     par la même règle que le moteur de paie.
//   · Il n'envoie AUCUN identifiant d'employé. La fonction SQL déduit tout de
//     la session : changer l'URL ne donne accès à rien.
//
// LES TROIS ÉTATS, ET LEUR COULEUR
//
//   aucune_couverture      → ROUGE : une obligation n'est pas honorée
//   montant_non_renseigne  → AMBRE : la couverture existe, son prix est inconnu
//   couvert                → VERT  : les deux parts sont connues
//
//   ⚠️ Réduire ces trois états à un booléen « couvert / pas couvert » ferait
//      dire à l'écran le contraire de la vérité. C'est pourquoi ils sont portés
//      séparément depuis la base jusqu'ici.
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, ShieldCheck, ShieldAlert, ShieldQuestion, RefreshCw, Users } from 'lucide-react'
import EmployeeLayout from '../../components/EmployeeLayout'
import { maCouvertureAmo } from '../../services/maCouvertureAmo'
import { formaterDateCourte } from '../../utils/timezoneUtils'
import { montantLisible, pourcentageLisible } from '../../utils/formatageAmo'
import { decrireEtatAmo, NATURES } from '../../utils/etatAmo'
import './EmployeeAmo.css'

/**
 * La classe CSS d'un ton. Le ton vient de `decrireEtatAmo` ; ici on ne fait
 * que le traduire en style — aucune décision n'est prise dans ce fichier.
 */
function paletteEtat(ton) {
  const classes = {
    ok: 'ok',
    attention: 'attention',
    alerte: 'alerte',
    erreur: 'erreur',
    neutre: 'neutre',
  }
  return { classe: classes[ton] || 'neutre' }
}

export default function EmployeeAmo() {
  const navigate = useNavigate()
  const [employee, setEmployee] = useState(null)
  const [couverture, setCouverture] = useState(null)
  const [sansSession, setSansSession] = useState(false)
  const [chargement, setChargement] = useState(true)
  const [erreur, setErreur] = useState(null)

  // ⚠️ `charger` est appelée depuis un effet ET depuis le bouton « Relire ».
  //    Un effet ne peut pas porter un `await` : si la promesse rejette, React
  //    19 la signale comme non capturée, MÊME quand le `try/catch` interne l'a
  //    traitée. Conséquence concrète : l'écran affichait bien son message
  //    d'erreur, mais le rejet faisait tomber le test.
  //    On construit donc la fonction enveloppée AVANT de la mémoriser, pour
  //    qu'elle ne renvoie jamais une promesse rejetée.
  const charger = useCallback(() => {
    const tache = (async () => {
    setChargement(true)
    setErreur(null)
    setSansSession(false)
    try {
      // L'employé vient du contexte partagé du portail ; il ne sert qu'à
      // l'affichage de l'en-tête. La couverture, elle, ne dépend QUE de la
      // session côté base.
      const donnees = await maCouvertureAmo()
      if (donnees === null) {
        setSansSession(true)
        setCouverture(null)
      } else {
        setCouverture(donnees)
      }
      } catch (e) {
        setErreur(e?.message || 'Couverture illisible')
      } finally {
        setChargement(false)
      }
    })()
    // La promesse ainsi renvoyée est TOUJOURS tenue : aucun rejet ne fuit.
    return tache
  }, [])

  useEffect(() => { charger() }, [charger])

  useEffect(() => {
    let vivant = true
    import('../../services/employeeAuthService')
      .then(({ default: EmployeeAuthService }) => {
        const e = EmployeeAuthService.getCurrentEmployee?.()
        if (vivant && e) setEmployee(e)
      })
      .catch(() => { /* l'en-tête est facultatif : jamais bloquant */ })
    return () => { vivant = false }
  }, [])

  // ⚠️ LA DÉCISION D'AFFICHAGE EST DANS `decrireEtatAmo`, PAS ICI.
  //    Elle y a été sortie après un constat : le rendu était correct, mais
  //    aucun test ne pouvait le prouver — simuler une panne faisait tomber le
  //    test sur le rejet de la promesse, avant l'assertion. Une décision qu'on
  //    ne peut pas tester séparément finit par ne plus être testée du tout.
  const etat = decrireEtatAmo(couverture, { chargement, erreur, sansSession })
  const P = paletteEtat(etat.ton)

  const contenu = () => {
    if (etat.nature === NATURES.CHARGEMENT) {
      return (
        <div className="eamo-etat eamo-etat--neutre">
          <RefreshCw size={16} /> {etat.titre}
        </div>
      )
    }

    if (etat.nature === NATURES.ERREUR || etat.nature === NATURES.SANS_SESSION) {
      return (
        <div className={`eamo-etat eamo-etat--${P.classe}`}>
          {etat.nature === NATURES.ERREUR ? <ShieldAlert size={18} /> : <ShieldQuestion size={18} />}
          <div>
            <strong>{etat.titre}</strong>
            <p>{etat.explication}</p>
            {etat.detail && <p className="eamo-note eamo-detail">{etat.detail}</p>}
          </div>
        </div>
      )
    }

    const Icone = etat.ton === 'ok' ? ShieldCheck
      : etat.ton === 'alerte' ? ShieldAlert : ShieldQuestion

    return (
      <>
        <div className={`eamo-etat eamo-etat--${P.classe}`}>
          <Icone size={18} />
          <div>
            <strong>{etat.titre}</strong>
            {etat.explication && <p>{etat.explication}</p>}
          </div>
        </div>

        {etat.montrerTableau && couverture && (
          <table className="eamo-table">
            <caption className="eamo-legende">
              {etat.nature === NATURES.COUVERT ? 'Détail de votre couverture' : 'Ce qui est connu'}
            </caption>
            <tbody>
              {etat.nature === NATURES.COUVERT && (
                <>
                  <tr>
                    <th scope="row">Prime annuelle</th>
                    <td className="eamo-chiffre">{montantLisible(couverture.primeAnnuelle)}</td>
                  </tr>
                  <tr>
                    <th scope="row">Votre part, chaque mois</th>
                    <td className="eamo-chiffre eamo-chiffre--retenue">
                      {montantLisible(couverture.partSalarialeMensuelle)}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Part de l'employeur, chaque mois</th>
                    <td className="eamo-chiffre">{montantLisible(couverture.partEmployeurMensuelle)}</td>
                  </tr>
                </>
              )}
              <tr>
                <th scope="row">Part employeur</th>
                <td>{pourcentageLisible(couverture.partEmployeurPct)}</td>
              </tr>
              <tr>
                <th scope="row">Ayants droit couverts</th>
                <td>
                  <Users size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  {couverture.nbAyantsDroit ?? '—'}
                </td>
              </tr>
              <tr>
                <th scope="row">Organisme</th>
                <td>{couverture.organisme || '—'}</td>
              </tr>
              {etat.nature === NATURES.COUVERT && (
                <tr>
                  <th scope="row">Date d'effet</th>
                  <td>{couverture.dateEffet ? formaterDateCourte(couverture.dateEffet) : '—'}</td>
                </tr>
              )}
            </tbody>
          </table>
        )}

        {etat.nature === NATURES.COUVERT && (
          <p className="eamo-note">
            Votre part est retenue sur votre salaire chaque mois (décret 2025-672, art. 10).
            Si un montant vous paraît faux, signalez-le à votre employeur : c'est lui qui
            déclare la prime à l'assureur.
          </p>
        )}
      </>
    )
  }

  return (
      <EmployeeLayout tableau employeeTableau={employee}>
      <div className="eamo-page">
        <button type="button" className="eamo-retour" onClick={() => navigate('/employee')}>
          <ArrowLeft size={15} /> Retour
        </button>

        <header className="eamo-entete">
          <h1 className="eamo-titre">Assurance Maladie</h1>
          <p className="eamo-sous-titre">
            L'Assurance Maladie Obligatoire couvre les salariés, leurs conjoints
            et leurs enfants à charge. Voici ce qui est enregistré à votre nom.
          </p>
        </header>

        <section className="eamo-feuille">
          <div className="eamo-bandeau">
            <h2 className="eamo-bandeau-titre">Couverture</h2>
            <button
              type="button"
              className="eamo-recharger"
              onClick={charger}
              disabled={chargement}
            >
              <RefreshCw size={13} /> Relire
            </button>
          </div>
          <div className="eamo-corps">{contenu()}</div>
        </section>
      </div>
    </EmployeeLayout>
  )
}
