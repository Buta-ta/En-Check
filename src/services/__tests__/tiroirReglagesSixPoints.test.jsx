// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════════════════════
//  ⚖️ LE TIROIR DES RÈGLES — SIX DEMANDES DU 13/12/2026
// ═══════════════════════════════════════════════════════════════════════════
//  « ARRÊTE DE FAIRE SEMBLANT ET DE RÉPONDRE PAR COMPLAISANCE. »
//  Les six points, chacun avec sa preuve dans le DOM ou dans la feuille :
//
//   1. la frappe est LIBRE (c'est moi qui l'avais bloquée) ;
//   2. une alerte ROUGE nomme le plancher, sous le champ concerné ;
//   3. chaque refus est NOMMÉ, et l'avis s'efface au clic ;
//   4. les deux bandeaux sont en bogolan ;
//   5. l'en-tête est une RANGÉE (croix à droite, jamais sous le titre) ;
//   6. le pays non lu n'est pas décrit comme « ce pays ne fixe pas de taux ».
// ═══════════════════════════════════════════════════════════════════════════

import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { planchersDuPays } from '../../lib/conformiteMajorations'

const CSS = readFileSync('src/pages/HeuresSupplementaires.css', 'utf8')
const PAGE = readFileSync('src/pages/HeuresSupplementaires.jsx', 'utf8')
const BANDES = readFileSync('src/components/PageCulturalBand.css', 'utf8')

/*  ⚠️ Un garde-fou de feuille se lit SANS les commentaires : celui qui raconte
    un défaut cite le défaut. On juge le code, pas la prose. */
