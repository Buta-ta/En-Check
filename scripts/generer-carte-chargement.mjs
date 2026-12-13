// Génération hors ligne : aucune bibliothèque cartographique à embarquer dans l'app.
// Préparer : npm install --prefix .arena/geo world-atlas@2.0.2 topojson-client@3 d3-geo@3
// Puis : node scripts/generer-carte-chargement.mjs
import { createRequire } from 'node:module'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { PAYS_CATALOGUE_CHARGEMENT } from '../src/data/couvertureChargement.js'

const require = createRequire(resolve('.arena/geo/package.json'))
const { feature } = await import(require.resolve('topojson-client'))
const { geoNaturalEarth1, geoPath } = await import(require.resolve('d3-geo'))
const atlas = JSON.parse(await readFile(require.resolve('world-atlas/countries-110m.json'), 'utf8'))
const pays = feature(atlas, atlas.objects.countries)
// Sans l'Antarctique, la carte est centrée sur les territoires habités.
pays.features = pays.features.filter((p) => p.id !== '010')
const projection = geoNaturalEarth1().fitExtent([[12, 12], [1428, 748]], pays)
const path = geoPath(projection).digits(1)
const ids = {
  BF: '854', BJ: '204', CD: '180', CF: '140', CG: '178', CI: '384',
  CM: '120', CV: '132', FR: '250', GA: '266', GH: '288', GM: '270',
  GN: '324', GQ: '226', GW: '624', ML: '466', NE: '562', NG: '566',
  SL: '694', SN: '686', TD: '148', TG: '768',
}
const sortie = {
  source: 'Natural Earth 1:110m (domaine public), world-atlas 2.0.2 (ISC)',
  viewBox: '0 0 1440 760',
  terres: path(pays),
  pays: PAYS_CATALOGUE_CHARGEMENT.map(({ code, position }) => {
    const territoire = pays.features.find((p) => p.id === ids[code])
    const [x, y] = projection(position).map((n) => Math.round(n * 10) / 10)
    // Le Cap-Vert est absent de la géométrie 110m ; son repère reste présent.
    if (!territoire && code !== 'CV') throw new Error(`Géométrie manquante : ${code}`)
    return { code, x, y, territoire: territoire ? path(territoire) : '' }
  }),
}
await mkdir('src/components/loading', { recursive: true })
await writeFile('src/components/loading/carteMonde.json', `${JSON.stringify(sortie)}\n`)
console.log(`Carte générée : ${sortie.pays.length} pays, ${JSON.stringify(sortie).length} caractères`)
