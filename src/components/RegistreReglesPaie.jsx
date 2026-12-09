/**
 * REGISTRE DES RÈGLES DE PAIE — ce que l'entreprise a choisi, et pourquoi
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CE COMPOSANT EXISTE
 * ----------------------------
 * Le simulateur ÉCRIT ses choix dans `payroll_rule_choices` (source, écart
 * mesuré en francs, trimestre de référence). Mais rien ne les RELISAIT.
 *
 * ⚠️ DEPUIS LE 09/12/2026, LA TRACE N'EST PLUS LA SEULE ÉCRITURE.
 *    `payroll_rule_choices` ne sert qu'à l'AUDIT : aucun service de paie ne
 *    la lit. Pour que la base imposable s'applique vraiment, elle est aussi
 *    écrite dans `custom_tax_rules.charges_deductibles` — là où TaxationService
 *    la lit. Ce registre garde donc la mémoire des décisions ; il n'est pas,
 *    et n'a jamais été, ce qui change un bulletin.
 *
 * Un registre que personne ne lit n'est pas un registre : c'est une table.
 * En cas de contrôle, la question n'est pas « quel réglage est actif ? » mais
 * « qui a décidé quoi, quand, sur quelle base, et de combien cela a changé la
 * paie ? ». Sans écran de lecture, cette trace existe en base et personne ne
 * peut la produire.
 *
 * CE QUE L'ÉCRAN DOIT RENDRE IMPOSSIBLE
 * -------------------------------------
 * Un choix affiché sans son ÉCART. « 6 tranches » ne dit rien ; « 6 tranches,
 * écart 0 F sur 310 433 F, parce que les deux barèmes sont identiques jusqu'à
 * 1 000 000 F » dit tout. C'est l'exigence centrale du chantier, et elle
 * s'applique aussi à la relecture.
 *
 * ⚠️ CE QUI NE S'AFFICHE PAS ICI : le taux de risques. Il n'est pas un choix,
 *    il est attribué par la CNSS. Le ranger parmi les décisions de
 *    l'entreprise ferait croire qu'elle peut en décider.
 */

import { useState, useEffect, useCallback } from 'react'
import { BookOpen, AlertTriangle, RefreshCw, CheckCircle2 } from 'lucide-react'
import { lireChoix, lireTauxRisques } from '../services/simulateurPaieService'
import { VARIANTES_BENIN, libelleVariante } from '../lib/simulateurPaie'
import { useTheme } from '../contexts/ThemeContext'
import { palettePaie, stylesPaie } from '../styles/paieTheme'

/** Les règles que l'entreprise peut réellement choisir. */
const REGLES = [
  { cle: 'its_tranches', titre: 'Barème de l\'ITS', unite: 'tranches' },
  { cle: 'its_base', titre: 'Base imposable de l\'ITS', unite: '' },
  { cle: 'vps_taux', titre: 'Taux du VPS', unite: '%' },
]

/** État d'une règle, en clair. Un état inconnu n'est jamais présenté comme normal. */
const ETATS = {
  sourcee: { libelle: 'Publiée par une source', couleur: 'bleu' },
  usage: { libelle: 'Usage constaté (non écrit)', couleur: 'ambre' },
  choisie: { libelle: 'Choisie par l\'entreprise', couleur: 'vert' },
}

/**
 * @param {object} props
 * @param {string} props.entrepriseId
 */
