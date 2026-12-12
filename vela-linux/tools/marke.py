#!/usr/bin/env python3
"""Vela „Nordwind“ – erzeugt alle Markengrafiken aus einer Quelle.

  python3 tools/marke.py                     alles neu erzeugen
  python3 tools/marke.py --ohne-hintergrund  die Hintergründe nicht neu rendern (schneller)

Schreibt Logo und App-Symbol, die Farbvarianten des Live-Hintergrunds samt Standbildern,
das Startbild (Plymouth), das Bootmenü-Thema (GRUB), die Bilder für den Installer (Calamares)
und die Logos für Anmeldebildschirm und Einstellungen → „Info“.

Braucht: rsvg-convert, Python mit fontTools, uharfbuzz, Pillow und numpy, die Schrift Inter
(fonts-inter) und für die Hintergründe Node.js mit Playwright (tools/hintergrund-standbild.js).
Die Schriften des Bootmenüs (*.pf2) entstehen erst beim Bauen (build.sh, grub-mkfont).
"""
import io
import math
import os
import re
import subprocess
import sys
import tempfile

import numpy as np
import uharfbuzz as hb
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw

HIER = os.path.dirname(os.path.abspath(__file__))
BASIS = os.path.dirname(HIER)
R = os.path.join(BASIS, 'rootfs')
ERW = os.path.join(R, 'usr/share/gnome-shell/extensions/vela-hintergrund@vela-linux')
HG = os.path.join(R, 'usr/share/backgrounds/vela')
PIX = os.path.join(R, 'usr/share/pixmaps')
ICONS = os.path.join(R, 'usr/share/icons/hicolor')
MARKE = os.path.join(R, 'usr/share/vela/branding')
VENDOR = os.path.join(BASIS, 'pakete/vela-desktop-base/usr/share/vela/vendor-logos')
PLY = os.path.join(R, 'usr/share/plymouth/themes/vela')
GRUB = os.path.join(R, 'usr/share/grub/themes/vela')
CALA = os.path.join(BASIS, 'config/calamares/branding/vela')

SCHRIFTEN = '/usr/share/fonts/opentype/inter'
DISPLAY_HALBFETT = os.path.join(SCHRIFTEN, 'InterDisplay-SemiBold.otf')
TEXT_MITTEL = os.path.join(SCHRIFTEN, 'Inter-Medium.otf')

# --- Palette „Nordwind“ ------------------------------------------------------------
TIEF, NACHT, FLAECHE = '#04060D', '#0B0F22', '#11172B'
EIS, IRIS, ORCHIDEE = '#78E0FF', '#7B61FF', '#C66BFF'
TEXT, GEDAEMPFT = '#E8ECF8', '#9AA3C0'

# Farbvarianten des Live-Hintergrunds: nordwind.glsl mit anderen Farbkonstanten
VARIANTEN = {
    'glut': ('Vela Glut', {
        'NW_TIEF': (0.031, 0.016, 0.035), 'NW_NACHT': (0.086, 0.035, 0.090),
        'NW_EIS': (1.00, 0.74, 0.42), 'NW_IRIS': (1.00, 0.36, 0.52), 'NW_ORCHID': (0.70, 0.30, 1.00)}),
    'polar': ('Vela Polar', {
        'NW_TIEF': (0.010, 0.028, 0.036), 'NW_NACHT': (0.024, 0.071, 0.090),
        'NW_EIS': (0.55, 1.00, 0.72), 'NW_IRIS': (0.20, 0.82, 0.86), 'NW_ORCHID': (0.38, 0.52, 1.00)}),
}
HINTERGRUENDE = [  # Datei (= Shader in der Erweiterung), Name in den Einstellungen, Grundfarben
    ('nordwind', 'Vela Nordwind', NACHT, TIEF),
    ('glut', 'Vela Glut', '#160917', '#08040B'),
    ('polar', 'Vela Polar', '#061217', '#020709'),
    ('neon-stadt', 'Vela Neon-Stadt', '#07061a', '#3a0d4a'),
]
STANDBILD_ZEIT = '12.3'          # wie STANDBILD_ZEIT in extension.js
STANDBILD_GROESSE = (2560, 1440)


def schreiben(pfad, daten):
    os.makedirs(os.path.dirname(pfad), exist_ok=True)
    with open(pfad, 'wb' if isinstance(daten, bytes) else 'w') as f:
        f.write(daten)
    print('  ' + os.path.relpath(pfad, BASIS))


