#!/usr/bin/env python3
"""Vela Mobile – zeichnet die App-Symbole und den Hintergrund.

Aufruf:  symbole.py thema ORDNER      Symbolthema „Vela-Mobil“ und Hintergründe für das System
         symbole.py vorschau ORDNER   symbole.js und die Hintergründe für die Vorschau im Browser

Alles ist selbst gezeichnet, keine fremden Logos. Erkennungsmerkmal ist die Grundform: ein weiches
Quadrat, dessen Ecke unten links spitzer zuläuft, wie die Ecke eines Segels.
"""
import json
import math
import os
import sys


def form(x=2, y=2, b=60, r=(23, 23, 23, 11), k=.36):
    """Grundform aller Symbole. r: Rundung oben links, oben rechts, unten rechts, unten links."""
    ol, o_r, ur, ul = r
    X, Y = x + b, y + b
    return (f'M{x + ol:g} {y:g}H{X - o_r:g}C{X - o_r * k:g} {y:g} {X:g} {y + o_r * k:g} {X:g} {y + o_r:g}'
            f'V{Y - ur:g}C{X:g} {Y - ur * k:g} {X - ur * k:g} {Y:g} {X - ur:g} {Y:g}'
            f'H{x + ul:g}C{x + ul * k:g} {Y:g} {x:g} {Y - ul * k:g} {x:g} {Y - ul:g}'
            f'V{y + ol:g}C{x:g} {y + ol * k:g} {x + ol * k:g} {y:g} {x + ol:g} {y:g}Z')


FORM = form()


def linie(d, farbe='#fff', breite=3.4, deckung=1):
    d_ = f' stroke-opacity="{deckung}"' if deckung != 1 else ''
    return (f'<path d="{d}" fill="none" stroke="{farbe}" stroke-width="{breite}"{d_} '
            'stroke-linecap="round" stroke-linejoin="round"/>')


def flaeche(d, farbe='#fff', deckung=1):
    d_ = f' fill-opacity="{deckung}"' if deckung != 1 else ''
    return f'<path d="{d}" fill="{farbe}"{d_}/>'


def kreis(x, y, r, farbe='#fff', deckung=1):
    d_ = f' fill-opacity="{deckung}"' if deckung != 1 else ''
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{farbe}"{d_}/>'


def ring(x, y, r, breite, farbe='#fff', deckung=1):
    d_ = f' stroke-opacity="{deckung}"' if deckung != 1 else ''
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="none" stroke="{farbe}" stroke-width="{breite}"{d_}/>'


def kasten(x, y, b, h, r, farbe='#fff', deckung=1):
    d_ = f' fill-opacity="{deckung}"' if deckung != 1 else ''
    return f'<rect x="{x}" y="{y}" width="{b}" height="{h}" rx="{r}" fill="{farbe}"{d_}/>'


def steuerrad():
    speichen = ''.join(
        f'M{32 + 5 * math.sin(w):.2f} {32 - 5 * math.cos(w):.2f}L{32 + 18.6 * math.sin(w):.2f} {32 - 18.6 * math.cos(w):.2f}'
        for w in (i * math.pi / 4 for i in range(8)))
    return linie(speichen, breite=3.3) + ring(32, 32, 11.4, 4.2) + kreis(32, 32, 4)


def segelfaecher():
    blatt = 'M32 34C25.8 27.4 25.4 18.8 30.4 11.6C38.6 14.8 42.4 24 38.8 32.4Z'
    return ''.join(f'<path d="{blatt}" fill="{f}" fill-opacity=".92" transform="rotate({w} 32 33)"/>'
                   for w, f in ((0, '#2FC1F5'), (120, '#F25FB0'), (240, '#7B61FF')))


def kalenderblatt():
    tage = ''.join(kasten(x, y, 6.4, 6.4, 2, *(('#F0487F',) if (x, y) == (28.8, 38.6) else ('#7E8AB4', .55)))
                   for y in (26.6, 38.6) for x in (15.2, 28.8, 42.4))
    return (f'<clipPath id="k-kalender"><path d="{FORM}"/></clipPath>'
            f'<rect x="2" y="2" width="60" height="16" fill="#F0487F" clip-path="url(#k-kalender)"/>' + tage)


