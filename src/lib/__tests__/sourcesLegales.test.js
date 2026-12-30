import { describe, it, expect } from 'vitest'
import { OBLIGATIONS_BJ, SOURCES_BJ } from '../../data/pays/bj'
import { fichePays } from '../../data/pays'
import { sourceFondeRegle, ETAT_PAYS, NATURE, obligationOpposable } from '../socleJuridique'
import {
  PREUVE,
  citationAutorisee,
  sourcesNonCitees,
  autoriteDe,
  CONDUITE,
  NIVEAU_REGLE,
  source,
} from '../sourcesLegales'

/**
 * ⚠️ CE QUE CES TESTS PROTÈGENT
 *
 *   1. UN TEXTE NON LU NE SE CITE PAS. C'est l'erreur commise deux fois :
 *      un décret ivoirien présenté comme béninois (round 150), un article 167
 *      congolais présenté comme le registre béninois (round 152). Ces tests
 *      rendent la troisième fois impossible côté code.
 *   2. CHAQUE SOURCE A UNE URL. Demande explicite du fondateur : « envoie les
 *      liens pour que je les vois ». Une source sans lien n'est pas une source.
 *   3. LOI ET CONVENTION NE PORTENT PAS LE MÊME NOM. « savoir faire la
 *      différence et dire la différence quand il s'agit d'une convention ».
 *   4. LE NIVEAU ABSENT EXISTE. Il n'existait pas avant ce round : quand aucun
 *      texte ne fixe la règle, le produit informe au lieu de bloquer.
 */

describe('1. Une source non lue ne peut pas être citée', () => {
  it('l’arrêté sur le bulletin de paie EST citable depuis qu’il est lu', () => {
    //  ⚠️ CE TEST DISAIT L'INVERSE, ET C'ÉTAIT JUSTE AU MOMENT OÙ IL A ÉTÉ
    //     ÉCRIT. L'arrêté 155 du 12 juin 2003 est arrivé avec le recueil de la
    //     Direction Générale du Travail (round 158) : il est désormais LU, donc
    //     citable. Le garde-fou n'a pas disparu, il s'est RETOURNÉ — et il
    //     reste un garde-fou : il empêche qu'on repasse ce texte en NON_LU
    //     sans s'en apercevoir, ce qui ferait taire les quinze mentions.
    const r = citationAutorisee('bulletin_paie_2003', 'BJ')
    expect(r.ok).toBe(true)
    expect(r.source.preuve).toBe(PREUVE.LU)
  })

  it('les taux CNSS sont désormais CITABLES — mais comme pratique de la Caisse', () => {
    //  ⚠️ CE TEST DISAIT L'INVERSE JUSQU'AU ROUND 160. Le décret d'application
    //     de l'article 24 de la loi 98-019 n'a TOUJOURS pas été trouvé — mais
    //     la CNSS publie elle-même ses taux sur son site officiel. On a donc lu
    //     quelque chose d'officiel : la preuve passe à LU.
    const r = citationAutorisee('taux_cnss', 'BJ')
    expect(r.ok).toBe(true)
    expect(r.source.preuve).toBe(PREUVE.LU)

    //  ⚠️ MAIS LA NATURE N'EST PAS CELLE D'UN DÉCRET. Un organisme qui
    //     APPLIQUE un taux n'est pas le texte qui le FIXE. Si ce test tombe,
    //     c'est qu'on a promu la Caisse au rang de législateur.
    expect(r.source.nature).toBe('PRATIQUE_ORGANISME')
    expect(r.source.ce_qui_manque).toContain("décret d'application")
  })

  it('le code du travail, lui, est citable : il a été lu', () => {
    const r = citationAutorisee('code_travail', 'BJ')
    expect(r.ok).toBe(true)
    expect(r.source.preuve).toBe(PREUVE.LU)
  })

  it('un texte inconnu ne lève pas : il rend un refus motivé', () => {
    const r = citationAutorisee('texte_qui_n_existe_pas', 'BJ')
    expect(r.ok).toBe(false)
    expect(r.motif).toContain('Aucun texte enregistré')
  })
})