def png_speichern(bild, pfad):
    puffer = io.BytesIO()
    bild.save(puffer, 'PNG', optimize=True)
    schreiben(pfad, puffer.getvalue())


def jpg_speichern(bild, pfad, qualitaet=90):
    puffer = io.BytesIO()
    bild.convert('RGB').save(puffer, 'JPEG', quality=qualitaet, optimize=True, progressive=False)
    schreiben(pfad, puffer.getvalue())


def raster(svg, breite=None, hoehe=None):
    """SVG → PIL-Bild (RGBA) mit rsvg-convert; nur eine Kante angeben hält das Seitenverhältnis."""
    befehl = ['rsvg-convert', '-f', 'png']
    if breite:
        befehl += ['-w', str(breite)]
    if hoehe:
        befehl += ['-h', str(hoehe)]
    png = subprocess.run(befehl, input=svg.encode(), check=True, capture_output=True).stdout
    bild = Image.open(io.BytesIO(png))
    bild.load()
    return bild.convert('RGBA')


# --- Schriftzug als Pfad (HarfBuzz für Unterschneidung, fontTools für die Umrisse) -----

def schriftzug(text, datei, sperrung=0.0):
    """→ (SVG-Pfad in Schrifteinheiten, Grundlinie bei y=0, Breite, Versalhöhe)."""
    gesicht = hb.Face(hb.Blob.from_file_path(datei))
    schrift = hb.Font(gesicht)
    puffer = hb.Buffer()
    puffer.add_str(text)
    puffer.guess_segment_properties()
    hb.shape(schrift, puffer, {'kern': True, 'liga': True})
    tt = TTFont(datei)
    glyphen, namen = tt.getGlyphSet(), tt.getGlyphOrder()
    stift = SVGPathPen(glyphen)
    x, extra = 0, sperrung * tt['head'].unitsPerEm
    for info, pos in zip(puffer.glyph_infos, puffer.glyph_positions):
        glyphen[namen[info.codepoint]].draw(TransformPen(stift, (1, 0, 0, -1, x + pos.x_offset, -pos.y_offset)))
        x += pos.x_advance + extra
    return stift.getCommands(), x - extra, tt['OS/2'].sCapHeight


# --- Zeichen: zwei Segel (64er-Raster, Segelunterkante y=54) -----------------------

HAUPTSEGEL = 'M32.5 4C45 13 55 31 57 54L32.5 54Z'
FOCK = 'M29 11C23 25 15 40 7 54L29 54Z'
SEGEL_ART = {   # Hauptsegel-Verlauf, Fock-Verlauf
    'dunkel': ([('0', '#8FE9FF'), ('.55', IRIS), ('1', ORCHIDEE)], [('0', '#E9EEFF'), ('1', '#AFC3FF')]),
    'hell': ([('0', '#2FB5E6'), ('.55', '#6A4DF5'), ('1', '#AC4CF0')], [('0', '#4C5BA8'), ('1', '#262F69')]),
    # für Flächen, die hell oder dunkel sein können (ein Bild für beide, z. B. Einstellungen → Info)
    'neutral': ([('0', '#2FB5E6'), ('.55', '#6A4DF5'), ('1', '#AC4CF0')], [('0', '#7F8FE6'), ('1', '#5160C0')]),
}


def verlauf(id_, stopps, x2=1, y2=1):
    s = ''.join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in stopps)
    return f'<linearGradient id="{id_}" x1="0" y1="0" x2="{x2}" y2="{y2}">{s}</linearGradient>'


def segel(art='dunkel', p='s'):
    haupt, fock = SEGEL_ART[art]
    defs = verlauf(f'{p}h', haupt) + verlauf(f'{p}f', fock, 0, 1)
    return defs, f'<path d="{HAUPTSEGEL}" fill="url(#{p}h)"/><path d="{FOCK}" fill="url(#{p}f)"/>'


def svg(vb, inhalt, defs='', breite=None, hoehe=None):
    x, y, w, h = vb
    groesse = f' width="{breite or w:g}" height="{hoehe or h:g}"'
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x:g} {y:g} {w:g} {h:g}"{groesse}>'
            f'<defs>{defs}</defs>{inhalt}</svg>')


def zeichen_svg(art='dunkel', rand=4):
    defs, inhalt = segel(art)
    return svg((7 - rand, 4 - rand, 50 + 2 * rand, 50 + 2 * rand), inhalt, defs)


