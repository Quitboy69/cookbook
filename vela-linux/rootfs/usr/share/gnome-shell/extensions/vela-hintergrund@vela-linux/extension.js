// Vela Live-Hintergrund: animierte Hintergründe hinter dem Desktop, auf dem Sperrbildschirm und in der
// Anmeldung (GDM).
//
// Welche Szene läuft, folgt dem Hintergrundbild aus den Einstellungen: Zu jedem Vela-Hintergrund
// /usr/share/backgrounds/vela/NAME.jpg gehört ein Shader NAME.glsl in diesem Ordner (nordwind, glut,
// polar, neon-stadt); das JPG ist dasselbe Bild als Standbild. Wer ein anderes Bild wählt, sieht
// genau dieses Bild – die Erweiterung zeichnet dann nichts.
//
// Gezeichnet wird der GLSL-Shader direkt auf der Grafikkarte. Damit er keine
// Leistung kostet, wenn man ihn nicht sieht, pausiert er
//   - wenn ein Fenster den Bildschirm füllt (maximiert oder Vollbild),
//   - solange ein Spiel GameMode benutzt,
//   - in der Übersicht und unter dem Sperrbildschirm (dort läuft eine eigene Fläche),
// und läuft im Akkubetrieb mit weniger Bildern pro Sekunde. Ohne Grafikbeschleunigung
// (z. B. in virtuellen Maschinen) und bei abgeschalteten Animationen bleibt er ein Standbild.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {UnlockDialog} from 'resource:///org/gnome/shell/ui/unlockDialog.js';
import {Extension, InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';

const ZEIT_ZYKLUS = 1800;      // Sekunden; danach beginnt die Zeit von vorn (Rechengenauigkeit im Shader)
const STANDBILD_ZEIT = 12.3;   // derselbe Augenblick wie im mitgelieferten Standbild
const PRUEF_INTERVALL = 500;   // ms zwischen Prüfungen, solange nichts sichtbar ist

const VELA_BILD = /^file:\/\/\/usr\/share\/backgrounds\/vela\/([a-z-]+)\.jpg$/;

// Seit GNOME 47 kommen Snippet-Stellen und Farben aus Cogl (vorher Shell.SnippetHook und Clutter.Color)
const FRAGMENT = (Shell.SnippetHook ?? Cogl.SnippetHook).FRAGMENT;

// GNOME baut die Shader-Pipeline einmal pro Effekt-Klasse – deshalb eine Klasse je Szene.
const klassen = new Map();

function effektKlasse(ordner, szene) {
    if (klassen.has(szene))
        return klassen.get(szene);
    const [, inhalt] = ordner.get_child(`${szene}.glsl`).load_contents(null);
    const quelle = new TextDecoder().decode(inhalt);
    const klasse = GObject.registerClass({GTypeName: `VelaSzene_${szene.replace(/\W/g, '_')}`},
    class extends Shell.GLSLEffect {
        _init() {
            super._init();
            this._orte = {};
            for (const name of ['zeit', 'seite', 'pixel', 'helligkeit', 'mitte'])
                this._orte[name] = this.get_uniform_location(name);
        }

        vfunc_build_pipeline() {
            this.add_glsl_snippet(FRAGMENT,
                `uniform float zeit;\nuniform float seite;\nuniform float pixel;\nuniform float helligkeit;\nuniform float mitte;\n${quelle}`,
                // mitte > 0 dunkelt die Bildmitte ab (Sperrbildschirm: Uhr und Text bleiben lesbar)
                `vec2 p = cogl_tex_coord_in[0].xy;
                vec2 m = (p - vec2(0.5, 0.47)) * vec2(2.4, 3.4);
                vec3 c = vela_szene(p, zeit, seite, pixel) * helligkeit * (1.0 - mitte * exp(-dot(m, m)));
                cogl_color_out = vec4(c, 1.0);`,
                false);
        }

        setze(name, wert) {
            this.set_uniform_float(this._orte[name], 1, [wert]);
        }
    });
    klassen.set(szene, klasse);
    return klasse;
}

export default class VelaHintergrund extends Extension {
    enable() {
        this._einstellungen = this.getSettings();
        this._bild = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
        this._oberflaeche = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._szene = this._szeneErmitteln();
        this._flaechen = new Set();
        this._intervall = 0;
        this._timer = 0;
        this._start = GLib.get_monotonic_time();
        this._akku = false;
        this._spiele = 0;
        this._gpu = this._renderKnotenDa();

        this._einstellungen.connectObject('changed', () => this._alleAktualisieren(), this);
        this._bild.connectObject(
            'changed::picture-uri', () => this._szeneWechseln(),
            'changed::picture-uri-dark', () => this._szeneWechseln(), this);
        this._oberflaeche.connectObject('changed::color-scheme', () => this._szeneWechseln(), this);
        St.Settings.get().connectObject('notify::enable-animations', () => this._planen(), this);
        Main.layoutManager.connectObject('monitors-changed', () => this._desktopAufbauen(), this);
        Main.sessionMode.connectObject('updated', () => this._planen(), this);
        this._upowerBeobachten();
        this._gameModeBeobachten();

        // Sperrbildschirm: nach jedem Neuaufbau seiner Hintergründe eigene Flächen darüberlegen
        const erweiterung = this;
        this._injektion = new InjectionManager();
        this._injektion.overrideMethod(UnlockDialog.prototype, '_updateBackgrounds', original => function () {
            original.call(this);
            erweiterung._sperreAusstatten(this);
        });
        const offen = Main.screenShield?._dialog;
        if (offen)
            this._sperreAusstatten(offen);

        this._desktopAufbauen();
    }

    disable() {
        this._injektion.clear();
        this._injektion = null;
        this._timerStoppen();
        for (const f of [...this._flaechen])
            f.actor.destroy();
        this._flaechen = null;
        this._einstellungen.disconnectObject(this);
        this._bild.disconnectObject(this);
        this._oberflaeche.disconnectObject(this);
        this._bild = this._oberflaeche = null;
        St.Settings.get().disconnectObject(this);
        Main.layoutManager.disconnectObject(this);
        Main.sessionMode.disconnectObject(this);
        this._upower?.disconnectObject(this);
        this._gamemode?.disconnectObject(this);
        this._upowerAbbruch?.cancel();
        this._gamemodeAbbruch?.cancel();
        this._upower = this._gamemode = this._einstellungen = null;
    }

    _renderKnotenDa() {
        // Eine echte Grafikkarte bringt einen Render-Knoten mit (/dev/dri/renderD*).
        // Fehlt er, rechnet die CPU jedes Bild – dann lieber ein Standbild.
        try {
            const aufz = Gio.File.new_for_path('/dev/dri').enumerate_children('standard::name', 0, null);
            for (let info; (info = aufz.next_file(null));) {
                if (info.get_name().startsWith('renderD'))
                    return true;
            }
        } catch {}
        return false;
    }

    // ---- Szene: folgt dem Hintergrundbild -------------------------------------------

    _szeneErmitteln() {
        const dunkel = this._oberflaeche.get_string('color-scheme') === 'prefer-dark';
        const treffer = VELA_BILD.exec(this._bild.get_string(dunkel ? 'picture-uri-dark' : 'picture-uri'));
        if (!treffer || !this.dir.get_child(`${treffer[1]}.glsl`).query_exists(null))
            return null;
        return treffer[1];
    }

    _szeneWechseln() {
        const szene = this._szeneErmitteln();
        if (szene === this._szene)
            return;
        this._szene = szene;
        for (const f of [...this._flaechen])
            f.actor.destroy();
        this._desktopAufbauen();
        const offen = Main.screenShield?._dialog;
        if (offen)
            this._sperreAusstatten(offen);
    }

    // ---- Flächen ----------------------------------------------------------------

    _neueFlaeche(behaelter, monitor, index, sperre) {
        const actor = new Clutter.Actor({
            x: monitor.x, y: monitor.y, width: monitor.width, height: monitor.height,
            reactive: false,
            background_color: new Cogl.Color({red: 0, green: 0, blue: 0, alpha: 255}),
        });
        const Effekt = effektKlasse(this.dir, this._szene);
        const effekt = new Effekt();
        actor.add_effect_with_name('vela-neon', effekt);
        const flaeche = {actor, effekt, index, sperre};
        effekt.setze('seite', monitor.width / monitor.height);
        effekt.setze('pixel', 1 / monitor.height);
        effekt.setze('mitte', sperre ? 0.6 : 0);
        this._helligkeitSetzen(flaeche);
        effekt.setze('zeit', this._zeit());
        actor.connect('destroy', () => this._flaechen?.delete(flaeche));
        behaelter.add_child(actor);
        this._flaechen.add(flaeche);
        return flaeche;
    }

    _desktopAufbauen() {
        for (const f of [...this._flaechen]) {
            if (!f.sperre || f.anmeldung)
                f.actor.destroy();
        }
        if (this._szene && Main.sessionMode.isGreeter) {
            // Anmeldung (GDM): unter dem Anmeldedialog, Mitte abgedunkelt wie auf dem Sperrbildschirm
            const gruppe = Main.screenShield?._lockDialogGroup;
            Main.layoutManager.monitors.forEach((m, i) => {
                if (!gruppe)
                    return;
                const f = this._neueFlaeche(gruppe, m, i, true);
                f.anmeldung = true;
                gruppe.set_child_below_sibling(f.actor, null);
            });
        } else if (this._szene) {
            // Über den Hintergrundbildern, unter Desktop-Symbolen und Fenstern
            const gruppe = Main.layoutManager._backgroundGroup;
            Main.layoutManager.monitors.forEach((m, i) => this._neueFlaeche(gruppe, m, i, false));
        }
        this._planen();
    }

    _sperreAusstatten(dialog) {
        // In der Anmeldung ist der Dialog ein Anmeldedialog ohne eigene Hintergründe (siehe _desktopAufbauen)
        if (Main.sessionMode.isGreeter || !dialog._backgroundGroup)
            return;
        if (!this._szene || !this._einstellungen.get_boolean('sperrbildschirm'))
            return;
        // Über den unscharfen Hintergründen, unter Uhr und Anmeldefeld
        Main.layoutManager.monitors.forEach((m, i) => this._neueFlaeche(dialog._backgroundGroup, m, i, true));
        this._planen();
    }

    _helligkeitSetzen(f) {
        const s = this._einstellungen;
        f.effekt.setze('helligkeit', s.get_double('helligkeit') *
            (f.sperre ? s.get_double('helligkeit-sperrbildschirm') : 1));
    }

    _alleAktualisieren() {
        for (const f of this._flaechen) {
            this._helligkeitSetzen(f);
            f.effekt.queue_repaint();
        }
        this._planen();
    }

    // ---- Zustand: Akku, GameMode, verdeckte Bildschirme ----------------------------

    _upowerBeobachten() {
        this._upowerAbbruch = new Gio.Cancellable();
        Gio.DBusProxy.new_for_bus(Gio.BusType.SYSTEM, Gio.DBusProxyFlags.DO_NOT_AUTO_START, null,
            'org.freedesktop.UPower', '/org/freedesktop/UPower', 'org.freedesktop.UPower',
            this._upowerAbbruch, (_q, res) => {
                try {
                    this._upower = Gio.DBusProxy.new_for_bus_finish(res);
                } catch {
                    return;   // kein UPower: wie Netzbetrieb behandeln
                }
                const lesen = () => {
                    this._akku = this._upower.get_cached_property('OnBattery')?.unpack() ?? false;
                    this._planen();
                };
                this._upower.connectObject('g-properties-changed', lesen, this);
                lesen();
            });
    }

    _gameModeBeobachten() {
        this._gamemodeAbbruch = new Gio.Cancellable();
        Gio.DBusProxy.new_for_bus(Gio.BusType.SESSION, Gio.DBusProxyFlags.DO_NOT_AUTO_START, null,
            'com.feralinteractive.GameMode', '/com/feralinteractive/GameMode', 'com.feralinteractive.GameMode',
            this._gamemodeAbbruch, (_q, res) => {
                try {
                    this._gamemode = Gio.DBusProxy.new_for_bus_finish(res);
                } catch {
                    return;
                }
                const lesen = () => {
                    if (!this._gamemode.g_name_owner) {
                        this._spiele = 0;
                        this._planen();
                        return;
                    }
                    this._gamemode.call('org.freedesktop.DBus.Properties.Get',
                        new GLib.Variant('(ss)', ['com.feralinteractive.GameMode', 'ClientCount']),
                        Gio.DBusCallFlags.NO_AUTO_START, 2000, this._gamemodeAbbruch, (p, r) => {
                            try {
                                this._spiele = p.call_finish(r).deepUnpack()[0].unpack();
                            } catch {
                                this._spiele = 0;
                            }
                            this._planen();
                        });
                };
                this._gamemode.connectObject(
                    'g-signal', lesen,
                    'g-properties-changed', lesen,
                    'notify::g-name-owner', lesen, this);
                lesen();
            });
    }

    _verdeckt(index) {
        const arbeitsflaeche = global.workspace_manager.get_active_workspace();
        for (const wa of global.get_window_actors()) {
            const w = wa.meta_window;
            // Desktop-Symbole (DING) und Hilfsfenster zählen nicht
            if (!w || w.minimized || w.window_type !== Meta.WindowType.NORMAL || w.is_skip_taskbar())
                continue;
            if (w.get_monitor() !== index || !w.located_on_workspace(arbeitsflaeche))
                continue;
            // GNOME 49 ersetzt get_maximized() durch is_maximized()
            const maximiert = w.is_maximized ? w.is_maximized() : w.get_maximized() === Meta.MaximizeFlags.BOTH;
            if (w.is_fullscreen() || maximiert)
                return true;
        }
        return false;
    }

    _sichtbar(f) {
        if (!f.actor.is_mapped())
            return false;
        if (f.sperre)
            return true;
        if (Main.sessionMode.isLocked)
            return false;
        return !(this._einstellungen.get_boolean('pause-bei-vollbild') && this._verdeckt(f.index));
    }

    // ---- Takt ---------------------------------------------------------------------

    _zeit() {
        return ((GLib.get_monotonic_time() - this._start) / 1e6) % ZEIT_ZYKLUS;
    }

    _bilderProSekunde() {
        const s = this._einstellungen;
        if (!St.Settings.get().enable_animations)
            return 0;
        if (!this._gpu && !s.get_boolean('ohne-gpu-animieren'))
            return 0;
        if (this._spiele > 0 && s.get_boolean('pause-bei-spielen'))
            return 0;
        return s.get_int(this._akku ? 'bilder-pro-sekunde-akku' : 'bilder-pro-sekunde');
    }

    _planen() {
        if (!this._flaechen)
            return;
        if (this._flaechen.size === 0) {
            this._timerStoppen();
            return;
        }
        const fps = this._bilderProSekunde();
        if (fps <= 0) {
            // Standbild: ein fester Augenblick, kein Takt
            this._timerStoppen();
            for (const f of this._flaechen) {
                f.effekt.setze('zeit', STANDBILD_ZEIT);
                f.effekt.queue_repaint();
            }
            return;
        }
        this._timerStarten(Math.round(1000 / fps));
    }

    _timerStarten(ms) {
        if (this._timer && this._intervall === ms)
            return;
        this._timerStoppen();
        this._intervall = ms;
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => this._takt());
    }

    _timerStoppen() {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
        this._intervall = 0;
    }

    _takt() {
        const t = this._zeit();
        let sichtbar = 0;
        for (const f of this._flaechen) {
            if (!this._sichtbar(f))
                continue;
            f.effekt.setze('zeit', t);
            f.effekt.queue_repaint();
            sichtbar++;
        }
        const soll = sichtbar ? Math.round(1000 / Math.max(1, this._bilderProSekunde())) : PRUEF_INTERVALL;
        if (soll !== this._intervall) {
            this._timer = 0;
            this._timerStarten(soll);
            return GLib.SOURCE_REMOVE;
        }
        return GLib.SOURCE_CONTINUE;
    }
}
