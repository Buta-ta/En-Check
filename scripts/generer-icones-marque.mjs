/*  ═══ LA FABRIQUE DES ICÔNES DE LA MARQUE (08/12) ═══

    Une seule figure, deux sorties : `src/components/EnCheckBrandMark.jsx` pour
    l'écran, et ce script pour les fichiers de `public/` — l'icône du manifeste
    PWA, l'icône Apple, le favicon, l'image des notifications. Sans ce script,
    les deux dessins divergeraient au premier changement, et le fondateur se
    retrouverait avec une tablette dans l'application et autre chose sur son
    écran d'accueil.

    Usage : node scripts/generer-icones-marque.mjs
    Dépendance : `sharp` n'est PAS dans le package.json (il ne sert qu'ici, une
    fois par changement de marque). L'installer à la demande :
      npm i --no-save sharp
    Sans lui, le script s'arrête avec un message clair et ne touche à rien.

    Trois règles, héritées du composant :
      · les trois couleurs sont celles de la charte (D-001) — aucun hexadécimal
        d'invention, et surtout PAS d'or : le boîtier reste l'encre espresso ;
      · aucune ombre, aucun dégradé (D-016) ;
      · l'icône maskable d'Android a une ZONE SÛRE : tout ce qui compte doit
        tenir dans le cercle de 80 % du côté. La marque tient dans 74 %, la
        plaque de fond est pleine jusqu'aux bords — c'est elle qui est rognée,
        pas la marque. */
import { writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

/* Les trois valeurs de la charte, recopiées des jetons (`src/styles/tokens.css`).
   Ce script vit hors de `src/` : le contrôle C1 ne le lit pas, mais les valeurs
   sont les mêmes — et c'est le seul endroit où elles sont écrites en clair. */
const ENCRE = '#2A1708'
const APLAT = '#A26537'
const SABLE = '#F3E9DA'
const SURFACE = '#FBF4E9'

const CENTRE = { x: 47, y: 51 }
const ARCS = [[5.9, 6.6], [11.6, 12.8], [17.3, 19.0]]

function anneau(rx, ry) {
  const point = (degre) => {
    const a = (degre * Math.PI) / 180
    return [(CENTRE.x + Math.cos(a) * rx).toFixed(2), (CENTRE.y + Math.sin(a) * ry).toFixed(2)]
  }
  const [x0, y0] = point(120)
  const [x1, y1] = point(60)
  return `M ${x0} ${y0} A ${rx} ${ry} 0 1 1 ${x1} ${y1}`
}

/** La marque seule, sur un carré de `viewBox` 0 0 100 100. */
function figure({ fond = null, plaque = false }) {
  const ecran = plaque ? SURFACE : (fond || SABLE)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">
${plaque ? `  <circle cx="50" cy="50" r="61.5" fill="${SURFACE}"/>` : ''}
  <g fill="${ENCRE}">
    <polygon points="33,76 38,76 28,84 23,84"/>
    <polygon points="67,76 62,76 72,84 77,84"/>
    <rect x="17" y="84" width="66" height="2" rx="1"/>
    <rect x="17" y="22" width="66" height="54" rx="7"/>
  </g>
  <rect x="22" y="27" width="56" height="44" rx="4" fill="${ecran}"/>
  <rect x="79.2" y="62" width="2.4" height="7" rx="1.2" fill="${ecran}" opacity="0.62"/>
  <g fill="${ecran}" opacity="0.62">
    ${[28, 38, 48].map((x) => `<rect x="${x}" y="29" width="8" height="2.8" rx="1.4"/>`).join('\n    ')}
  </g>
  <g fill="none" stroke="${APLAT}" stroke-width="2.4" stroke-linecap="round">
    ${ARCS.map(([rx, ry]) => `<path d="${anneau(rx, ry)}"/>`).join('\n    ')}
  </g>
  <path d="M 56 54 L 63 62 L 74 45" fill="none" stroke="${ENCRE}" stroke-width="7.4" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`
}

/** L'icône complète : la plaque de sable bord à bord, la marque par-dessus. */
function icone(taille, { maskable = false } = {}) {
  const interieur = figure({ fond: SABLE, plaque: false })
  //  Maskable : la marque est réduite à 74 % et centrée ; les 13 % de chaque
  //  côté sont de la plaque, que le masque d'Android peut rogner sans perte.
  const echelle = maskable ? 74 : 88
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${taille} ${taille}" width="${taille}" height="${taille}">
  <rect width="${taille}" height="${taille}" fill="${SABLE}"/>
  <svg x="${(taille * (100 - echelle)) / 200}" y="${(taille * (100 - echelle)) / 200}"
       width="${(taille * echelle) / 100}" height="${(taille * echelle) / 100}"
       viewBox="0 0 100 100">${interieur.replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>
</svg>`
}

async function main() {
  let sharp
  try {
    sharp = (await import('sharp')).default
  } catch {
    console.error('sharp manque : `npm i --no-save sharp`, puis relancer. Rien n’a été écrit.')
    process.exit(1)
  }

  const ecrire = async (nom, svg, taille) => {
    const sortie = join(ROOT, 'public', nom)
    await sharp(Buffer.from(svg), { density: 600 }).resize(taille, taille).png().toFile(sortie)
    console.log(`✓ public/${nom} (${taille} px)`)
  }

  await ecrire('pwa-512x512.png', icone(512), 512)
  await ecrire('pwa-192x192.png', icone(192), 192)
  await ecrire('icon-512.png', icone(512, { maskable: true }), 512)
  await ecrire('icon-192.png', icone(192, { maskable: true }), 192)
  await ecrire('icon.png', icone(388), 388)

  //  Le favicon : un ICO à plusieurs tailles, emballé à la main (16, 32, 48)
  //  à partir des PNG que sharp vient de produire.
  const tailles = [16, 32, 48]
  const pngs = await Promise.all(
    tailles.map((t) => sharp(Buffer.from(icone(t)), { density: 600 }).resize(t, t).png().toBuffer()),
  )
  const entetes = []
  let decalage = 6 + 16 * pngs.length
  for (let i = 0; i < pngs.length; i++) {
    const e = Buffer.alloc(16)
    e.writeUInt8(tailles[i] === 256 ? 0 : tailles[i], 0)
    e.writeUInt8(tailles[i] === 256 ? 0 : tailles[i], 1)
    e.writeUInt8(0, 2)
    e.writeUInt8(0, 3)
    e.writeUInt16LE(1, 4)
    e.writeUInt16LE(32, 6)
    e.writeUInt32LE(pngs[i].length, 8)
    e.writeUInt32LE(decalage, 12)
    decalage += pngs[i].length
    entetes.push(e)
  }
  const ico = Buffer.alloc(6)
  ico.writeUInt16LE(0, 0)
  ico.writeUInt16LE(1, 2)
  ico.writeUInt16LE(pngs.length, 4)
  writeFileSync(join(ROOT, 'public', 'favicon.ico'), Buffer.concat([ico, ...entetes, ...pngs]))
  console.log('✓ public/favicon.ico (16, 32, 48)')
}

main()
