"""Découpe l'illustration validée, sans génération ni redessin des personnages.

Outil de fabrication uniquement (Pillow, numpy, opencv-python-headless).
Depuis la racine : python3 scripts/generer-calques-absences.py
Les contours sont relevés sur une vue 1568 × 882 ; export au format source.
Le décor étire les pixels voisins sous les silhouettes : seules quelques
unités de pixels à leurs bords sont révélées par le balancement CSS.
"""
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
DEST = ROOT / 'public/images'
source = Image.open(DEST / 'absences-loading-relais.webp').convert('RGB')
w, h = source.size

# Ordre de profondeur : collaborateur au calendrier, collègue, responsable.
CONTOURS = {
    'collaborateur': [
        (388, 307), (406, 288), (426, 277), (433, 253), (456, 254),
        (453, 230), (433, 208), (426, 177), (421, 148), (428, 117),
        (446, 91), (473, 76), (508, 70), (543, 72), (568, 77),
        (587, 91), (592, 109), (587, 119), (602, 145), (608, 166),
        (606, 181), (624, 199), (625, 207), (614, 214), (615, 226),
        (619, 234), (614, 241), (613, 258), (602, 275), (578, 282),
        (564, 277), (563, 296), (600, 309), (640, 333), (675, 358),
        (714, 376), (754, 377), (793, 366), (818, 351), (842, 331),
        (859, 313), (869, 289), (884, 269), (908, 252), (925, 247),
        (942, 245), (940, 213), (1062, 212), (1064, 303), (947, 302),
        (947, 310), (938, 324),
        (922, 339), (900, 349), (879, 379), (853, 407), (820, 434),
        (816, 459), (802, 477), (779, 488), (744, 492), (700, 489),
        (644, 479), (641, 577), (636, 644), (626, 660), (624, 691),
        (637, 763), (632, 882), (404, 882), (407, 698), (402, 577),
    ],
    'collegue': [
        (135, 882), (139, 813), (152, 776), (170, 744), (174, 715),
        (159, 695), (150, 658), (140, 619), (132, 574), (127, 526),
        (132, 481), (149, 443), (173, 412), (195, 387), (210, 367),
        (214, 350), (198, 357), (175, 354), (151, 341), (130, 327),
        (113, 308), (102, 282), (96, 259), (98, 235), (111, 209),
        (133, 193), (155, 186), (168, 171), (191, 158), (222, 153),
        (258, 153), (296, 161), (325, 173), (348, 190), (364, 211),
        (372, 234), (375, 253), (373, 263), (385, 278), (395, 285),
        (398, 294), (390, 299), (389, 310), (398, 317), (394, 323),
        (390, 337), (385, 351), (380, 363), (398, 363), (409, 376),
        (416, 394), (422, 417), (428, 437), (440, 453), (444, 473),
        (458, 499), (470, 528), (482, 548), (491, 552), (498, 571),
        (504, 579), (502, 608), (493, 636), (480, 651), (460, 659),
        (443, 659), (430, 681), (416, 705), (421, 741), (431, 790),
        (438, 835), (441, 882),
    ],
    'responsable': [
        (1192, 882), (1205, 831), (1214, 781), (1219, 750),
        (1155, 735), (1103, 724), (1084, 711), (1060, 669),
        (1028, 630), (997, 608), (984, 593), (1027, 593),
        (1121, 605), (1164, 613), (1180, 608), (1174, 592),
        (1160, 574), (1152, 554), (1144, 535), (1135, 531),
        (1117, 539), (1091, 552), (1056, 560), (1034, 474),
        (1084, 464), (1082, 455), (1067, 445), (1059, 433),
        (1058, 423), (1063, 419), (1076, 424), (1105, 438),
        (1129, 452), (1145, 468), (1157, 487), (1169, 507),
        (1183, 527), (1198, 539), (1213, 499), (1232, 444),
        (1249, 406), (1267, 389), (1307, 376), (1333, 367),
        (1320, 352), (1312, 336), (1305, 319), (1294, 313),
        (1290, 304), (1297, 298), (1302, 292), (1290, 286),
        (1286, 279), (1290, 271), (1306, 257), (1307, 238),
        (1315, 211), (1332, 186), (1361, 166), (1393, 154),
        (1426, 149), (1459, 153), (1485, 165), (1505, 184),
        (1519, 212), (1526, 245), (1522, 270), (1526, 302),
        (1525, 326), (1535, 355), (1540, 385), (1544, 414),
        (1544, 432), (1552, 449), (1556, 481), (1553, 522),
        (1551, 562), (1546, 605), (1542, 650), (1538, 696),
        (1530, 728), (1517, 751), (1505, 770), (1508, 811),
        (1523, 855), (1526, 882),
    ],
}

masks = {}
for name, points in CONTOURS.items():
    mask = Image.new('L', (w, h))
    ImageDraw.Draw(mask).polygon([(round(x*w/1568), round(y*h/882)) for x, y in points], fill=255)
    masks[name] = mask

# Masquer la collègue devant le collaborateur évite de copier son visage dans
# son calque. Le chevauchement occulté reste sous son bord, comme dans la source.
# Les silhouettes sont des copies exactes, aux dimensions complètes de la scène.
for name, mask in masks.items():
    if name == 'collaborateur':
        mask = Image.fromarray(np.minimum(np.array(mask), 255 - np.array(masks['collegue'])))
    layer = source.convert('RGBA')
    layer.putalpha(mask.filter(ImageFilter.GaussianBlur(0.45)))
    layer.save(DEST / f'absences-relais-{name}.webp', quality=92, method=6)

# Reconstruction locale des liserés seulement ; le reste du décor est inchangé.
union = np.maximum.reduce([np.array(m) for m in masks.values()])
# Le coeur de chaque silhouette reste caché. On remplit tout le masque pour ne
# jamais laisser réapparaître un double contour à sa position de départ.
rgb = np.array(source)
_, labels = cv2.distanceTransformWithLabels(union, cv2.DIST_L2, 5,
                                            labelType=cv2.DIST_LABEL_PIXEL)
background_pixels = rgb[union == 0]
decor = rgb.copy()
decor[union > 0] = background_pixels[labels[union > 0] - 1]
Image.fromarray(decor).save(DEST / 'absences-relais-decor.webp', quality=90, method=6)
print(f'Calques exportés : {w} × {h}')