def landkarte():
    return (f'<clipPath id="k-karten"><path d="{FORM}"/></clipPath><g clip-path="url(#k-karten)">'
            + flaeche('M2 41C13 34 22 45 34 39S52 29 62 34V62H2Z', '#4DB9F7')
            + linie('M12 52C20 50 21 43 29 42', breite=3.2) + '</g>'
            + flaeche('M39 13.5a10.5 10.5 0 0 1 10.5 10.5c0 7.4-10.5 17.5-10.5 17.5S28.5 31.4 28.5 24A10.5 10.5 0 0 1 39 13.5Z', '#E0418F')
            + kreis(39, 24, 4))


# Name: (Farbe oben, Farbe unten, Zeichnung)
SYMBOLE = {
    'telefon': ('#4FE6C3', '#0F9A94',
                '<path d="M21.5 17.5c-3.6 1-5.8 4-5.2 7.9 2 11.9 10.3 20.2 22.3 22.3 3.9.6 6.9-1.6 7.9-5.2l-7.8-5.3-4.3 3.4c-4.6-2.3'
                '-8.7-6.4-11-11l3.4-4.3z" fill="#fff" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>'
                + linie('M36 15.5A12.5 12.5 0 0 1 48.5 28M36 22.5A5.5 5.5 0 0 1 41.5 28', breite=3.6, deckung=.8)),
    'nachrichten': ('#9A86FF', '#5636E8',
                    flaeche('M32 15.5c10.8 0 19 6.9 19 15.6s-8.2 15.6-19 15.6c-2.3 0-4.5-.3-6.5-.9l-9.3 3.4 2.6-7.7C15 38.6 13 35 13 31.1c0-8.7 8.2-15.6 19-15.6z')
                    + linie('M21.5 31.6c3.5-4.8 7-4.8 10.5 0s7 4.8 10.5 0', '#5636E8', 3.6)),
    'kamera': ('#46517C', '#0C1126',
               flaeche('M25 18.5l2.2-2.6c.6-.7 1.4-1 2.3-1h5c.9 0 1.7.3 2.3 1l2.2 2.6h5.5a6 6 0 0 1 6 6V42a6 6 0 0 1-6 6h-25a6 6 0 0 1-6-6V24.5a6 6 0 0 1 6-6z')
               + kreis(32, 33, 10.4, '#131A35')
               + '<linearGradient id="g-linse" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#8FE9FF"/><stop offset="1" stop-color="#6A4DF5"/></linearGradient>'
               + kreis(32, 33, 6.8, 'url(#g-linse)') + kreis(29.7, 30.6, 1.9, '#fff', .9) + kreis(44.4, 24.8, 1.8, '#131A35')),
    'internet': ('#63D6FF', '#1C70EE',
                 ring(32, 32, 17, 3.4)
                 + '<ellipse cx="32" cy="32" rx="7.6" ry="17" fill="none" stroke="#fff" stroke-width="3" stroke-opacity=".82"/>'
                 + linie('M16 32H48', breite=3) + linie('M19.5 23H44.5M19.5 41H44.5', breite=2.8, deckung=.82)),
    'einstellungen': ('#9CA8CC', '#434E77', steuerrad()),
    'fotos': ('#FFFFFF', '#DAE3FB', segelfaecher()),
    'kalender': ('#FFFFFF', '#E3E9FA', kalenderblatt()),
    'uhr': ('#39426B', '#0A0E20',
            kreis(32, 32, 19.4, '#F3F6FF')
            + linie('M32 16.4V18.6M32 45.4V47.6M16.4 32H18.6M45.4 32H47.6', '#8D99C2', 2.4)
            + linie('M32 32L24.2 26.6', '#141A33', 4.2) + linie('M32 32L43.4 25.4', '#141A33', 3.4)
            + linie('M32 32L35.4 44.4', '#E0418F', 1.9) + kreis(32, 32, 2.6, '#E0418F')),
    'wetter': ('#69C9FF', '#2A62E8',
               kreis(23.5, 23.5, 8.8, '#FFD55E')
               + '<g fill="#fff"><circle cx="24" cy="38" r="8.5"/><circle cx="34" cy="32.5" r="11"/><circle cx="43.5" cy="38.5" r="8"/>'
               '<path d="M24 36h19.5v10.5H24z"/></g>'),
    'karten': ('#E3F7E4', '#93DDBB', landkarte()),
    'musik': ('#FF86BC', '#A144F2',
              flaeche('M26.4 20.6L46 16v6.8l-19.6 4.6z') + linie('M27.9 22V42M44.5 18V37.4', breite=3.2)
              + '<ellipse cx="23.9" cy="42.6" rx="5.7" ry="4.6" fill="#fff" transform="rotate(-16 23.9 42.6)"/>'
              '<ellipse cx="40.5" cy="38" rx="5.7" ry="4.6" fill="#fff" transform="rotate(-16 40.5 38)"/>'),
    'notizen': ('#FFE9A6', '#FFBA36',
                linie('M17.5 20.5H46.5M17.5 29.5H40M17.5 38.5H30', '#8A5200', 3.4, .6)
                + '<path d="M36.6 47.8l1.7-6.6L48.9 30.6a3.45 3.45 0 0 1 4.9 4.9L43.2 46.1z" fill="#fff" stroke="#A86400" stroke-width="1.8" stroke-linejoin="round"/>'),
    'rechner': ('#55608C', '#141931',
                kasten(14.5, 14, 35, 11.5, 4, '#C9F2FF')
                + ''.join(kreis(x, y, 3.9, *(('#78E0FF',) if x == 44.6 else ('#fff', .86))) for y in (34, 45) for x in (19.4, 32, 44.6))),
    'dateien': ('#8AE6FF', '#2A7DF1',
                flaeche('M14 20.5a4.5 4.5 0 0 1 4.5-4.5h8.2l4.6 5h14.2a4.5 4.5 0 0 1 4.5 4.5V40H14z', deckung=.72)
                + flaeche('M14 28.5h36v15a4.5 4.5 0 0 1-4.5 4.5h-27a4.5 4.5 0 0 1-4.5-4.5z')),
    'hafen': ('#4B86FF', '#132795',
              ring(32, 17.4, 4.2, 3.4) + linie('M32 21.8V48M24.4 27.6H39.6', breite=3.6)
              + linie('M16.6 35.4C17.8 43.4 23.9 48.3 32 48.3S46.2 43.4 47.4 35.4', breite=3.8)
              + linie('M13.4 40.2L16.6 34.8L22 38.2M50.6 40.2L47.4 34.8L42 38.2', breite=3.4)),
    'kontakte': ('#FFC9A3', '#EC6552',
                 kreis(32, 24.6, 8.2)
                 + flaeche('M16.4 47.2c0-8.2 6.6-12.8 15.6-12.8s15.6 4.6 15.6 12.8c0 1-.8 1.8-1.8 1.8H18.2c-1 0-1.8-.8-1.8-1.8z', deckung=.84)),
    'post': ('#7EE2FF', '#345BEF', kasten(13, 18.6, 38, 27.6, 5.4) + linie('M16.6 23.4L32 35L47.4 23.4', '#345BEF', 3.2)),
    'terminal': ('#38426B', '#05070F', linie('M18 22.6L27.4 32L18 41.4', '#78E0FF', 4.6) + linie('M32.4 42H46', breite=4.6)),
    'android': ('#C3F59B', '#259A66',
                kasten(20, 12.4, 24, 39.2, 5.6)
                + ''.join(kasten(x, y, 6.6, 6.6, 2, '#259A66', d) for x, y, d in
                          ((24.4, 19, 1), (33, 19, .6), (24.4, 27.6, .6), (33, 27.6, 1)))
                + linie('M28.6 45.6H35.4', '#259A66', 2.4)),
    'pc': ('#86ABFF', '#223BB4',
           kasten(12.6, 15.6, 38.8, 28.4, 4.8) + linie('M13.6 24H50.4', '#223BB4', 2.6)
           + ''.join(kreis(x, 19.9, 1.5, '#223BB4', .75) for x in (17.6, 22.2, 26.8)) + linie('M25.6 49.4H38.4', breite=3.4, deckung=.82)),
    'pin': ('#8CF0DC', '#1B8C96',
            linie('M23.4 30V24.2a8.6 8.6 0 0 1 17.2 0V30', breite=4.4) + kasten(16.4, 28.4, 31.2, 21.6, 6.2)
            + ''.join(kreis(x, 39.2, 2.5, '#1B8C96') for x in (24, 32, 40))),
    'feinschliff': ('#A9B6DA', '#55618E',
                    linie('M16 21.6H48M16 32H48M16 42.4H48', breite=3, deckung=.7)
                    + kreis(39, 21.6, 4.8) + kreis(24.6, 32, 4.8) + kreis(36, 42.4, 4.8)),
}

