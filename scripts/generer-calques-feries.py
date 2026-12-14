"""Calques de la scène 2 choisie : copies de pixels, aucune nouvelle génération.

Fabrication : Pillow, numpy, opencv-python-headless. Source WebP livrée dans
public/images. Coordonnées relevées sur l'image originale 1568 × 1568.
Comme Absences : pixels voisins étendus sous les contours ; seuls de très fins
liserés sont révélés par les faibles rotations. La source complète reste le
repli immédiat et l'affichage sans mouvement. Pas de détourage par IA externe.
"""
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

DEST = Path(__file__).resolve().parent.parent / 'public/images'
source = Image.open(DEST / 'feries-loading-calendrier-partage.webp').convert('RGB')
w, h = source.size
CONTOURS = {
    'calendrier': [(527,820),(1003,818),(1061,986),(455,986)],
    'fiche': [(1037,895),(1102,885),(1115,926),(1050,934)],
    'collegue-centre': [(695,798),(725,760),(735,714),(727,665),(736,620),(739,557),(754,508),(779,469),(790,437),(781,399),(784,353),(805,319),(833,300),(877,301),(906,314),(925,340),(934,374),(938,410),(949,448),(972,478),(982,523),(976,569),(977,617),(964,651),(966,675),(959,716),(940,755),(943,794),(800,794),(773,813),(746,809),(726,816)],
    'collegue-gauche': [(417,783),(432,704),(449,670),(470,644),(488,626),(481,607),(478,573),(493,526),(515,491),(546,470),(578,465),(610,475),(629,498),(641,530),(637,558),(625,582),(613,614),(624,632),(653,649),(672,681),(683,712),(694,769),(682,788),(646,803),(662,818),(632,827),(598,816),(560,821),(520,815),(465,809)],
    'collegue-droite': [(901,791),(910,738),(923,693),(939,654),(958,632),(960,603),(958,559),(975,513),(1000,484),(1038,473),(1072,491),(1096,519),(1095,547),(1111,581),(1119,624),(1138,651),(1148,696),(1148,761),(1141,798),(1118,818),(998,822),(977,819),(938,814)],
    'collegue-indique': [(85,813),(103,697),(134,600),(168,532),(191,488),(227,463),(271,438),(293,419),(304,375),(306,338),(330,309),(365,304),(404,312),(432,315),(461,344),(463,376),(447,418),(432,450),(421,476),(409,492),(417,533),(426,578),(408,640),(402,704),(412,742),(474,783),(512,812),(539,848),(573,901),(573,913),(559,906),(525,880),(507,899),(490,891),(474,874),(461,852),(410,826),(385,814),(398,839),(423,847),(444,858),(436,872),(409,872),(372,855),(339,838),(303,826),(262,819),(245,828),(86,817)],
    'collegue-fiche': [(1081,849),(1119,801),(1144,747),(1153,699),(1153,641),(1158,602),(1156,551),(1167,505),(1143,479),(1131,443),(1125,406),(1107,396),(1107,367),(1135,344),(1179,327),(1213,321),(1245,330),(1277,355),(1290,384),(1285,414),(1289,448),(1315,477),(1357,509),(1383,559),(1393,615),(1402,674),(1404,732),(1414,783),(1428,817),(1420,838),(1261,814),(1228,842),(1188,883),(1156,919),(1121,935),(1104,926),(1112,908),(1100,912),(1084,905),(1098,883),(1118,862),(1098,859),(1085,861)],
}
masks = {}
for name, points in CONTOURS.items():
    mask = Image.new('L', (w,h))
    ImageDraw.Draw(mask).polygon([(round(x*w/1568),round(y*h/1568)) for x,y in points],fill=255)
    masks[name] = np.array(mask)
# Ne pas emporter les pixels d'une silhouette de premier plan dans celle de
# derrière : la recomposition à l'arrêt reste fidèle même aux chevauchements.
items = list(masks)
for i, name in enumerate(items):
    mask = masks[name].copy()
    for front in items[i+1:]:
        mask = np.minimum(mask, 255 - masks[front])
    layer = source.convert('RGBA')
    layer.putalpha(Image.fromarray(mask).filter(ImageFilter.GaussianBlur(.35)))
    layer.save(DEST / f'feries-partage-{name}.webp',quality=93,method=6)
union = np.maximum.reduce(list(masks.values()))
rgb = np.array(source)
_, labels = cv2.distanceTransformWithLabels(union,cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)
background = rgb[union==0]
rgb[union>0] = background[labels[union>0]-1]
Image.fromarray(rgb).save(DEST / 'feries-partage-decor.webp',quality=93,method=6)
print(f'8 calques exportés : {w} × {h}')
