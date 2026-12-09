/**
 * LE REGISTRE DU PERSONNEL EN PDF
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CE FICHIER EST SÉPARÉ DE `registrePersonnel.js`
 * --------------------------------------------------------
 * Le contenu (qui, quel contrat, quels manques) est une décision : elle se
 * teste sans navigateur. La mise en page est une conséquence : elle a besoin
 * de jsPDF. Séparer les deux permet de vérifier les règles du registre dans
 * un test ordinaire — c'est ce que fait `registrePersonnel.test.js`.
 *
 * ⚠️ LES AVERTISSEMENTS SONT SUR LE DOCUMENT, PAS DANS L'ÉCRAN
 *
 *    Un registre imprimé circule sans son écran. Si les manques ne sont que
 *    dans l'interface, le papier qui arrive chez l'inspecteur est complet en
 *    apparence et faux en réalité. Ils sont donc imprimés en première page,
 *    avec les noms — un document qui sert à agir doit nommer.
 *
 * ⚠️ AUCUN CARACTÈRE EXOTIQUE
 *    jsPDF (police Helvetica) ne sait pas dessiner les émojis ni les points
 *    médians typographiques. Les libellés viennent de `registrePersonnel.js`,
 *    déjà en texte simple. Ne pas y introduire de « · » ni de « — » décoratif.
 */

import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { COLONNES, avertissementsRegistre } from './registrePersonnel'

const BLEU = [30, 58, 95]
const TERRE = [140, 90, 50]
const GRIS = [110, 110, 110]

/**
 * Écrit le registre dans un document jsPDF.
 *
 * @param {ReturnType<import('./registrePersonnel').construireRegistre>} registre
 * @returns {import('jspdf').jsPDF} le document, non téléchargé.
 *   Le rendu est séparé du téléchargement : un test peut inspecter le texte
 *   sans écrire de fichier.
 */
export function ecrireRegistrePdf(registre, { jsPDFCtor = jsPDF, autoTableFn = autoTable } = {}) {
  const doc = new jsPDFCtor({ unit: 'mm', format: 'a4', orientation: 'landscape' })
  const largeurPage = doc.internal.pageSize.getWidth()

  // ── En-tête ──────────────────────────────────────────────────────────────
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.setTextColor(...BLEU)
  doc.text('Registre du personnel', 14, 16)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...GRIS)
  const entete = [
    registre.entreprise ? `Entreprise : ${registre.entreprise}` : null,
    registre.edite_le ? `Edite le : ${registre.edite_le}` : null,
    `Effectif : ${registre.totaux.effectif}`,
  ].filter(Boolean).join('     ')
  doc.text(entete, 14, 22)

  // ── Les avertissements, EN PREMIER ───────────────────────────────────────
  //    Un registre incomplet doit se voir avant la liste, pas après.
  const alertes = avertissementsRegistre(registre)
  let y = 28

  if (alertes.length > 0) {
    doc.setFontSize(8)
    for (const a of alertes) {
      const lignes = doc.splitTextToSize(`! ${a.texte}`, largeurPage - 28)
      doc.setTextColor(...(a.gravite === 'manquant' ? TERRE : GRIS))
      doc.text(lignes, 14, y)
      y += lignes.length * 3.6 + 1.5
    }
    y += 2
  }

  // ── Le tableau ───────────────────────────────────────────────────────────
  const corps = registre.lignes.map(l => COLONNES.map(c => {
    const v = l[c.cle]
    return v === null || v === undefined ? '' : String(v)
  }))

  autoTableFn(doc, {
    startY: y,
    head: [COLONNES.map(c => c.titre)],
    body: corps.length > 0 ? corps : [['Aucun salarie', '', '', '', '', '', '', '']],
    styles: { fontSize: 8, cellPadding: 1.6, textColor: [30, 30, 30] },
    headStyles: { fillColor: BLEU, textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [247, 244, 239] },
    columnStyles: Object.fromEntries(
      COLONNES.map((c, i) => [i, { cellWidth: c.largeur }]),
    ),
    // ⚠️ Un manque ressort en gras : sur le papier, la colonne vide doit se
    //    remarquer sans relire les avertissements.
    didParseCell: (data) => {
      if (data.section !== 'body') return
      const colonne = COLONNES[data.column.index]?.cle
      const texte = String(data.cell.raw || '')
      if ((colonne === 'cnps' && texte === 'non renseigné')
        || (colonne === 'contrat' && texte === 'non renseigné')) {
        data.cell.styles.fontStyle = 'bold'
        data.cell.styles.textColor = TERRE
      }
    },
    margin: { left: 14, right: 14 },
  })

  // ── Pied de page : la mention qui engage ─────────────────────────────────
  const pages = doc.internal.getNumberOfPages()
  for (let p = 1; p <= pages; p += 1) {
    doc.setPage(p)
    const h = doc.internal.pageSize.getHeight()
    doc.setFontSize(7.5)
    doc.setTextColor(...GRIS)
    doc.setFont('helvetica', 'normal')
    doc.text(
      'Document etabli par En-Check. Il recense les salaries ; il ne remplace ni les contrats '
      + 'ni les declarations sociales.',
      14,
      h - 8,
    )
    doc.text(`Page ${p} / ${pages}`, largeurPage - 14, h - 8, { align: 'right' })
  }

  return doc
}

/** Nom de fichier sans accent ni espace : aucun système ne le refuse. */
export function nomFichierRegistre(registre) {
  const base = (registre?.entreprise || 'entreprise')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase() || 'entreprise'
  const quand = String(registre?.edite_le || '').slice(0, 10) || 'date'
  return `registre-personnel-${base}-${quand}.pdf`
}

/** Produit le document ET le télécharge. Le seul geste qui écrit un fichier. */
export function telechargerRegistrePdf(registre) {
  const doc = ecrireRegistrePdf(registre)
  doc.save(nomFichierRegistre(registre))
  return doc
}