# Symbolname im System (Icon= in der .desktop-Datei) → Zeichnung. Firefox behält sein eigenes Logo.
SYSTEMNAMEN = {
    'org.gnome.Calls': 'telefon', 'sm.puri.Chatty': 'nachrichten', 'org.gnome.Snapshot': 'kamera',
    'org.gnome.Settings': 'einstellungen', 'mobi.phosh.MobileSettings': 'feinschliff',
    'vela-fotos': 'fotos', 'org.gnome.Loupe': 'fotos',
    'org.gnome.Calendar': 'kalender', 'org.gnome.clocks': 'uhr', 'org.gnome.Weather': 'wetter', 'org.gnome.Maps': 'karten',
    'io.bassi.Amberol': 'musik', 'org.gnome.TextEditor': 'notizen', 'org.gnome.Calculator': 'rechner',
    'org.gnome.Nautilus': 'dateien', 'org.gnome.Software': 'hafen', 'org.gnome.Contacts': 'kontakte',
    'org.gnome.Geary': 'post', 'org.gnome.Console': 'terminal', 'waydroid': 'android', 'vela-pc-apps': 'pc', 'vela-pin': 'pin',
}


def inhalt(name):
    """SVG-Inhalt eines Symbols im Raster 64 × 64."""
    oben, unten, zeichnung = SYMBOLE[name]
    return (f'<linearGradient id="g-{name}" x1=".15" y1="0" x2=".85" y2="1"><stop stop-color="{oben}"/>'
            f'<stop offset="1" stop-color="{unten}"/></linearGradient>'
            '<radialGradient id="g-licht" cx=".26" cy=".06" r=".8"><stop stop-color="#fff" stop-opacity=".32"/>'
            '<stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>'
            f'<path d="{FORM}" fill="url(#g-{name})"/><path d="{FORM}" fill="url(#g-licht)"/>{zeichnung}')


