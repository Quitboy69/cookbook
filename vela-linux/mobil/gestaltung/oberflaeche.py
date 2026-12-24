#!/usr/bin/env python3
"""vela-mobil-oberflaeche – gibt der Handy-Oberfläche das Aussehen von Vela Mobile.

Phosh bringt seine Bildschirm-Layouts und sein CSS als eingebaute Ressourcen mit. Dieses Skript liest sie aus dem
installierten Phosh, baut sie um und legt sie in /usr/share/vela-mobil/phosh ab; Phosh lädt sie von dort
(G_RESOURCE_OVERLAYS in mobi.phosh.Shell.service.d/vela.conf). Außerdem bekommen die mitgelieferten Apps kurze Namen.

Es läuft beim Bau und nach jedem Phosh-Update (apt.conf.d/90vela-mobil). Passt ein Umbau nicht mehr zu einer neuen
Phosh-Version, werden alle Umbauten entfernt: Phosh startet dann in seinem normalen Aussehen, das Handy bleibt benutzbar.
"""
import os
import subprocess
import sys
import xml.etree.ElementTree as ET

PHOSH = '/usr/libexec/phosh'
PRAEFIX = '/mobi/phosh/'
CSS = '/usr/share/vela-mobil/vela.css'
ZIEL = '/usr/share/vela-mobil/phosh'
APPS = '/usr/share/applications'
EIGENE_APPS = '/usr/local/share/applications'

# Kurze Namen für den Startbildschirm: Datei → (deutsch, sonst)
NAMEN = {
    'org.gnome.Calls': ('Telefon', 'Phone'),
    'sm.puri.Chatty': ('Nachrichten', 'Messages'),
    'org.gnome.clocks': ('Uhr', 'Clock'),
    'org.gnome.Calculator': ('Rechner', 'Calculator'),
    'org.gnome.TextEditor': ('Notizen', 'Notes'),
    'io.bassi.Amberol': ('Musik', 'Music'),
    'org.gnome.Geary': ('Mail', 'Mail'),
    'org.gnome.Software': ('Hafen', 'Harbour'),
    'org.gnome.Console': ('Terminal', 'Terminal'),
    'mobi.phosh.MobileSettings': ('Feinschliff', 'Tweaks'),
}

# Ohne eigenes Symbol auf dem Startbildschirm: Der Bildbetrachter öffnet sich über »Fotos« (vela-fotos.desktop),
# Waydroid über »Android« (vela-android.desktop)
VERSTECKT = ('org.gnome.Loupe', 'Waydroid')


class PasstNicht(Exception):
    """Das Layout dieser Phosh-Version sieht anders aus als erwartet."""


def ressource(name):
    return subprocess.run(['gresource', 'extract', PHOSH, PRAEFIX + name], check=True, capture_output=True).stdout


class Layout:
    """Eine .ui-Datei zum Umbauen."""

    def __init__(self, name):
        self.name = name
        self.wurzel = ET.fromstring(ressource(name))
        self.eltern = {kind: e for e in self.wurzel.iter() for kind in e}

    def objekt(self, id_):
        e = self.wurzel.find(f".//object[@id='{id_}']")
        if e is None:
            raise PasstNicht(f'{self.name}: »{id_}« fehlt')
        return e

    def huelle(self, id_):
        """Das <child>-Element, in dem ein Objekt steckt."""
        h = self.eltern[self.objekt(id_)]
        if h.tag != 'child':
            raise PasstNicht(f'{self.name}: »{id_}« steckt nicht in <child>')
        return h

    @staticmethod
    def setze(objekt, **werte):
        for schluessel, wert in werte.items():
            name = schluessel.replace('_', '-')
            for p in objekt.findall('property'):
                if p.get('name') == name:
                    p.text = str(wert)
                    break
            else:
                neu = ET.Element('property', name=name)
                neu.text = str(wert)
                objekt.insert(0, neu)

    @staticmethod
    def stil(objekt, klasse):
        s = objekt.find('style')
        if s is None:
            s = ET.SubElement(objekt, 'style')
        ET.SubElement(s, 'class', name=klasse)

    def text(self):
        return '<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(self.wurzel, encoding='unicode') + '\n'