def app_symbol_svg():
    defs = (verlauf('ag', [('0', '#66D9FF'), ('.5', IRIS), ('1', '#B85CFF')]) +
            '<radialGradient id="al" cx=".3" cy=".2" r=".9"><stop offset="0" stop-color="#fff" stop-opacity=".35"/>'
            '<stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>')
    inhalt = ('<rect x="2" y="2" width="60" height="60" rx="17" fill="url(#ag)"/>'
              '<rect x="2" y="2" width="60" height="60" rx="17" fill="url(#al)"/>'
              '<path d="M33 12C42 18.5 48.5 30 50 45L33 45Z" fill="#fff"/>'
              '<path d="M30 17C26 26.5 20.5 36 15 45L30 45Z" fill="#fff" fill-opacity=".78"/>'
              '<path d="M14 50.5C23 47.5 29 53.5 37.5 50.8C42 49.4 46 49 50 50.2" fill="none" stroke="#fff" '
              'stroke-width="2.6" stroke-linecap="round" stroke-opacity=".9"/>')
    return svg((0, 0, 64, 64), inhalt, defs, 256, 256)


def wortmarke_svg(art, textfarbe, text='Vela'):
    """Zeichen links, Schriftzug rechts auf gemeinsamer Grundlinie (Segelunterkante)."""
    pfad, breite, versal = schriftzug(text, DISPLAY_HALBFETT, -0.01)
    s = 29.0 / versal                  # Versalhöhe = 58 % der Segelhöhe
    x0 = 57 + 14                       # Abstand Zeichen–Schrift
    defs, inhalt = segel(art)
    inhalt += f'<path transform="translate({x0} 54) scale({s:.6f})" d="{pfad}" fill="{textfarbe}"/>'
    rechts = x0 + breite * s
    return svg((6, 3, round(rechts - 6 + 1, 2), 52), inhalt, defs)


# --- Live-Hintergrund: Shader-Varianten und Standbilder -----------------------------

def shader_varianten():
    quelle = open(os.path.join(ERW, 'nordwind.glsl'), encoding='utf-8').read()
    for name, (titel, farben) in VARIANTEN.items():
        text = quelle.replace(
            '// Vela Nordwind – fließende Lichtbänder über der Polarnacht (Standard-Hintergrund).',
            f'// {titel} – Farbvariante von nordwind.glsl. Erzeugt von tools/marke.py, bitte dort ändern.', 1)
        for konst, (r, g, b) in farben.items():
            text, n = re.subn(rf'(const vec3 {konst}\s*=\s*)vec3\([^)]*\);[^\n]*',
                              rf'\g<1>vec3({r:.3f}, {g:.3f}, {b:.3f});', text)
            assert n == 1, f'{konst} nicht in nordwind.glsl gefunden'
        schreiben(os.path.join(ERW, f'{name}.glsl'), text)


def standbild(name, breite, hoehe, zeit=STANDBILD_ZEIT):
    with tempfile.TemporaryDirectory() as tmp:
        ziel = os.path.join(tmp, 'bild.png')
        subprocess.run(['node', os.path.join(HIER, 'hintergrund-standbild.js'),
                        os.path.join(ERW, f'{name}.glsl'), ziel, str(breite), str(hoehe), zeit],
                       check=True, stdout=subprocess.DEVNULL)
        bild = Image.open(ziel)
        bild.load()
    return bild.convert('RGB')


def abdunkeln(bild, helligkeit=0.7, mitte=0.6):
    """Wie der Sperrbildschirm in extension.js: insgesamt dunkler, die Bildmitte noch etwas mehr."""
    a = np.asarray(bild, dtype=np.float32)
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    mx, my = (x / w - 0.5) * 2.4, (y / h - 0.47) * 3.4
    faktor = helligkeit * (1 - mitte * np.exp(-(mx * mx + my * my)))
    return Image.fromarray(np.clip(a * faktor[..., None], 0, 255).astype(np.uint8))