# Hintergründe im Hochformat: Polarlicht über dem Meer, ein Segler am Horizont – in drei Stimmungen.
# himmel, meer: (Stelle, Farbe) von oben nach unten; licht: (Farbe, Deckung) der beiden Polarlicht-Vorhänge
HINTERGRUENDE = {
    'nordwind': {
        'name': 'Nordwind', 'sterne': .85, 'segel': ('#FFFFFF', '#FFA6D9'), 'rumpf': '#0D1B4C', 'insel': '#174184',
        'himmel': ((0, '#050A24'), (.36, '#0E2166'), (.7, '#235AB0'), (.92, '#62B7E8'), (1, '#C9F3FF')),
        'licht': (('#A05CFF', .62), ('#4BF2C6', .72)),
        'meer': ((0, '#3E93D9'), (.3, '#17469A'), (1, '#050A22')), 'wellen': ('#123C8C', '#0B2767', '#061436'),
    },
    'morgen': {
        'name': 'Morgenröte', 'sterne': 0, 'segel': ('#FFFFFF', '#FFD9C2'), 'rumpf': '#5B2A5E', 'insel': '#B4688F',
        'himmel': ((0, '#5B7BE0'), (.34, '#A98BEA'), (.64, '#F49CC0'), (.88, '#FFC9A6'), (1, '#FFF1D2')),
        'licht': (('#FFFFFF', .2), ('#FFE3F0', .34)),
        'meer': ((0, '#FFC3A8'), (.28, '#C77BB4'), (1, '#4A3A93')), 'wellen': ('#A968B4', '#7A55AE', '#4C3C97'),
    },
    'mitternacht': {
        'name': 'Mitternacht', 'sterne': .95, 'segel': ('#C9D6FF', '#7F8FD0'), 'rumpf': '#02040C', 'insel': '#0A1230',
        'himmel': ((0, '#010208'), (.5, '#050A1E'), (.86, '#0D1A44'), (1, '#1C3576')),
        'licht': (('#3E4FD8', .34), ('#1FA7B8', .3)),
        'meer': ((0, '#14285E'), (.3, '#081230'), (1, '#010208')), 'wellen': ('#0A1638', '#060D24', '#030613'),
    },
}