const CSS_NU = CSS.replace(/\/\*[\s\S]*?\*\//g, '')
const PAGE_NU = PAGE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')

describe('1. la frappe est libre', () => {
  it('aucune fonction ne réécrit la valeur pendant qu’on tape', () => {
    /*  ⚠️ LE DÉFAUT QUE J'AI INTRODUIT : `saisirDansLePlancher` remplaçait la
        saisie par le plancher à chaque frappe. Taper « 1 » puis « 0 » donnait
        120 % — le clavier devenait inutilisable et il fallait les flèches.
        ⚠️ La borne du champ (`min`) reste : elle est du navigateur, elle ne
        retire rien au clavier. C'est la RÉÉCRITURE en JS qui part. */
    expect(PAGE_NU).not.toContain('saisirDansLePlancher')
  })

  it('le champ garde sa borne native, mais elle ne piège plus la saisie', () => {
    expect(PAGE_NU).toContain("min={plancherDuChamp('rate_normal')")
  })
})

describe('2. l’alerte rouge dit le plancher, sous le champ', () => {
  it('le Bénin a un plancher établi — l’alerte peut nommer 12 %', () => {
    const bj = planchersDuPays({ pays: 'BJ' })
    expect(bj.disponible).toBe(true)
    expect(bj.planchers.palier1).toBe(12)
  })

  it('l’alerte prend l’encre d’erreur de la charte, et le mot avec', () => {
    /*  ⚠️ « bien rouge » : c'est la demande, deux fois répétée. La charte
        réserve le rouge à la destruction (C7) ; ceci est un arbitrage du
        fondateur, assumé. ⚠️ La couleur ne porte JAMAIS seule : le texte dit
        « inférieur au minimum légal ». */
    expect(CSS_NU).toMatch(/\.ot-plancher-\w*alerte[^{]*\{[^}]*color:\s*var\(--charte-erreur\)/s)
    expect(PAGE_NU).toContain('ot-plancher-alerte')
  })
})

describe('3. chaque refus est nommé, et s’efface au clic', () => {
  it('le refus de plancher nomme le champ ET le chiffre', () => {
    /*  ⚠️ « Rien n'a été enregistré » était CONSTANT : plafond vide, alerte
        sans seuil, refus de plancher, panne réseau — même titre. Un message
        qui ne change pas ne distingue rien.
        ⚠️ Le titre nomme donc le champ fautif : « Taux jours fériés refusé ». */
    /*  ⚠️ Le refus doit citer le libellé du manquement renvoyé par le module,
        et pointer SON champ — plus de focus systématique sur `rate_normal`. */
    expect(PAGE_NU).toContain('manquements.map(messageNonConformite).join')
    expect(PAGE_NU).toContain('CHAMP_PAR_CLE[premier.cle]')
    expect(PAGE_NU).toContain('${premier.libelle}')
  })

  it('l’avis est effacé au moment du clic, pas à la frappe suivante', () => {
    /*  ⚠️ L'effacement doit être la PREMIÈRE ligne du gestionnaire : c'est ce
        qui garantit que le message lu vient du clic qu'on vient de faire, et
        pas du précédent. */
    const debut = PAGE_NU.slice(PAGE_NU.indexOf('const handleSaveSettings = async () => {'))
    const tete = debut.slice(0, debut.indexOf('const enterpriseId ='))
    expect(tete).toContain('setAvisReglages(null)')
  })
})

describe('4. les deux bandeaux sont en bogolan', () => {
  /*  ⚠️ CE QUE CE BLOC VÉRIFIAIT ÉTAIT FAUX, ET IL VALIDAIT MON ERREUR (14/12/2026).
      Il exigeait `/images/tiroir-regles-bogolan.webp` — l'image que J'AVAIS
      baptisée « bogolan » parce que le fondateur me l'avait envoyée. Mais le
      bogolan de la maison, celui de Paie, Contrat, Absences et Références, est
      `paie-bogolan-haut.webp` / `paie-bogolan-bas.webp`. Un test qui verrouille
      un nom de fichier ne vérifie pas une charte : il gèle une décision que
      personne n'a prise.
      ⚠️ Et l'échelle qu'il exigeait (28 px) était précisément celle qui laissait
      une couture : une tuile de 566 px pour un tiroir de 760. Le test disait
      « c'est bon » sur un défaut visible. */
  it('le tiroir prend le motif bogolan de la maison, pas celui que j’avais nommé', () => {
    expect(BANDES).toContain("motif='bogolan'")
    //  La source du motif : le fond de la maison, le même que la page Paie.
    expect(BANDES).toMatch(
      /\.ec-cultural-band\[data-cultural-motif='bogolan'\] \{[^}]*paie-bogolan-haut\.webp/s,
    )
    //  Le pied a son propre dessin : il n'est pas une tranche du haut.
    expect(BANDES).toMatch(
      /\.ec-cultural-band\[data-cultural-motif='bogolan'\]\.ec-cultural-bottom \{[^}]*paie-bogolan-bas\.webp/s,
    )
    //  ⚠️ Et le tiroir ne porte plus le fichier au mauvais nom.
    expect(CSS_NU).not.toContain('tiroir-regles-bogolan')
  })

  it('les bandes gardent les PROPORTIONS du dessin — ni étirées, ni écrasées', () => {
    /*  ⚠️ LA LEÇON, ET ELLE M'A COÛTÉ DEUX PASSAGES (14/12/2026).
        Mon test précédent exigeait « la tuile doit être plus large que le
        tiroir ». Il passait — et l'écran était faux, parce que la règle qui
        l'accompagnait (`100% 76px`) ÉTIRAIT le dessin dans un seul axe : sur
        un tiroir de 1447 px, le motif gagnait 40 % de hauteur et paraissait
        épais. Mesurer la tuile ne suffit pas ; c'est le RAPPORT qu'il faut
        regarder, et cette fois je n'ai pas le droit de me tromper deux fois.
        ⚠️ La règle juste était déjà dans la maison : `auto 100%` +
          `repeat-x`. Le motif garde ses proportions, la répétition comble la
          largeur. On vérifie donc ce couple, pas un nombre de pixels. */
    const bloc = (sel) => {
      const i = CSS_NU.indexOf(sel + ' {')
      expect(i, sel + ' est introuvable').toBeGreaterThan(-1)
      return CSS_NU.slice(i, CSS_NU.indexOf('}', i))
    }
    const haut = bloc('.ot-drawer > .ec-cultural-top')
    const bas = bloc('.ot-drawer > .ec-cultural-bottom')

    for (const [nom, blocCss] of [['haut', haut], ['bas', bas]]) {
      expect(blocCss, `${nom} : le dessin ne doit pas être étiré`)
        .toContain('background-size: auto 100%')
      expect(blocCss, `${nom} : une largeur en % étirerait le motif`)
        .not.toMatch(/background-size:\s*100%/)
      expect(blocCss, `${nom} : la largeur se comble par répétition`)
        .toContain('background-repeat: repeat-x')
    }

    /*  ⚠️ Et le rapport est celui du fichier : 1536 × 76 en haut, 1536 × 32 en
        bas. La hauteur choisie ne doit pas déformer ce rapport — ici elle ne
        le PEUT PAS, puisque la largeur suit `auto`. On vérifie seulement que la
        bande reste discrète : moins du dixième de la hauteur du tiroir. */
    const hauteur = Number((haut.match(/height:\s*(\d+)px/) || [])[1])
    expect(hauteur).toBeGreaterThan(0)
    expect(hauteur, 'un bandeau ne doit pas manger le tiroir')
      .toBeLessThan(1447 / 10)
  })

  it('aucune règle ne laisse l’aso-oke sur le pied du tiroir', () => {
    /*  ⚠️ C'était LE défaut du second passage : la règle générique
        `.ec-cultural-bottom` de 32 px reprenait la main, et la page heures sup
        porte l'aso-oke. Un tiroir à deux maisons. */
    expect(BANDES).not.toMatch(/\.ot-drawer[^{]*aso-oke/)
  })
})

describe('5. l’en-tête est une rangée, la croix à droite', () => {
  it('la règle de l’en-tête n’est pas suspendue à une virgule', () => {
    /*  ⚠️ LE DÉFAUT DE LA CAPTURE : `.ot-rules-header,` suivi d'un commentaire
        de sept lignes, puis `.ot-releve { … }`. Le sélecteur n'a jamais reçu
        son corps ; `display: flex` manquait, donc `space-between` ne faisait
        rien, et la croix tombait sous le titre.
        ⚠️ Ce test est écrit pour ne plus jamais pouvoir être vert avec une
        virgule en fin de sélecteur : on lit la feuille SANS commentaires. */
    const bloc = CSS_NU.slice(CSS_NU.indexOf('.ot-rules-header {'))
    const corps = bloc.slice(0, bloc.indexOf('}'))
    expect(corps).toContain('display: flex')
    expect(corps).toContain('justify-content: space-between')
    /*  Et aucune liste de sélecteurs qui traînerait juste avant. */
    expect(CSS_NU).not.toMatch(/\.ot-rules-header\s*,\s*\{/)
    expect(CSS_NU).not.toMatch(/\.ot-rules-header\s*,\s*\./)
  })

  it('un seul bloc porte ce sélecteur, sans doublon plus bas', () => {
    /*  ⚠️ On ne compte que le bloc de PREMIER NIVEAU : la version mobile
        (`.ot-rules-header { padding: … }` dans un `@media`) est légitime, elle
        ne redéclare pas la rangée. Ce qui est interdit, c'est un second bloc
        qui croirait reposer `display` sans le faire. */
    const occurrences = CSS_NU.match(/\n\.ot-rules-header \{/g) || []
    expect(occurrences).toHaveLength(1)
  })

  it('la croix est poussée à droite même si la rangée casse', () => {
    expect(CSS_NU).toMatch(/\.ot-rules-header > :last-child \{[^}]*margin-left:\s*auto/s)
  })
})

describe('6. un pays non lu n’est pas décrit comme un pays sans taux', () => {
  it('le Congo n’a pas de plancher établi, et la fiche le dit', () => {
    const cg = planchersDuPays({ pays: 'CG' })
    expect(cg.disponible).toBe(false)
    expect(cg.motif).toBeTruthy()
  })

  it('la phrase ne prétend plus que le pays « ne fixe pas de taux »', () => {
    /*  ⚠️ « ce pays ne fixe pas de taux » est une opinion sur la loi
        congolaise. La vérité est « nous n'avons lu aucun texte pour ce pays ».
        Les deux phrases n'engagent pas la même chose. */
    expect(PAGE_NU).not.toContain('ce pays ne fixe pas de taux')
    expect(PAGE_NU).toContain('non établies')
  })
})

/*  ═══════════════════════════════════════════════════════════════════════════
    7. CE QUE LE CLIC FAIT VRAIMENT (14/12/2026)
    Défaut signalé, capture à l'appui : on change un TAUX, on clique
    Sauvegarder, et le tiroir répond « Rien n'a été enregistré — plafond
    journalier ». Personne n'avait touché au plafond.
    Trois règles du fondateur, mot pour mot :
      · sous le plancher → j'avertis ET je ne sauvegarde pas, en disant pourquoi ;
      · au-dessus → je sauvegarde vraiment, et je le dis ;
      · un plafond vide (« laisser vide pour 8 h ») ne bloque rien.
    ═══════════════════════════════════════════════════════════════════════════ */
describe('7. le clic fait ce qu’il dit', () => {
  const CORPS = (() => {
    const i = PAGE_NU.indexOf('const handleSaveSettings = async () => {')
    expect(i, 'handleSaveSettings introuvable').toBeGreaterThan(-1)
    /*  Jusqu'au `try {` : ce qui est décidé AVANT d'écrire en base. */
    return PAGE_NU.slice(i, PAGE_NU.indexOf('setSavingSettings(true)', i))
  })()

  it('sous le plancher, le refus est prononcé AVANT la base — et parle au présent', () => {
    /*  ⚠️ Avant, la requête partait et c'est la base qui refusait. Le résultat
        était juste, mais un écran qui a déjà la réponse n'a pas à la demander
        à distance : une coupure réseau aurait transformé un refus de la loi en
        « erreur de sauvegarde ».
        ⚠️ Et « Je n'enregistre pas » est au PRÉSENT : « rien ne sera
        enregistré sous ce seuil » laissait croire que CE clic avait peut-être
        écrit quelque chose. */
    expect(CORPS).toContain('Je n’enregistre pas')
    expect(CORPS).toContain('Rien n’a été écrit en base')
    //  La comparaison au plancher, champ par champ, depuis la fiche pays.
    expect(CORPS).toContain('planchersMajorations.plancher(cle)')
    expect(CORPS).toContain('sousPlancher.push')
  })

  it('le refus de plancher est un refus, pas une alerte : rien ne part en base', () => {
    /*  ⚠️ Le `return` est la preuve : après un refus, on ne descend pas vers
        `saveOvertimeSettings`. On vérifie l'ordre, pas la présence. */
    const iRefus = CORPS.indexOf('sousPlancher.push')
    const iRetour = CORPS.indexOf('return', CORPS.indexOf('if (sousPlancher.length > 0)'))
    const iLoi = CORPS.indexOf('setAvisReglages', iRefus)
    expect(iRetour).toBeGreaterThan(iLoi)
  })

  it('un plafond vide (null) n’est pas un zéro, et ne bloque plus une sauvegarde de taux', () => {
    /*  ⚠️ LE BUG EXACT DE LA CAPTURE. `null` est la valeur légitime du plafond
        quand l'entreprise laisse celui du pays. `Number(null)` vaut 0 : le
        garde-fou y voyait une saisie de zéro et refusait une sauvegarde qui
        n'avait rien à voir avec lui. */
    const iPlafond = CORPS.indexOf("settingsForm.plafond_journalier_heures !== undefined")
    expect(iPlafond, 'le garde-fou du plafond a disparu').toBeGreaterThan(-1)
    const condition = CORPS.slice(iPlafond, CORPS.indexOf('{', iPlafond))
    expect(condition, '`null` doit sortir de la condition avant `Number()`')
      .toContain('settingsForm.plafond_journalier_heures !== null')
  })

  it('au-dessus du plancher, la sauvegarde est appelée — et le succès dit « tels quels »', () => {
    expect(PAGE_NU).toContain('FeatureService.saveOvertimeSettings')
    /*  ⚠️ « Enregistré » seul ne dit pas si un taux a été relevé. Le succès
        sépare donc les deux cas : relevé au plancher, ou passé tel quel. */
    expect(PAGE_NU).toContain('Tous au-dessus du minimum légal')
    expect(PAGE_NU).toContain("ton: 'succes'")
  })

  it('l’alerte sous le champ parle au présent, elle aussi', () => {
    expect(PAGE_NU).toContain('Je n’enregistre pas sous ce')
    expect(PAGE_NU).not.toContain('Rien ne sera enregistré sous ce')
  })

  it('un refus qui désigne un champ se colle en bas de la zone visible', () => {
    /*  ⚠️ Défaut de la capture : le refus tombait derrière le pied, le champ
        coupé au-dessus. On ne lisait pas de quel chiffre il parlait.
        ⚠️ `sticky` et pas `fixed` : l'avis reste dans le flux, pousse le pied
        au lieu de le recouvrir — et ne masque jamais « Sauvegarder ». */
    expect(PAGE_NU).toContain("avisReglages.champ ? ' ot-rules-avis--situe'")
    expect(CSS_NU).toMatch(/\.ot-rules-avis--situe\s*\{[^}]*position:\s*sticky/s)
    expect(CSS_NU).toMatch(/\.ot-rules-avis--situe\s*\{[^}]*bottom:\s*0/s)
  })
})