def hintergruende(neu_rendern):
    shader_varianten()
    if not neu_rendern:
        return Image.open(os.path.join(HG, 'nordwind.jpg')).convert('RGB')
    w, h = STANDBILD_GROESSE
    bilder = {}
    for name, *_ in HINTERGRUENDE:
        bilder[name] = standbild(name, w, h)
        jpg_speichern(bilder[name], os.path.join(HG, f'{name}.jpg'))
    # Anmeldung (GDM, Vela-Anmeldung) und Bootmenü: wie der Sperrbildschirm abgedunkelt
    dunkel = abdunkeln(bilder['nordwind'])
    jpg_speichern(dunkel, os.path.join(HG, 'nordwind-dunkel.jpg'))
    jpg_speichern(abdunkeln(bilder['nordwind'], 0.62, 0.7).resize((1920, 1080), Image.LANCZOS),
                  os.path.join(GRUB, 'hintergrund.jpg'), 88)
    eintraege = ''.join(
        f'  <wallpaper deleted="false">\n    <name>{titel} (animiert)</name>\n'
        f'    <filename>/usr/share/backgrounds/vela/{name}.jpg</filename>\n'
        f'    <filename-dark>/usr/share/backgrounds/vela/{name}.jpg</filename-dark>\n'
        f'    <options>zoom</options>\n    <shade_type>solid</shade_type>\n'
        f'    <pcolor>{p}</pcolor>\n    <scolor>{s}</scolor>\n  </wallpaper>\n'
        for name, titel, p, s in HINTERGRUENDE)
    schreiben(os.path.join(R, 'usr/share/gnome-background-properties/vela.xml'),
              '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE wallpapers SYSTEM "gnome-wp-list.dtd">\n'
              f'<wallpapers>\n{eintraege}</wallpapers>\n')
    return bilder['nordwind']


# --- Logo, Symbole, Anmeldung, „Info“ ---------------------------------------------

def logos():
    app = app_symbol_svg()
    schreiben(os.path.join(ICONS, 'scalable/apps/vela-logo.svg'), app)
    schreiben(os.path.join(PIX, 'vela-logo.svg'), app)
    for groesse in (16, 22, 24, 32, 48, 64, 128, 256, 512):
        png_speichern(raster(app, groesse, groesse), os.path.join(ICONS, f'{groesse}x{groesse}/apps/vela-logo.png'))
    png_speichern(raster(app, 256, 256), os.path.join(PIX, 'vela-logo.png'))
    schreiben(os.path.join(PIX, 'vela-segel.svg'), zeichen_svg('dunkel', 0))
    png_speichern(raster(zeichen_svg('dunkel', 0), hoehe=64), os.path.join(PIX, 'vela-segel.png'))   # Vela Desktop: Leiste
    # Anmeldebildschirm (GNOME zeigt das Logo 48 px hoch, doppelt für HiDPI)
    png_speichern(raster(wortmarke_svg('dunkel', '#F2F4FF'), hoehe=96), os.path.join(PIX, 'vela-gdm-logo.png'))
    # Einstellungen → System → Info: Debians GNOME zeigt fest /usr/share/icons/vendor/…/emblem-vendor.svg
    # (Alternative »vendor-logos«, gesetzt vom Paket vela-desktop-base); ein Bild für hell und dunkel
    schreiben(os.path.join(VENDOR, 'scalable/emblems/emblem-vendor.svg'), zeichen_svg('neutral', 3).replace(
        'width="56" height="56"', 'width="128" height="128"'))


# --- Startbild (Plymouth) ---------------------------------------------------------

def mischen(a, b, t):
    pa = [int(a[i:i + 2], 16) for i in (1, 3, 5)]
    pb = [int(b[i:i + 2], 16) for i in (1, 3, 5)]
    return '#' + ''.join(f'{round(x + (y - x) * t):02X}' for x, y in zip(pa, pb))


def kometenring(winkel, groesse=48, radius=17, strich=4.0, teile=64, schweif=290):
    """Ein Bild des Ladekreises: Komet mit Schweif von Orchidee über Iris zu Eis."""
    m = groesse / 2

    def punkt(a):
        r = math.radians(a)
        return m + radius * math.sin(r), m - radius * math.cos(r)

    stuecke = []
    for i in range(teile):
        t = (i + 1) / teile
        a0 = winkel - schweif + schweif * i / teile
        a1 = winkel - schweif + schweif * (i + 1) / teile + 0.8
        farbe = mischen(ORCHIDEE, IRIS, t * 2) if t < 0.5 else mischen(IRIS, EIS, t * 2 - 1)
        (x0, y0), (x1, y1) = punkt(a0), punkt(a1)
        stuecke.append(f'<path d="M{x0:.3f} {y0:.3f}A{radius} {radius} 0 0 1 {x1:.3f} {y1:.3f}" stroke="{farbe}" '
                       f'stroke-opacity="{0.08 + 0.92 * t ** 1.3:.3f}" stroke-width="{strich}" fill="none"/>')
    kx, ky = punkt(winkel)
    stuecke.append(f'<circle cx="{kx:.3f}" cy="{ky:.3f}" r="{strich * 0.62:.2f}" fill="#E9FBFF"/>')
    return svg((0, 0, groesse, groesse), ''.join(stuecke))