def vorhang(nr, farbe, deckung, unten, hoehe, breite):
    """Ein Polarlicht-Vorhang: nach oben ausfransende Strahlen über einer hellen, geschwungenen Unterkante."""
    kante = [(x, unten(x)) for x in range(-40, 431, 10)]
    band = f'M-40 {kante[0][1] - hoehe:.0f}' + ''.join(f'L{x} {y - hoehe:.0f}' for x, y in kante[1:]) \
        + ''.join(f'L{x} {y:.0f}' for x, y in reversed(kante)) + 'Z'
    strahlen = ''
    for i in range(int(470 / breite)):
        x = -40 + i * breite
        zufall = .5 + .5 * math.sin(i * 12.9898 + nr * 78.233) * math.cos(i * 4.1414 + nr)
        h = hoehe * (.7 + 1.1 * zufall)
        strahlen += (f'<rect x="{x:.0f}" y="{unten(x) - h:.0f}" width="{breite * (.5 + zufall):.1f}" height="{h:.0f}" '
                     f'fill="url(#h-strahl{nr})" fill-opacity="{.25 + .6 * zufall:.2f}"/>')
    verlauf = (f'<linearGradient id="h-strahl{nr}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="{farbe}" stop-opacity="0"/>'
               f'<stop offset=".8" stop-color="{farbe}" stop-opacity="{deckung * .75:.2f}"/>'
               f'<stop offset="1" stop-color="{farbe}" stop-opacity="0"/></linearGradient>')
    return (verlauf + f'<g filter="url(#h-weich)"><path d="{band}" fill="url(#h-strahl{nr})" fill-opacity=".8"/></g>'
            f'<g filter="url(#h-strahlen)">{strahlen}</g>')