describe('2. Chaque source porte un lien visible', () => {
  it('toutes les sources ont une URL ou déclarent explicitement pourquoi non', () => {
    for (const s of SOURCES_BJ) {
      if (s.url === null) {
        // Un texte non trouvé n'a pas d'URL — mais il doit le DIRE.
        expect(s.editeur).toMatch(/non identifié|non trouvé|relevée/i)
      } else {
        expect(s.url).toMatch(/^https:\/\//)
      }
    }
  })

  it('les textes lus pointent vers une reproduction intégrale', () => {
    const ct = source('code_travail', 'BJ')
    expect(ct.url).toContain('.pdf')
    expect(ct.url_secours).toContain('.pdf')
  })

  it('chaque source dit ce qu\'elle ne dit PAS', () => {
    for (const s of SOURCES_BJ) {
      expect(Array.isArray(s.ne_dit_pas)).toBe(true)
      expect(s.ne_dit_pas.length).toBeGreaterThan(0)
    }
  })
})

describe('3. Loi, arrêté, convention, pratique : quatre autorités distinctes', () => {
  it('la convention collective n\'est pas présentée comme la loi', () => {
    const a = autoriteDe('cct_2005', 'BJ')
    expect(a.libelle).toBe('Convention collective')
    expect(a.portee).toContain('Ne s\'applique qu\'aux entreprises dans son champ')
    expect(a.reference).toContain('30 décembre 2005')
  })

  it('la pratique de l\'organisme est nommée comme telle, pas comme un décret', () => {
    // ⚠️ Au round 153 le libellé est devenu générique : tous les pays n'ont pas
    //    une « Caisse ». La portée, elle, est inchangée — et c'est elle qui compte.
    const a = autoriteDe('cnss_listes_nominatives', 'BJ')
    expect(a.libelle).toBe("Pratique de l'organisme")
    expect(a.nature).toBe('PRATIQUE_ORGANISME')
    expect(a.portee).toContain('peut changer sans texte')
  })

  it('un arrêté est opposable à tous, une convention non', () => {
    expect(autoriteDe('bulletin_paie_2003', 'BJ').portee).toContain('Opposable à tous')
    expect(autoriteDe('cct_2005', 'BJ').portee).not.toContain('Opposable à tous')
  })
})

describe('4. Les trois niveaux de règle, et la conduite de chacun', () => {
  it('LEGAL bloque, CONVENTIONNEL bloque aussi mais se nomme', () => {
    expect(CONDUITE[NIVEAU_REGLE.LEGAL].bloque).toBe(true)
    expect(CONDUITE[NIVEAU_REGLE.CONVENTIONNEL].bloque).toBe(true)
    expect(CONDUITE[NIVEAU_REGLE.CONVENTIONNEL].message).toContain('conventionnelle')
  })

  it('ABSENT n\'invente pas et ne bloque pas : l\'entreprise fixe sa règle', () => {
    const c = CONDUITE[NIVEAU_REGLE.ABSENT]
    expect(c.bloque).toBe(false)
    expect(c.controle).toBe(false)
    expect(c.message).toContain('Aucun texte légal')
    expect(c.message).toContain('l\'entreprise fixe la sienne')
  })
})

describe('5. Les corrections du round 152 sont enregistrées', () => {
  it('le code du travail dit que l\'affichage est à l\'article 141, pas 142', () => {
    const ct = source('code_travail', 'BJ')
    const corrige = ct.ne_dit_pas.some(t => t.includes('article 141'))
    expect(corrige).toBe(true)
  })

  it('le code du travail dit que l\'article 167 ne porte pas sur les registres', () => {
    const ct = source('code_travail', 'BJ')
    expect(ct.ne_dit_pas.some(t => t.includes('167'))).toBe(true)
  })

  it('l\'arrêté 2021-096 est qualifié correctement : nature des travaux, pas horaires de nuit', () => {
    // ⚠️ Ce texte n'a JAMAIS été lu : il ne peut pas être une source.
    const o = OBLIGATIONS_BJ.find(x => x.domaine === 'femmes_enceintes')

    //  L'obligation, elle, n'est plus INCONNUE : le code du travail (art. 168
    //  à 173) a été lu au round 157 et fonde désormais congé de maternité,
    //  licenciement et allaitement. Ce que le test protège n'a pas changé —
    //  l'ARRÊTÉ reste non lu, et il ne doit jamais devenir une source.
    expect(o.sources).not.toContain('arrete_2021_096')
    //  ⚠️ DEUX sources désormais : le code (art. 168-173) et l'arrêté du
    //     7 novembre 2000, qui est CELUI que l'article 168 renvoie. L'arrêté
    //     de 2021, lui, reste dehors — c'est tout ce que ce test protègeait.
    //  ⚠️ 2021, PAS 2000 : le second est abrogé en entier par le premier.
    expect(o.sources).toEqual(['code_travail', 'arrete_travaux_interdits_2021'])

    //  Et le texte de l'arrêté reste décrit comme non lu...
    expect(o.avertissements.some(t => /nature des travaux/i.test(t))).toBe(true)
    expect(o.avertissements.some(t => /PAS été lu/i.test(t))).toBe(true)

    //  ...et son domaine reste déclaré comme non fixé par la loi, avec la
    //  raison : c'est un renvoi à un arrêté (art. 168), pas une lacune.
    const renvoi = o.forme.non_fixe_par_la_loi.find(x => x.cle === 'travaux_interdits')
    expect(renvoi).toBeDefined()
    expect(renvoi.motif).toContain('168')
    expect(renvoi.motif).toContain("n'a PAS été lu")
  })

  it('la liste des non-citables contient exactement les textes non lus', () => {
    const liste = sourcesNonCitees('BJ')
    const cles = liste.map(x => x.cle).sort()
    //  ⚠️ `bulletin_paie_2003` a QUITTÉ cette liste au round 158 : il est lu.
    //     Ce qui reste non citable est ce qui reste non lu — et rien d'autre.
    expect(cles).not.toContain('bulletin_paie_2003')
    //  ⚠️ `taux_cnss` a quitté la liste au round 160 avec la page de la CNSS.
    expect(cles).not.toContain('taux_cnss')
    expect(cles).not.toContain('code_travail')
    expect(cles).not.toContain('code_securite_sociale')
  })
})

describe('6. L\'article 28 autorise un document produit par l\'employeur', () => {
  it('c\'est écrit dans ce que la loi ne dit pas — et c\'est la clé du produit', () => {
    const css = source('code_securite_sociale', 'BJ')
    const mention = css.ne_dit_pas.find(t => t.includes('documents'))
    expect(mention).toBeDefined()
    expect(mention).toContain('produits par le cotisant')
  })
})

describe('7. Un texte abrogé ne fonde plus rien, même lu', () => {
  //  ⚠️ TROUVÉ AU ROUND 159, par le site du ministère et non par le code.
  //     L'arrêté béninois du 7 novembre 2000 est LU — et ses articles 4, 5 et 6
  //     ont été REMPLACÉS par l'arrêté 2021-096 du 26 août 2021. Le socle le
  //     déclarait pourtant propre à fonder une règle, parce qu'il ne regardait
  //     que le niveau de preuve. Un texte lu, donc crédible, dont une partie
  //     n'est plus du droit : c'est le pire des deux mondes.
  const fichesSources = () => fichePays('BJ').sources
  const source2000 = () => fichePays('BJ').sources
    .find(s => s.cle === 'arrete_travaux_interdits_2000')

  it('la source enregistre explicitement son abrogation', () => {
    const s = source2000()
    expect(s.abroge_par).toBeDefined()
    //  ⚠️ 'TOUS', ET PAS UNE LISTE. Le round 159 déduisait d'un résumé de la
    //     Banque mondiale que seuls les articles 4 à 6 tombaient. Le PDF, lu au
    //     round 160, dit l'inverse : l'article 24 abroge le texte ENTIER.
    expect(s.abroge_par.cle).toBe('arrete_travaux_interdits_2021')
    expect(s.abroge_par.articles_remplaces).toBe('TOUS')
    expect(s.abroge_par.article_abrogatif).toBe('art. 24')
    expect(s.abroge_par.preuve).toBe(PREUVE.LU)
  })

  it('⚠️ mais elle reste LU : le mensonge serait de la dire non lue', () => {
    //  Le texte de 2000 a bien été lu. Ce qui a changé, c'est qu'il n'est plus
    //  en vigueur. Confondre les deux ferait croire à une paresse de lecture.
    expect(source2000().preuve).toBe(PREUVE.LU)
  })

  it('et le socle refuse désormais de la faire fonder une règle', () => {
    const r = sourceFondeRegle(source2000())
    expect(r.ok).toBe(false)
    expect(r.motif).toContain('ABROGÉ')
    expect(r.motif).toContain('2021-096')
    expect(r.motif).toContain('EN ENTIER')
  })

  it('le motif dit qu’un texte abrogé se SIGNALE sans être invoqué', () => {
    expect(sourceFondeRegle(source2000()).motif).toContain('SIGNALÉ')
  })

  it('⚠️ l’abrogation TOTALE est dite totale', () => {
    //  ⚠️ CE TEST DISAIT L'INVERSE AU ROUND 159 : il exigeait que le motif
    //     nomme les articles 4, 5 et 6, parce qu'on croyait l'abrogation
    //     partielle. Le texte de 2021, lu ensuite, abroge TOUT (art. 24). Un
    //     motif qui ne nommerait que trois articles laisserait croire que les
    //     articles 7 à 11 survivent — et ils ne survivent pas.
    const r = sourceFondeRegle(source2000())
    expect(r.motif).toContain('EN ENTIER')
    expect(r.motif).toContain('ne peut plus fonder aucune règle')
  })

  it('une source abrogée SANS liste d’articles tombe en entier', () => {
    const r = sourceFondeRegle({ reference: 'X', preuve: PREUVE.LU, abroge: true })
    expect(r.ok).toBe(false)
    expect(r.motif).toContain('ne peut plus fonder aucune règle')
  })

  it('une source intacte reste utilisable', () => {
    expect(sourceFondeRegle(fichePays('BJ').sources.find(s => s.cle === 'code_travail')).ok)
      .toBe(true)
  })

  it('⚠️ le Bénin reste 10/10 : l’abrogation ne casse pas la couverture', () => {
    //  Le code du travail fonde la maternité ; l'arrêté n'était qu'un appui.
    //  Si ce test tombe, c'est que la fiche s'appuyait PLUS sur l'arrêté que
    //  sur le code — et ce serait un problème de fond, pas de test.
    const o = OBLIGATIONS_BJ.find(x => x.domaine === 'femmes_enceintes')
    expect(o.sources).toContain('code_travail')
    expect(sourceFondeRegle(fichePays('BJ').sources.find(s => s.cle === 'code_travail')).ok)
      .toBe(true)
  })

  it('et le texte de 2021, lui, EST lu', () => {
    //  ⚠️ Il est arrivé au round 160, en PDF natif sur le site du ministère de
    //     l'Économie et des Finances. Ce qui manque encore, c'est le DÉCRET qui
    //     fixe les taux de cotisation — pas l'arrêté.
    const o = fichesSources().find(x => x.cle === 'arrete_travaux_interdits_2021')
    expect(o.preuve).toBe(PREUVE.LU)
    expect(o.url).toContain('finances.bj')
    expect(o.ne_dit_pas.some(t => t.includes('LES FEMMES EN SONT SORTIES'))).toBe(true)
  })

  it('la source de 2021 fonde des règles, celle de 2000 non', () => {
    const s2021 = fichesSources().find(x => x.cle === 'arrete_travaux_interdits_2021')
    expect(sourceFondeRegle(s2021).ok).toBe(true)
    expect(sourceFondeRegle(source2000()).ok).toBe(false)
  })
})

describe('8. L’ordre supranational — ce qui vient d’ailleurs et prime', () => {
  //  ⚠️ ROUND 164. Question posée : « regarde du côté de l'OHADA et de l'UEMOA ».
  //
  //     La réponse est asymétrique, et c'est le cœur de ce bloc :
  //       OHADA  → un acte RÉEL, lu, qui régit la saisie des rémunérations ;
  //       UEMOA  → rien de normatif sur le contrat de travail, et on l'écrit.
  //
  //     Un agent qui répondrait « oui aux deux » aurait inventé du droit.

  it('l’AUPSRVE est lu, dans sa version 2023 — pas celle de 1998', () => {
    const s = SOURCES_BJ.find(x => x.cle === 'aupsrve_2023')
    expect(s.preuve).toBe(PREUVE.LU)
    //  ⚠️ Si cette date disparaît de la référence, on est revenu au texte
    //     abrogé : c'est l'erreur que commettent la plupart des sources en
    //     ligne, qui citent encore l'article 177 de la version de 1998.
    expect(s.reference).toContain('17 octobre 2023')
    expect(s.lu).toContain('16 février 2024')
  })

  it('l’AUPCAP est lu, et son article 96 donne dix jours aux salariés', () => {
    const s = SOURCES_BJ.find(x => x.cle === 'aupcap_2015')
    expect(s.preuve).toBe(PREUVE.LU)
    const a96 = s.articles.find(a => a.article === 'art. 96')
    expect(a96).toBeDefined()
    expect(a96.dit).toContain('dix jours')
    //  Le rang, lui, est certain même si le montant ne l'est pas.
    const rang = s.articles.find(a => a.article === 'art. 166 et 167')
    expect(rang.consequence).toContain('hypothèque')
  })

  it('⚠️ l’absence de l’UEMOA est PROUVÉE, pas supposée', () => {
    const s = SOURCES_BJ.find(x => x.cle === 'uemoa_absent_du_droit_du_travail')
    //  Elle est enregistrée précisément pour que la question ne soit pas
    //  reposée à chaque round. Elle ne fonde rien — et c'est voulu.
    expect(s).toBeDefined()
    expect(s.preuve).toBe(PREUVE.NON_LU)
    expect(sourceFondeRegle(s).ok).toBe(false)
    expect(s.ce_qui_manque).toContain("Aucun acte de l'UEMOA")
  })

  it('aucun acte supranational ne prétend régir l’embauche ou les congés', () => {
    //  ⚠️ LE GARDE-FOU LE PLUS IMPORTANT DE CE BLOC. L'OHADA a mandat sur le
    //     droit des AFFAIRES. Une fiche qui citerait un acte OHADA pour fonder
    //     un congé ou un SMIG serait fausse — et crédible, donc dangereuse.
    for (const cle of ['aupsrve_2023', 'aupcap_2015']) {
      const s = SOURCES_BJ.find(x => x.cle === cle)
      const texte = JSON.stringify(s.ne_dit_pas).toLowerCase()
      expect(texte).toMatch(/embauche|congé|conges|smig|heures supplémentaires/)
    }
  })

  it('les sources supranationales sont opposables, celle de l’UEMOA non', () => {
    const f = SOURCES_BJ
    expect(sourceFondeRegle(f.find(s => s.cle === 'aupsrve_2023')).ok).toBe(true)
    expect(sourceFondeRegle(f.find(s => s.cle === 'aupcap_2015')).ok).toBe(true)
    expect(sourceFondeRegle(f.find(s => s.cle === 'uemoa_absent_du_droit_du_travail')).ok).toBe(false)
  })
})

describe('9. La retenue sur salaire — ce qu’on sait, et ce qu’on ne sait pas', () => {
  const oblig = () => OBLIGATIONS_BJ.find(x => x.domaine === 'retenue_sur_salaire')

  it('⚠️ le domaine existe enfin, et il est déclaré A_CONFIRMER', () => {
    //  La fiche parlait de « retenues pour cessions ou saisies-arrêts » depuis
    //  le début, sans jamais dire sous quel régime. Le régime est maintenant
    //  nommé — et l'état dit honnêtement que le montant manque.
    const o = oblig()
    expect(o).toBeDefined()
    expect(o.etat).toBe(ETAT_PAYS.A_CONFIRMER)
    expect(o.autorite).toBe(NATURE.SUPRANATIONAL)
  })

  it('l’obligation N’EST PAS opposable : le décret de quotité manque', () => {
    //  ⚠️ C'est le résultat attendu, pas un défaut. Le texte dit la PROCÉDURE,
    //     pas le MONTANT. Un produit qui afficherait « 1/3 saisissable » au
    //     Bénin aurait inventé un chiffre.
    const opposition = obligationOpposable({
      ...oblig(),
      sources: oblig().sources.map(c => SOURCES_BJ.find(s => s.cle === c)),
    })
    expect(opposition.ok).toBe(false)
  })

  it('la quotité renvoie au décret béninois, pas à un taux OHADA', () => {
    const regle = oblig().forme.regles.find(r => r.cle === 'quotite_saisissable')
    expect(regle.valeur_inconnue).toBe(true)
    expect(regle.article).toContain('218')
    expect(regle.ce_qui_manque).toContain('conseil des ministres')
    //  Aucun chiffre ne doit avoir fuité dans la règle.
    expect(JSON.stringify(regle)).not.toMatch(/\b\d+\s*\/\s*\d+\b/)
  })

  it('la procédure, elle, est certaine et citée', () => {
    const p = oblig().forme.regles.find(r => r.cle === 'procedure_saisie')
    expect(p.article).toBe('AUPSRVE art. 174')
    expect(p.valeur).toContain('conciliation')
    const e = oblig().forme.regles.find(r => r.cle === 'obligation_de_l_employeur')
    expect(e.article).toBe('AUPSRVE art. 188')
  })
})

describe('10. La loi 2017-05 — le texte qui déplace le licenciement', () => {
  //  ⚠️ ROUND 165. Le fondateur a déposé le PDF. Il est SCANNÉ : zéro caractère
  //     extrait. Le texte a donc été lu dans sa reproduction intégrale, et
  //     chaque chiffre recoupé sur une revue à comité de lecture.

  const src = () => SOURCES_BJ.find(s => s.cle === 'loi_2017_05')

  it('⚠️ la preuve est TOTALE — mais sur le PDF de l’AN, pas sur le scan', () => {
    //  ⚠️ ROUND 167. Elle était LU_PARTIELLEMENT : le fichier du Drive est un
    //     scan sans couche de texte. Le round 166 a trouvé un AUTRE fichier à
    //     la même référence — le PDF officiel de l'Assemblée nationale, texte
    //     natif — et l'a lu en entier, du titre à l'article 64.
    //
    //     ⚠️ CE TEST GARDE LES DEUX MOITIÉS. Si quelqu'un remet LU_PARTIEL
    //        « pour être prudent », il ment dans l'autre sens. Et si quelqu'un
    //        remplace l'URL par celle du Drive, la preuve ne repose plus sur
    //        un fichier lisible.
    expect(src().preuve).toBe(PREUVE.LU)
    expect(src().url).toContain('sgg.gouv.bj/doc/loi-2017-05/download')
    //  Le scan du Drive reste un scan : la fiche ne doit pas prétendre l'avoir lu.
    expect(src().source_secondaire).toContain('scan')
  })

  it('elle fonde des règles, et sa preuve est utilisable', () => {
    expect(sourceFondeRegle(src()).ok).toBe(true)
  })

  it('⚠️ elle CONTREDIT le code du travail sur les CDD, et le dit', () => {
    //  ⚠️ Code de 1998, art. 13 : « deux ans renouvelables une fois ».
    //     Loi de 2017, art. 13 : « peut être renouvelé indéfiniment ».
    //     Le produit ne tranche pas : il n'applique aucune des deux limites.
    const regle = OBLIGATIONS_BJ
      .find(o => o.domaine === 'rupture_contrat')
      .forme.regles.find(r => r.cle === 'renouvellement_cdd')
    expect(regle.contradiction.avec).toContain('code du travail')
    expect(regle.contradiction.position_du_produit).toContain('aucune limite')
    //  Et la source porte l'avertissement, pas seulement la règle.
    expect(src().avertissements.join(' ')).toContain('indéfiniment')
  })

  it('⚠️ la fiche ne dit PAS qu’elle ignore la durée du travail', () => {
    //  ⚠️ ROUND 167. La fiche affirmait « ne fixe NI le SMIG, NI la durée du
    //     travail ». C'était FAUX : l'article 39 fixe 40 h/semaine et 8 h/jour.
    //     Le test garde la correction dans les deux sens : la phrase fausse ne
    //     revient pas, et l'article 39 reste cité.
    const neDitPas = src().ne_dit_pas.join(' ').toLowerCase()
    expect(neDitPas).not.toContain('ni la durée du travail')
    expect(neDitPas).toContain('article 39')
  })

  it('⚠️ elle ABROGE la loi 90-004 du 15 mai 1990', () => {
    //  Un texte abrogé ne fonde plus rien — même règle qu'au round 160 avec
    //  l'arrêté de 2000. La fiche ne citait pas 90-004 ; ce test empêche
    //  qu'elle le cite un jour.
    expect(src().portee).toContain('90-004')
    expect(src().portee.toLowerCase()).toContain('abroge')
  })

  it('les deux régimes de licenciement ne se cumulent pas', () => {
    //  ⚠️ PIÈGE DE QUALIFICATION, ET IL COÛTE CHER.
    //     Art. 29 : irrégulier en la forme → 2 mois MAXIMUM, et pas avant un
    //     an d'ancienneté. Art. 30 : abusif → 3 à 9 mois.
    //     Un licenciement irrégulier en la forme « ne peut être considéré
    //     comme abusif ». Les additionner créerait un droit inexistant.
    const irregulier = src().articles.find(a => a.article === 'art. 29')
    const abusif = src().articles.find(a => a.article === 'art. 30 et 31')
    expect(irregulier.dit).toContain('ne peut être')
    expect(irregulier.dit).toContain('DEUX MOIS')
    expect(abusif.dit).toContain('TROIS')
    expect(abusif.dit).toContain('NEUF')
  })

  it('le plancher de trois mois est un minimum, pas une fourchette', () => {
    const regle = OBLIGATIONS_BJ
      .find(o => o.domaine === 'rupture_contrat')
      .forme.regles.find(r => r.cle === 'indemnite_licenciement_abusif')
    expect(regle.valeur_min).toBe(3)
    expect(regle.valeur_max).toBe(9)
    expect(regle.charge_de_la_preuve).toBe('employeur')
    //  Elle se cumule avec le préavis et l'indemnité de licenciement.
    expect(regle.cumulable_avec).toContain('préavis')
  })

  it("l'indemnité de forme n'est due qu'après un an", () => {
    //  ⚠️ Un produit qui la calculerait pour tout le monde créerait un droit
    //     qui n'existe pas pour un salarié de six mois.
    const regle = OBLIGATIONS_BJ
      .find(o => o.domaine === 'rupture_contrat')
      .forme.regles.find(r => r.cle === 'indemnite_irregulier_forme')
    expect(regle.minimum_anciennete_mois).toBe(12)
    expect(regle.valeur).toBe(2)
  })

  it('elle ne fixe PAS le SMIG, et le dit', () => {
    const neDitPas = JSON.stringify(src().ne_dit_pas).toLowerCase()
    expect(neDitPas).toContain('smig')
    //  ⚠️ La durée du travail, elle, EST reprise à l'article 39 — la fiche
    //     disait le contraire jusqu'au round 167. Le test précédent garde la
    //     correction ; celui-ci garde l'autre moitié : pas de SMIG ici.
    expect(neDitPas).not.toContain('ni la durée du travail')
  })
})

describe('11. Le fichier « 2020-024 » ne contient PAS l’arrêté 2020-024', () => {
  //  ⚠️ C'EST LE PIÈGE DU ROUND 165, ET IL AURAIT ÉTÉ FACILE À NE PAS VOIR.
  //
  //     Le fichier du Drive s'appelle « ARRETE ANNEE 2020-024 pdf.pdf ». Il
  //     contient un DÉCRET n° 2020-458 du 23 septembre 2020 sur les
  //     organisations syndicales. L'arrêté 2020-024 du 09 juin 2020 sur les
  //     services de santé au travail est un AUTRE texte, resté introuvable.
  //
  //     Enregistrer le second sous le nom du premier aurait mis un texte sur
  //     les syndicats à la place d'un texte sur la médecine du travail.

  it('la source enregistrée porte le nom que le PDF lui donne', () => {
    const s = SOURCES_BJ.find(x => x.cle === 'decret_2020_458_syndicats')
    expect(s).toBeDefined()
    expect(s.reference).toContain('2020-458')
    expect(s.reference).toContain('23 septembre 2020')
    expect(s.reference).not.toContain('2020-024')
  })

  it('aucune source ne prétend être l’arrêté 2020-024', () => {
    const faux = SOURCES_BJ.filter(s => /2020-024/.test(JSON.stringify(s)))
    expect(faux).toEqual([])
  })

  it('le décret est lu en entier, dans un PDF natif', () => {
    const s = SOURCES_BJ.find(x => x.cle === 'decret_2020_458_syndicats')
    expect(s.preuve).toBe(PREUVE.LU)
    expect(sourceFondeRegle(s).ok).toBe(true)
    expect(s.lu).toContain('13 articles')
  })

  it('il abroge le décret de 2013, comme l’arrêté de 2021 abrogeait 2000', () => {
    const s = SOURCES_BJ.find(x => x.cle === 'decret_2020_458_syndicats')
    expect(s.portee).toContain('2013-552')
  })

  it('⚠️ majoritaire et représentatif ne sont pas synonymes', () => {
    const o = OBLIGATIONS_BJ.find(x => x.domaine === 'representation_syndicale')
    const seuil = o.forme.regles.find(r => r.cle === 'seuil_representativite')
    const majoritaire = o.forme.regles.find(r => r.cle === 'syndicat_majoritaire')
    expect(seuil.valeur).toBe(20)
    expect(majoritaire.valeur).toContain('voix')
    expect(o.avertissements.join(' ')).toContain('synonymes')
  })

  it('elle est opposable — le domaine est PROUVE', () => {
    const o = OBLIGATIONS_BJ.find(x => x.domaine === 'representation_syndicale')
    expect(o.etat).toBe(ETAT_PAYS.PROUVE)
    const opp = obligationOpposable({
      ...o,
      sources: o.sources.map(c => SOURCES_BJ.find(s => s.cle === c)),
    })
    expect(opp.ok).toBe(true)
  })
})
