// ═══════════════════════════════════════════════════════════════════════════
//  ⚖️ LA MODALE DU DÉCOMPTE HEBDO — « la règle appliquée en paie »
//
//  ⚠️ CE QUI CHANGE, ET CE QUI NE CHANGE PAS (13/12/2026).
//
//     La carte occupait un panneau entier dans la colonne : un titre, un
//     paragraphe de 40 mots, un tableau à quatre colonnes, un pied de tableau,
//     puis un paragraphe de 55 mots sur l'écart entre les deux lectures. Rien
//     de tout cela n'est supprimé — tout passe dans une modale, ouverte par un
//     bouton qui porte son icône.
//
//  ⚠️ MAIS LE CHIFFRE QUI EST PAYÉ RESTE DEHORS.
//
//     C'est le point sur lequel je ne cède pas. Le décompte hebdomadaire n'est
//     pas une explication : c'est LE montant que la paie retient. L'enfermer
//     derrière une icône ferait d'un chiffre payé une information facultative.
//     Le bouton affiche donc ce chiffre en clair — « 26 h 46 » — et ouvre le
//     tableau, la règle et l'écart pour qui veut les voir.
// ═══════════════════════════════════════════════════════════════════════════

import { ArrowRight, CalendarClock } from 'lucide-react'
import FenetreModale from './FenetreModale'
import './ModaleCalcul.css'

const heuresEtMinutes = (secondes) => {
  const total = Math.max(0, Math.round(secondes / 60))
  const h = Math.floor(total / 60)
  const m = total % 60
  return `${h} h ${String(m).padStart(2, '0')}`
}

const formaterDateCourte = (iso) => {
  if (!iso) return '—'
  const [a, m, j] = String(iso).slice(0, 10).split('-')
  return `${j}/${m}/${a}`
}

const dureeLongue = (secondes) => {
  const t = Math.max(0, Math.round(secondes))
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const s = t % 60
  return `${h}h${String(m).padStart(2, '0')}min${String(s).padStart(2, '0')}sec`
}

/**
 * Le bouton : l'icône, ce qu'il ouvre, et LE CHIFFRE PAYÉ.
 * @param {number} heuresSupp secondes du total hebdomadaire
 */
export function BoutonDecompteHebdo({ heuresSupp, onClick }) {
  return (
    <button type="button" className="mc-bouton" onClick={onClick} aria-haspopup="dialog">
      <span className="mc-bouton-icone" aria-hidden="true">
        <CalendarClock size={20} />
      </span>
      <span className="mc-bouton-corps">
        <span className="mc-bouton-titre">Décompte hebdomadaire</span>
        {/*  ⚠️ LE CHIFFRE RESTE VISIBLE. Voir l'en-tête du fichier. */}
        <span className="mc-bouton-aide">
          La règle appliquée en paie · <strong>{heuresEtMinutes(heuresSupp)}</strong>
        </span>
      </span>
      <span className="mc-bouton-signe" aria-hidden="true">
        <ArrowRight size={16} />
      </span>
    </button>
  )
}

export default function ModaleDecompteHebdo({
  constat,
  bareme,
  pays,
  totalOvertime,
  surFermer,
}) {
  if (!constat || !bareme) return null
  const vide = constat.semaines.length === 0

  return (
    <FenetreModale
      eyebrow={pays ? `Heures supplémentaires · ${pays}` : 'Heures supplémentaires'}
      titre="Décompte hebdomadaire"
      labelledBy="mdh-titre"
      surFermer={surFermer}
      taille="large"
      pied={
        <button type="button" className="mc-fermer-pied" onClick={surFermer}>
          J’ai compris
        </button>
      }
    >
      <p className="mc-chapeau">
        La table de la page compte <strong>au jour</strong>, selon les réglages de
        l’entreprise. Le bulletin compte <strong>à la semaine</strong> (art. 147) :
        c’est ce constat-ci qui est payé. Seuil légal :{' '}
        <strong>{bareme.seuilHebdo} h</strong> par semaine, puis{' '}
        {bareme.tauxPalier1} % et {bareme.tauxPalier2} %.
      </p>

      {vide ? (
        <p className="mc-aplat">
          Aucune journée pointée sur la période : il n’y a pas de semaine à
          examiner.
        </p>
      ) : (
        <div className="mc-table-enveloppe">
          <table className="mc-table">
            <caption>
              Semaine du lundi au dimanche · heures supplémentaires au sens de
              l’article 147
            </caption>
            <thead>
              <tr>
                <th scope="col">Semaine</th>
                <th scope="col">Travaillé</th>
                <th scope="col">Heures sup.</th>
                <th scope="col">
                  dont {bareme.tauxPalier1} % / {bareme.tauxPalier2} %
                </th>
              </tr>
            </thead>
            <tbody>
              {constat.semaines.map((semaine) => (
                <tr key={semaine.lundi}>
                  <th scope="row">{formaterDateCourte(semaine.lundi)}</th>
                  <td>{heuresEtMinutes(semaine.heuresTravaillees)}</td>
                  <td>
                    <strong>{heuresEtMinutes(semaine.heuresSupp)}</strong>
                  </td>
                  <td>
                    {heuresEtMinutes(semaine.palier1)} /{' '}
                    {heuresEtMinutes(semaine.palier2)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td>
                  {heuresEtMinutes(
                    constat.semaines.reduce((s, x) => s + x.heuresTravaillees, 0),
                  )}
                </td>
                <td>
                  <strong>{heuresEtMinutes(constat.total.heuresSupp)}</strong>
                </td>
                <td>
                  {heuresEtMinutes(constat.total.palier1)} /{' '}
                  {heuresEtMinutes(constat.total.palier2)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <p className="mc-ecart" role="status">
        {totalOvertime > 0 || constat.total.heuresSupp > 0 ? (
          <>
            Écart entre les deux lectures :{' '}
            <strong>{heuresEtMinutes(constat.total.heuresSupp)} à la semaine</strong>{' '}
            contre <strong>{dureeLongue(totalOvertime)} au jour</strong>. Ce n’est
            pas une erreur : quatre journées de 9 h ne déclenchent rien à la
            semaine (36 h), alors qu’elles donnent 4 h « au jour ». C’est la
            lecture hebdomadaire qui est payée.
          </>
        ) : (
          <>Aucune heure supplémentaire dans les deux lectures.</>
        )}
      </p>
    </FenetreModale>
  )
}
