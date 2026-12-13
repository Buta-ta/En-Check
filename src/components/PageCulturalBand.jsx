import { KenteWovenTapestrySvg } from './AfroCulturalSvg'
import { AbomeyFriseSvg } from './AbomeySvg'
import { KorhogoFriseSvg } from './KorhogoSvg'
import { DogonFriseSvg } from './DogonSvg'
import { NsibidiFriseSvg } from './NsibidiSvg'
import { BeninSvg } from './BeninSvg'
import { culturalMotifForPath } from './culturalMotif'
import './PageCulturalBand.css'

/*  ⚠️ `motif` FORCE LE DESSIN, POUR UN SEUL EMPLACEMENT.
    La page des heures supplémentaires porte une bande aso-oke fine depuis son
    en-tête. Le tiroir des règles, lui, a demandé le bogolan (13/12/2026) : le
    même chemin ne peut pas rendre les deux, et changer le motif de la PAGE
    pour habiller une modale serait payer l'un par l'autre. Le prop dit donc
    explicitement « ici, c'est du bogolan » — le chemin reste la source par
    défaut partout ailleurs. */
export default function PageCulturalBand({ pathname, placement = 'top', motif: force }) {
  const motif = force || culturalMotifForPath(pathname)
  return <div className={`ec-cultural-band ec-cultural-${placement}`} data-cultural-motif={motif} aria-hidden="true">
    {motif === 'kente' && <KenteWovenTapestrySvg/>}
    {motif === 'abomey' && <AbomeyFriseSvg/>}
    {motif === 'korhogo' && <KorhogoFriseSvg/>}
    {motif === 'dogon' && <DogonFriseSvg/>}
    {motif === 'nsibidi' && <NsibidiFriseSvg/>}
    {motif === 'benin' && <BeninSvg/>}
  </div>
}