def startbild():
    png_speichern(raster(zeichen_svg('dunkel', 6), hoehe=124), os.path.join(PLY, 'watermark.png'))
    for praefix, bilder in (('throbber', 30), ('animation', 36)):
        for i in range(bilder):
            png_speichern(raster(kometenring(360 * i / bilder), 48, 48),
                          os.path.join(PLY, f'{praefix}-{i + 1:04d}.png'))


# --- Bootmenü (GRUB) --------------------------------------------------------------

def neunteilig(name, radius, fuellung, rand, randbreite=1.0, faktor=4):
    """Abgerundetes Rechteck als neun Teile (*_nw.png … *_se.png) für GRUB."""
    r, k = radius, 2
    seite = 2 * r + k
    gross = Image.new('RGBA', (seite * faktor, seite * faktor), (0, 0, 0, 0))
    ImageDraw.Draw(gross).rounded_rectangle(
        (0, 0, seite * faktor - 1, seite * faktor - 1), radius=r * faktor, fill=fuellung,
        outline=rand if randbreite else None, width=round(randbreite * faktor))
    bild = gross.resize((seite, seite), Image.LANCZOS)
    teile = {'nw': (0, 0, r, r), 'n': (r, 0, r + k, r), 'ne': (r + k, 0, seite, r),
             'w': (0, r, r, r + k), 'c': (r, r, r + k, r + k), 'e': (r + k, r, seite, r + k),
             'sw': (0, r + k, r, seite), 's': (r, r + k, r + k, seite), 'se': (r + k, r + k, seite, seite)}
    for teil, kasten in teile.items():
        png_speichern(bild.crop(kasten), os.path.join(GRUB, f'{name}_{teil}.png'))


GRUB_SCHRIFTEN = [  # Datei, Familie, Quelle, Größe – build.sh erzeugt sie mit grub-mkfont
    ('inter-14.pf2', 'Inter', '/usr/share/fonts/opentype/inter/Inter-Regular.otf', 14),
    ('inter-16.pf2', 'Inter', '/usr/share/fonts/opentype/inter/Inter-Regular.otf', 16),
    ('inter-medium-20.pf2', 'Inter Medium', '/usr/share/fonts/opentype/inter/Inter-Medium.otf', 20),
    ('inter-semibold-20.pf2', 'Inter SemiBold', '/usr/share/fonts/opentype/inter/Inter-SemiBold.otf', 20),
    ('mono-16.pf2', 'JetBrains Mono', '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Regular.ttf', 16),
]