export function RegistreReglesPaie({ entrepriseId }) {
  const { darkMode } = useTheme()
  const P = palettePaie(darkMode)
  const S = stylesPaie(darkMode)

  // ⚠️ `lireChoix` renvoie un OBJET { its_tranches: {...}, its_base: {...}, ... }
  //    et non un tableau — la valeur par défaut est donc `{}`, pas `[]`.
  const [choix, setChoix] = useState({})
  // `lireTauxRisques` renvoie { taux, piece, date, renseigne }.
  const [risques, setRisques] = useState({ taux: null, renseigne: false })
  const [chargement, setChargement] = useState(true)
  const [erreur, setErreur] = useState(null)

  const charger = useCallback(async () => {
    if (!entrepriseId) return
    setChargement(true)
    setErreur(null)
    try {
      const [c, t] = await Promise.all([
        lireChoix(entrepriseId),
        lireTauxRisques(entrepriseId),
      ])
      setChoix(c || {})
      setRisques(t || { taux: null, renseigne: false })
    } catch (e) {
      setErreur(e?.message || 'Registre illisible')
    } finally {
      setChargement(false)
    }
  }, [entrepriseId])

  useEffect(() => { charger() }, [charger])

  /** Le choix actif d'une règle, ou null.
   *  Seul un choix RÉELLEMENT enregistré compte : `lireChoix` renvoie aussi
   *  les recommandations par défaut, marquées `choisi: false`. Les afficher
   *  comme une décision de l'entreprise serait un mensonge du registre. */
  const choixDe = (cle) => {
    const c = choix?.[cle]
    return c && c.choisi ? c : null
  }

  if (chargement) {
    return (
      <div style={{ padding: 24, color: P.texte2, fontSize: 13 }}>
        <RefreshCw size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
        Lecture du registre…
      </div>
    )
  }

  if (erreur) {
    return (
      <div style={{ padding: 16, borderRadius: 12, background: P.rouge11, border: `1px solid ${P.rouge3}`, color: P.rouge, fontSize: 13 }}>
        <AlertTriangle size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
        Le registre n'a pas pu être lu : {erreur}
      </div>
    )
  }

  return (
    <div>
      {/* ── EN-TÊTE ─────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <BookOpen size={16} color={P.bleu} />
        <h3 style={{ margin: 0, fontSize: 15, color: P.texte }}>Registre des règles</h3>
      </div>
      <p style={{ margin: '0 0 16px', fontSize: 12, color: P.texte2, lineHeight: 1.5 }}>
        Ce que l'entreprise a décidé, sur quelle base, et de combien cela change la paie.
        Chaque ligne porte sa source et son écart en francs — sans quoi un choix ne se
        contrôle pas.
      </p>

      {/* ── LES TROIS RÈGLES ────────────────────────────────────────── */}
      {REGLES.map(regle => {
        const actif = choixDe(regle.cle)
        const variantes = VARIANTES_BENIN[regle.cle] || []
        const etat = actif ? ETATS[actif.etat] || null : null
        const libelle = actif ? (libelleVariante(regle.cle, actif.valeur) || actif.valeur) : null
        const ecart = actif ? Number(actif.ecart_impot) || 0 : 0

        return (
          <div
            key={regle.cle}
            style={{
              padding: 14,
              marginBottom: 10,
              borderRadius: 12,
              background: P.surface2 || P.surface,
              border: `1px solid ${P.bordure}`,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: P.texte }}>{regle.titre}</span>
              {actif ? (
                <span style={{ fontSize: 12, color: P.texte, fontWeight: 600 }}>{libelle}</span>
              ) : (
                <span style={{ fontSize: 12, color: P.texte2, fontStyle: 'italic' }}>
                  aucune décision enregistrée
                </span>
              )}
            </div>

            {actif && (
              <>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 8, fontSize: 12 }}>
                  {/* L'ÉTAT — et il n'est jamais neutre */}
                  <span style={{ color: etat ? P[etat.couleur] || P.texte2 : P.ambre }}>
                    {etat ? etat.libelle : `état inconnu : ${actif.etat}`}
                  </span>

                  {/* L'ÉCART — la seule information qui rend le choix jugeable */}
                  <span style={{ color: ecart === 0 ? P.texte2 : P.ambre }}>
                    {ecart === 0
                      ? 'écart 0 F : ce choix ne change rien'
                      : `écart ${new Intl.NumberFormat('fr-FR').format(ecart)} F`}
                  </span>

                  {actif.salaire_reference ? (
                    <span style={{ color: P.texte2 }}>
                      mesuré sur {new Intl.NumberFormat('fr-FR').format(Math.round(actif.salaire_reference))} F
                      {actif.mois_reference ? ` (mois ${actif.mois_reference})` : ''}
                    </span>
                  ) : null}
                </div>

                {/* ⚠️ `lireChoix` renvoie `source` (mappée depuis `source_texte`
                    en base). Lire `source_texte` ici affichait une source vide. */}
                {actif.source && (
                  <div style={{ marginTop: 6, fontSize: 11, color: P.texte2, fontStyle: 'italic' }}>
                    Source : {actif.source}
                  </div>
                )}

                {/* Variantes disponibles, pour situer le choix fait */}
                {variantes.length > 1 && (
                  <div style={{ marginTop: 8, fontSize: 11, color: P.texte2 }}>
                    Variantes connues : {variantes.map(v => v.libelle || v.valeur).join(' · ')}
                  </div>
                )}
              </>
            )}
          </div>
        )
      })}

      {/* ── LE TAUX DE RISQUES : PAS UN CHOIX, ET C'EST DIT ─────────── */}
      <div
        style={{
          padding: 14,
          borderRadius: 12,
          background: risques.renseigne === false ? P.rouge11 : P.surface2 || P.surface,
          border: `1px solid ${risques.renseigne === false ? P.rouge3 : P.bordure}`,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: P.texte }}>
            Taux de risques professionnels
          </span>
          {risques.renseigne === false ? (
            <span style={{ fontSize: 12, color: P.rouge, fontWeight: 600 }}>non renseigné</span>
          ) : (
            <span style={{ fontSize: 12, color: P.texte, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
              <CheckCircle2 size={12} color={P.vert} /> {risques.taux} %
            </span>
          )}
        </div>
        <div style={{ marginTop: 6, fontSize: 11, color: P.texte2, lineHeight: 1.5 }}>
          Ce taux n'est pas une décision de l'entreprise : la CNSS l'attribue selon
          l'activité déclarée au RCCM, et il est attaché au numéro employeur.
          <strong style={{ color: P.texte2 }}> Il ne se choisit donc pas ici.</strong>
        </div>
        {risques.renseigne === false && (
          <div style={{ marginTop: 8, fontSize: 11, color: P.rouge }}>
            Tant qu'il manque, le coût employeur de chaque bulletin est sous-estimé.
          </div>
        )}
      </div>

      <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
        <button
          type="button"
          onClick={charger}
          style={{ ...(S.btnGhost || {}), fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}
        >
          <RefreshCw size={12} /> Relire le registre
        </button>
      </div>
    </div>
  )
}

export default RegistreReglesPaie