def hintergrund(art='nordwind'):
    h = HINTERGRUENDE[art]
    punkte = ((34, 88, 1), (78, 40, .8), (121, 118, 1.2), (168, 62, .8), (214, 30, 1), (262, 96, .9), (309, 52, 1.3), (352, 124, .9),
              (52, 176, .8), (146, 196, .7), (236, 164, 1), (331, 206, .8), (18, 262, .7), (369, 292, .9), (96, 300, .6), (288, 266, .7),
              (14, 24, .7), (103, 14, .9), (190, 128, .6), (282, 14, .8), (377, 26, 1), (62, 132, .6), (222, 232, .6), (344, 164, .6))
    sterne = ''.join(f'<circle cx="{x}" cy="{y}" r="{r}"/>' for x, y, r in punkte) if h['sterne'] else ''

    def verlauf(name, stufen):
        return (f'<linearGradient id="{name}" x1="0" y1="0" x2="0" y2="1">'
                + ''.join(f'<stop offset="{o}" stop-color="{f}"/>' for o, f in stufen) + '</linearGradient>')
    (f1, d1), (f2, d2) = h['licht']
    vorhaenge = (vorhang(1, f1, d1, lambda x: 330 + 34 * math.sin(x / 62) + 22 * math.sin(x / 27 + 1.3), 190, 9)
                 + vorhang(2, f2, d2, lambda x: 452 + 40 * math.sin(x / 78 + 2.2) + 18 * math.sin(x / 31), 210, 7))
    w1, w2, w3 = h['wellen']
    s1, s2 = h['segel']
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice"><defs>
{verlauf('h-himmel', h['himmel'])}{verlauf('h-meer', h['meer'])}
<linearGradient id="h-segel" x1="0" y1="0" x2="1" y2="1"><stop stop-color="{s1}"/><stop offset="1" stop-color="{s2}"/></linearGradient>
<filter id="h-weich" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="17"/></filter>
<filter id="h-strahlen" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4.5 13"/></filter>
<filter id="h-hauch" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="9"/></filter></defs>
<rect width="390" height="674" fill="url(#h-himmel)"/><g fill="#fff" fill-opacity="{h['sterne']}">{sterne}</g>
{vorhaenge}
<path d="M0 668C40 654 74 657 104 663S150 669 176 670V676H0Z" fill="{h['insel']}"/>
<rect y="670" width="390" height="174" fill="url(#h-meer)"/>
<ellipse cx="282" cy="676" rx="96" ry="7" fill="{s1}" fill-opacity=".34" filter="url(#h-hauch)"/>
<g transform="translate(248 606) scale(.98)"><path d="M32.5 4C45 13 55 31 57 54L32.5 54Z" fill="url(#h-segel)"/><path d="M29 11C23 25 15 40 7 54L29 54Z" fill="{s1}"/><path d="M5 57.5H60C57 63 53 66.5 47 66.5H17C11 66.5 7 63 5 57.5Z" fill="{h['rumpf']}"/></g>
<path d="M262 673L278 673L274 706C270 716 266 694 262 673Z" fill="{s1}" fill-opacity=".28"/><path d="M282 673H304C300 700 292 726 284 728Z" fill="{s2}" fill-opacity=".3"/>
<path d="M0 700C48 690 92 710 142 700S238 690 290 700S352 708 390 700V844H0Z" fill="{w1}" fill-opacity=".62"/>
<path d="M0 734C60 720 108 746 170 734S276 722 330 734S370 740 390 736V844H0Z" fill="{w2}" fill-opacity=".72"/>
<path d="M0 778C70 762 120 790 196 776S310 764 390 780V844H0Z" fill="{w3}" fill-opacity=".85"/></svg>
'''


def schreiben(pfad, text):
    os.makedirs(os.path.dirname(pfad), exist_ok=True)
    with open(pfad, 'w', encoding='utf-8') as f:
        f.write(text)


def thema(ziel):
    """Symbolthema nach ZIEL/usr/share/icons/Vela-Mobil und Hintergrund nach ZIEL/usr/share/backgrounds/vela."""
    basis = os.path.join(ziel, 'usr/share/icons/Vela-Mobil')
    schreiben(os.path.join(basis, 'index.theme'),
              '[Icon Theme]\nName=Vela Mobil\nComment=Symbole von Vela Mobile\nInherits=Adwaita,hicolor\n'
              'Directories=scalable/apps\n\n[scalable/apps]\nSize=64\nMinSize=16\nMaxSize=512\nContext=Applications\nType=Scalable\n')
    for system, name in SYSTEMNAMEN.items():
        schreiben(os.path.join(basis, 'scalable/apps', system + '.svg'),
                  f'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">{inhalt(name)}</svg>\n')
    for art in HINTERGRUENDE:
        schreiben(os.path.join(ziel, f'usr/share/backgrounds/vela/{art}-mobil.svg'), hintergrund(art))
    auswahl = ''.join(f'<wallpaper><name>{h["name"]}</name><filename>/usr/share/backgrounds/vela/{art}-mobil.png</filename>'
                      '<options>zoom</options></wallpaper>' for art, h in HINTERGRUENDE.items())
    schreiben(os.path.join(ziel, 'usr/share/gnome-background-properties/vela-mobil.xml'),
              f'<?xml version="1.0"?>\n<!DOCTYPE wallpapers SYSTEM "gnome-wp-list.dtd">\n<wallpapers>{auswahl}</wallpapers>\n')


def vorschau(ziel):
    daten = {n: inhalt(n) for n in SYMBOLE}
    schreiben(os.path.join(ziel, 'symbole.js'),
              '// Erzeugt von gestaltung/symbole.py – nicht von Hand ändern.\n'
              f'const FORM = {json.dumps(FORM)};\nconst SYMBOLE = {json.dumps(daten, indent=1)};\n')
    for art in HINTERGRUENDE:
        schreiben(os.path.join(ziel, f'{art}-mobil.svg'), hintergrund(art))


if __name__ == '__main__':
    if len(sys.argv) != 3 or sys.argv[1] not in ('thema', 'vorschau'):
        sys.exit(__doc__)
    {'thema': thema, 'vorschau': vorschau}[sys.argv[1]](sys.argv[2])
