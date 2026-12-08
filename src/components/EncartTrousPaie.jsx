/**
 * « CE QUI MANQUE POUR PAYER » — l'encart qui renvoie à la saisie
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CET ENCART EXISTE
 * --------------------------
 * Le produit signalait déjà ces trois manques, mais séparément :
 *   - « N° organisme social manquant » dans les contrôles de préparation ;
 *   - « sans type de contrat » sur le registre du personnel ;
 *   - « taux de risques non renseigné » dans le simulateur.
 *
 * Trois endroits, trois formulations, et AUCUN chemin pour corriger. Le
 * 07/12, la mesure en base a confirmé l'enjeu : 5 salariés sur 6 sans numéro
 * CNPS, 3 sans contrat, et un taux de risques à NULL — c'est-à-dire la part
 * patronale sous-estimée jusqu'à 4 % du brut.
 *
 * ⚠️ CE QUE CET ENCART NE FAIT PAS
 *
 *    Il n'écrit rien, et il ne « corrige » rien. C'est l'entreprise qui
 *    remplit : le rôle du produit est de rendre la saisie TROUVABLE. Chaque
 *    ligne porte donc le libellé exact du champ à remplir et un lien vers
 *    l'écran qui le contient.
 *
 *    Le taux de risques, lui, n'appartient pas à une fiche : il est attaché
 *    au numéro employeur CNSS. Son lien mène au simulateur, pas à un salarié.
 *
 * ⚠️ POURQUOI UN `<Link>` ET PAS UN BOUTON
 *
 *    Un bouton qui changerait `window.location` rechargerait l'application
 *    et perdrait les saisies en cours de préparation de paie. Le routeur
 *    garde l'état. (Mesuré : `PaieFiscalite` conserve ses brouillons entre
 *    deux onglets — c'est testé dans `paieWorkspaceDom`.)
 */

import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowRight, CheckCircle2 } from 'lucide-react'
import {
  trousDesSalaries, trousDeLEntreprise, resumeDesTrous, phraseDeTrous,
} from '../lib/listeTrousPaie'
import { useTheme } from '../contexts/ThemeContext'
import { palettePaie } from '../styles/paieTheme'

/**
 * @param {Array<object>} salaries  Lignes `employees` (lues par l'appelant).
 * @param {object|null}   reglages  Ligne `payroll_settings` de l'entreprise.
 * @param {string}        [titre]
 */
export default function EncartTrousPaie({ salaries = [], reglages = null, titre = 'Ce qui manque pour payer' }) {
  const { darkMode } = useTheme()
  const P = palettePaie(darkMode)

  const trous = useMemo(
    () => [...trousDesSalaries(salaries), ...trousDeLEntreprise(reglages)],
    [salaries, reglages],
  )
  const resume = useMemo(() => resumeDesTrous(trous), [trous])

  // ⚠️ Zéro trou : on n'affiche RIEN. Un cadre vert « tout va bien » sur un
  //    écran de travail est du bruit ; l'absence de l'encart dit déjà que la
  //    préparation n'a pas de trou connu.
  if (resume.total === 0) return null

  const S = {
    carte: {
      background: P.ambre11,
      border: `1px solid ${P.ambre5 || P.ambre3}`,
      borderRadius: 14,
      padding: 16,
      marginBottom: 14,
    },
    ligne: {
      display: 'flex', alignItems: 'flex-start', gap: 10,
      padding: '9px 0', borderTop: `1px solid ${P.ambre3 || P.bordure}`,
    },
    lien: {
      display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0,
      color: P.ambre, fontSize: 12, fontWeight: 700, textDecoration: 'none',
      padding: '3px 0',
    },
  }

  return (
    <section data-encart-trous style={S.carte} aria-labelledby="trous-paie-titre">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <AlertTriangle size={16} color={P.ambre} />
        <h3 id="trous-paie-titre" style={{ margin: 0, fontSize: 14, fontWeight: 800, color: P.texte }}>
          {titre}
        </h3>
        <span style={{ marginLeft: 'auto', fontSize: 12, color: P.texte2 }}>
          {resume.total} point{resume.total > 1 ? 's' : ''} à compléter
        </span>
      </div>

      <p style={{ margin: '6px 0 10px', fontSize: 12, color: P.texte2, lineHeight: 1.55 }}>
        {phraseDeTrous(resume)}
        {' '}Ces valeurs ne peuvent venir que de <strong>vos documents</strong> :
        le produit ne les invente pas et ne les remplit pas à votre place.
        {' '}Il vous mène au champ.
      </p>

      {trous.map((t, i) => (
        <div key={`${t.cle}:${t.salarieId || 'entreprise'}:${i}`} style={S.ligne}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <p style={{ margin: 0, fontSize: 12.5, color: P.texte, fontWeight: 700 }}>
              {t.salarie ? `${t.nom} · ${t.salarie}` : 'Entreprise'}
            </p>
            <p style={{ margin: '2px 0 0', fontSize: 11.5, color: P.texte2, lineHeight: 1.5 }}>
              {t.message}
            </p>
            <p style={{ margin: '3px 0 0', fontSize: 11, color: P.texte2 }}>
              Champ : <strong style={{ color: P.texte }}>{t.ou}</strong>
            </p>
          </div>
          {t.chemin ? (
            <Link to={t.chemin} style={S.lien}>
              Compléter
              <ArrowRight size={13} />
            </Link>
          ) : (
            // Pas d'identifiant → pas de lien. Une fausse piste coûte plus
            // cher qu'une absence de piste : l'utilisateur croit avoir agi.
            <span style={{ flexShrink: 0, fontSize: 11, color: P.texte2 }}>
              <CheckCircle2 size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              Fiche à retrouver dans Employés
            </span>
          )}
        </div>
      ))}
    </section>
  )
}