def bootmenue():
    logo = raster(wortmarke_svg('dunkel', '#F2F4FF'), hoehe=58)
    png_speichern(logo, os.path.join(GRUB, 'logo.png'))
    # GRUB zeichnet den Rand der Auswahl außerhalb der Zeile: Rand (9) + Zeile (30) + Rand (9) = Zeilenabstand (48)
    neunteilig('auswahl', 9, (123, 97, 255, 74), (168, 150, 255, 200), 1.5)
    neunteilig('konsole', 14, (6, 8, 18, 236), (160, 172, 255, 48))
    neunteilig('balken', 3, (168, 150, 255, 150), (168, 150, 255, 150), 0)
    schriften = '\n'.join(f'#   {d:22} {f} Regular {g}' for d, f, _, g in GRUB_SCHRIFTEN)
    schreiben(os.path.join(GRUB, 'schriften.txt'),   # für build.sh: Datei Familie(_ statt Leerzeichen) Quelle Größe
              ''.join(f'{d} {f.replace(" ", "_")} {q} {g}\n' for d, f, q, g in GRUB_SCHRIFTEN))
    schreiben(os.path.join(GRUB, 'theme.txt'), f'''# Vela Linux – Bootmenü „Nordwind“ (erzeugt von tools/marke.py, bitte dort ändern)
# Schriften (build.sh erzeugt sie mit grub-mkfont aus Inter und JetBrains Mono):
{schriften}
title-text: ""
desktop-image: "hintergrund.jpg"
desktop-image-scale-method: "crop"
desktop-color: "{TIEF}"
terminal-font: "JetBrains Mono Regular 16"
terminal-box: "konsole_*.png"
terminal-left: "10%"
terminal-top: "12%"
terminal-width: "80%"
terminal-height: "76%"
terminal-border: "18"

+ image {{
    left = 50%-{logo.width // 2}
    top = 12%
    file = "logo.png"
}}

+ boot_menu {{
    left = 50%-310
    top = 30%
    width = 620
    height = 50%
    item_font = "Inter Medium Regular 20"
    item_color = "#AEB6D3"
    selected_item_font = "Inter SemiBold Regular 20"
    selected_item_color = "#FFFFFF"
    selected_item_pixmap_style = "auswahl_*.png"
    item_height = 30
    item_padding = 14
    item_spacing = 18
    icon_width = 0
    icon_height = 0
    item_icon_space = 0
    scrollbar = true
    scrollbar_width = 6
    scrollbar_thumb = "balken_*.png"
}}

+ label {{
    id = "__timeout__"
    left = 0
    top = 84%
    width = 100%
    height = 24
    align = "center"
    font = "Inter Regular 16"
    color = "{GEDAEMPFT}"
    text = "Automatischer Start in %d s"
}}

+ label {{
    left = 0
    top = 100%-44
    width = 100%
    height = 20
    align = "center"
    font = "Inter Regular 14"
    color = "#6F7898"
    text = "↑ ↓  auswählen      Enter  starten      E  bearbeiten      C  Befehlszeile"
}}
''')


# --- Installer (Calamares) --------------------------------------------------------

def installer(nordwind):
    png_speichern(raster(zeichen_svg('dunkel', 5), 256, 256), os.path.join(CALA, 'logo.png'))
    png_speichern(raster(app_symbol_svg(), 256, 256), os.path.join(CALA, 'icon.png'))
    # Willkommensbild: Karte mit Hintergrund-Ausschnitt, Zeichen und Schriftzug
    w, h, eck = 960, 400, 28
    bild = nordwind.resize((w, round(w * nordwind.height / nordwind.width)), Image.LANCZOS)
    oben = (bild.height - h) // 2
    karte = bild.crop((0, oben, w, oben + h)).convert('RGBA')
    pfad, breite, versal = schriftzug('Vela Linux', DISPLAY_HALBFETT, -0.01)
    pfad2, breite2, versal2 = schriftzug('27.04 LTS  ·  Nordwind', TEXT_MITTEL)
    s, s2 = 58.0 / versal, 19.0 / versal2
    defs, segel_inhalt = segel('dunkel')
    ueber = svg((0, 0, w, h),
                '<rect width="100%" height="100%" fill="url(#schatten)"/>'
                f'<g transform="translate(64 72) scale(2.7) translate(-7 -4)">{segel_inhalt}</g>'
                f'<path transform="translate(64 286) scale({s:.6f})" d="{pfad}" fill="#F4F6FF"/>'
                f'<path transform="translate(66 330) scale({s2:.6f})" d="{pfad2}" fill="#C9D0EA"/>',
                defs + '<linearGradient id="schatten" x1="0" y1="0" x2="1" y2="0">'
                       '<stop offset="0" stop-color="#04060D" stop-opacity=".72"/>'
                       '<stop offset=".7" stop-color="#04060D" stop-opacity="0"/></linearGradient>')
    karte = Image.alpha_composite(karte, raster(ueber, w, h))
    maske = Image.new('L', (w * 4, h * 4), 0)
    ImageDraw.Draw(maske).rounded_rectangle((0, 0, w * 4 - 1, h * 4 - 1), radius=eck * 4, fill=255)
    karte.putalpha(maske.resize((w, h), Image.LANCZOS))
    png_speichern(karte, os.path.join(CALA, 'welcome.png'))
    assert breite and breite2   # Schriftzüge nicht leer


def main():
    neu = '--ohne-hintergrund' not in sys.argv
    print('Hintergründe' + ('' if neu else ' (nur Shader-Varianten)'))
    nordwind = hintergruende(neu)
    print('Logo und Symbole')
    logos()
    print('Startbild')
    startbild()
    print('Bootmenü')
    bootmenue()
    print('Installer')
    installer(nordwind)


if __name__ == '__main__':
    main()