def startbildschirm():
    """Favoriten wandern als Dock an den unteren Rand und bleiben beim Blättern stehen."""
    l = Layout('ui/app-grid.ui')
    dock = l.huelle('favs_revealer')
    kasten = l.eltern[l.huelle('favs')]
    seite = l.eltern[l.huelle('scrolled_window')]

    # Vier Symbole zu 84 px müssen auf 360 px Breite nebeneinander passen: im Dock kein Spaltenabstand.
    l.setze(l.objekt('favs'), margin_start=0, margin_end=0, margin_top=7, margin_bottom=7, column_spacing=0, row_spacing=6)
    l.setze(l.objekt('apps'), margin_top=14, margin_bottom=20, row_spacing=18)

    for kind in list(kasten.findall('child')):
        if kind.find("object[@class='GtkSeparator']") is not None:
            kasten.remove(kind)
    l.stil(kasten, 'vela-dock')

    l.eltern[dock].remove(dock)
    platz = dock.find('packing')
    if platz is not None:
        dock.remove(platz)
    seite.append(dock)
    return l


def symbolknopf():
    l = Layout('ui/app-grid-button.ui')
    l.setze(l.objekt('icon'), pixel_size=62)
    return l


def sperrbildschirm():
    """Datum über der Uhr, beides oben statt in der Mitte."""
    l = Layout('ui/lockscreen.ui')
    kasten = l.objekt('box_datetime')
    datum, uhr = l.huelle('lbl_date'), l.huelle('lbl_clock')
    if l.eltern[datum] is not kasten or l.eltern[uhr] is not kasten:
        raise PasstNicht('lockscreen.ui: Uhr und Datum liegen nicht im selben Kasten')
    kasten.remove(datum)
    kasten.insert(list(kasten).index(uhr), datum)
    l.setze(kasten, valign='start', margin_top=72, spacing=0)

    # Im Original ist der Kasten fest in der Mitte verankert (type="center"): stattdessen normal von oben einreihen.
    platz = l.huelle('box_datetime')
    if platz.attrib.pop('type', None) != 'center':
        raise PasstNicht('lockscreen.ui: Uhr und Datum liegen nicht in der Mitte')
    l.setze(ET.SubElement(platz, 'packing'), expand=1, fill=1)
    return l


def tastenfeld():
    l = Layout('ui/keypad.ui')
    vorlage = l.wurzel.find('template')
    if vorlage is None:
        raise PasstNicht('keypad.ui: keine Vorlage')
    l.setze(vorlage, row_spacing=14, column_spacing=22)
    return l


def schreiben(pfad, inhalt):
    os.makedirs(os.path.dirname(pfad), exist_ok=True)
    with open(pfad + '.neu', 'w', encoding='utf-8') as f:
        f.write(inhalt)
    os.replace(pfad + '.neu', pfad)


def leeren():
    """Alle Umbauten entfernen: Phosh nimmt wieder seine eingebauten Dateien."""
    for ordner, _, dateien in os.walk(ZIEL, topdown=False):
        for d in dateien:
            os.unlink(os.path.join(ordner, d))


def oberflaeche():
    dateien = {}
    try:
        for umbau in (startbildschirm, symbolknopf, sperrbildschirm, tastenfeld):
            l = umbau()
            dateien[l.name] = l.text()
        with open(CSS, encoding='utf-8') as f:
            dateien['stylesheet/adwaita-dark.css'] = ressource('stylesheet/adwaita-dark.css').decode() + '\n' + f.read()
    except (PasstNicht, KeyError, ET.ParseError, OSError, subprocess.CalledProcessError) as e:
        leeren()
        print(f'vela-mobil-oberflaeche: Umbau passt nicht zu dieser Phosh-Version ({e}). '
              'Phosh startet im normalen Aussehen.', file=sys.stderr)
        return False
    for name, inhalt in dateien.items():
        schreiben(os.path.join(ZIEL, name), inhalt)
    return True


def namen():
    """Eigene Startdateien mit kurzem Namen; sie haben Vorrang vor denen der Pakete."""
    for app in (*NAMEN, *VERSTECKT):
        quelle, ziel = (os.path.join(o, app + '.desktop') for o in (APPS, EIGENE_APPS))
        if not os.path.exists(quelle):
            if os.path.exists(ziel):
                os.unlink(ziel)
            continue
        zeilen, kopf = [], False
        with open(quelle, encoding='utf-8') as f:
            for z in f:
                if z.startswith('['):
                    kopf = z.strip() == '[Desktop Entry]'
                    zeilen.append(z)
                    if kopf and app in VERSTECKT:
                        zeilen.append('NoDisplay=true\n')
                    elif kopf:
                        deutsch, sonst = NAMEN[app]
                        zeilen += [f'Name={sonst}\n', f'Name[de]={deutsch}\n']
                elif not (kopf and app in NAMEN and z.split('=')[0].split('[')[0].strip() == 'Name'):
                    zeilen.append(z)
        schreiben(ziel, ''.join(zeilen))


if __name__ == '__main__':
    namen()
    sys.exit(0 if oberflaeche() else 1)
