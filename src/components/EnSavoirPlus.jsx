// src/components/EnSavoirPlus.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 🔎 « EN SAVOIR PLUS » — le détail derrière, la décision devant
//
// LA RÈGLE QUE CE COMPOSANT MET EN ŒUVRE (13/12/2026)
//
//   Un message destiné à un responsable se lit en trois secondes. Ce qui
//   prend plus de trois secondes — les dates, les cas particuliers, la
//   mécanique — ne disparaît pas : il se PLIE.
//
//   Pourquoi un `<details>` natif et pas un bouton + état React :
//     · le clavier l'ouvre sans qu'on écrive une ligne de gestion de focus ;
//     · la recherche du navigateur (Ctrl+F) trouve le texte replié ;
//     · un lecteur d'écran annonce « replié / déplié », pas un mystérieux
//       bouton « En savoir plus » ;
//     · il fonctionne sans JavaScript, donc dans un e-mail ou un PDF.
//
// ⚠️ CE N'EST PAS `AdminExplication`. Celui-là vit dans les écrans
//    d'administration et emprunte leurs jetons de couleur (`--aa-*`). Ici, le
//    repli s'affiche au milieu d'une fiche salarié, sous les jetons de la
//    charte (`--charte-*`). Mélanger les deux jeux ferait un gris faux.
// ═══════════════════════════════════════════════════════════════════════════

import { ChevronDown } from 'lucide-react'

export default function EnSavoirPlus({
  titre = 'En savoir plus',
  children,
  className = '',
  //  `ouvert` sert aux tests et aux cas où le détail EST le message (une
  //  page d'aide, par exemple). Par défaut : replié, c'est la règle.
  ouvert = false,
}) {
  return (
    <details className={`sav-plus ${className}`.trim()} open={ouvert}>
      <summary className="sav-plus-resume">
        <ChevronDown size={13} aria-hidden="true" className="sav-plus-chevron" />
        <span>{titre}</span>
      </summary>
      <div className="sav-plus-texte">{children}</div>
    </details>
  )
}
