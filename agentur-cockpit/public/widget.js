/*
 * Buchungs-Assistent (Chat-Widget)
 * Einbinden: <script src="https://DEIN-SERVER/widget.js" data-key="BOT-KEY" async></script>
 * Optional: data-inline="#element" -> statt Chat-Blase direkt in ein Element rendern.
 * Optional: data-lang="tr"          -> feste Sprache; sonst gilt die des Browsers, umschaltbar im Kopf.
 */
(function () {
  'use strict';
  var script = document.currentScript || document.querySelector('script[src*="widget.js"][data-key]');
  if (!script) return;
  var KEY = script.getAttribute('data-key');
  var BASE = new URL(script.src, location.href).origin;
  var INLINE = script.getAttribute('data-inline');
  var SOURCE = script.getAttribute('data-source') || 'widget';
  var API = BASE + '/api/w/' + encodeURIComponent(KEY);
  var FIXED = script.getAttribute('data-lang');
  var MEMO = 'buchung-sprache';
  var LANG = FIXED || recall(); // sonst entscheidet der Server nach der Sprache des Browsers
  var words = {};

  function recall() { try { return localStorage.getItem(MEMO); } catch (e) { return null; } }
  function api(path, query) { return API + path + '?' + [query, LANG ? 'lang=' + encodeURIComponent(LANG) : ''].filter(Boolean).join('&'); }
  // t('Text mit {0}', wert) – die Uebersetzungen kommen mit der Konfiguration
  function t(text) {
    var values = arguments;
    return (words[text] || text).replace(/\{(\d)\}/g, function (m, i) { return values[Number(i) + 1]; });
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, k) || attrs[k] == null) continue;
        if (k === 'text') node.textContent = attrs[k];
        else if (k === 'class') node.className = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else node.setAttribute(k, attrs[k]);
      }
    }
    (children || []).forEach(function (c) {
      if (c == null) return;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  // Antwort des Servers mit Begruendung – alles andere heisst: gerade keine Verbindung
  function refused(d) {
    var e = new Error(d.error || '');
    e.taken = d.taken;
    e.known = Boolean(d.error);
    return e;
  }
  function problem(e) { return e && e.known ? e.message : t('Keine Verbindung. Bitte später erneut versuchen.'); }

  function getJson(url) {
    return fetch(url, { credentials: 'omit' }).then(function (r) {
      return r.json().then(function (d) {
        if (!r.ok) throw refused(d);
        return d;
      });
    });
  }

  function postJson(url, data) {
    // text/plain vermeidet einen zusaetzlichen CORS-Vorab-Request
    return fetch(url, { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(data) }).then(function (r) {
      return r.json().then(function (d) {
        if (!r.ok) throw refused(d);
        return d;
      });
    });
  }

  function price(cents) {
    if (cents === null || cents === undefined) return t('auf Anfrage');
    if (cents === 0) return t('kostenlos');
    return (cents / 100).toFixed(2).replace('.', ',') + ' €';
  }

  var CSS = [
    ':host{all:initial}',
    '*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}',
    '.bubble{position:fixed;right:20px;bottom:20px;width:60px;height:60px;border-radius:50%;border:0;background:var(--c);color:#fff;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center;z-index:2147483000;transition:transform .15s}',
    '.bubble:hover{transform:scale(1.06)}',
    '.bubble svg{width:28px;height:28px}',
    '.teaser{position:fixed;right:90px;text-align:start;bottom:32px;background:#fff;color:#1c2033;padding:8px 12px;border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,.15);font-size:14px;z-index:2147483000;cursor:pointer;max-width:220px}',
    '.panel{display:flex;flex-direction:column;background:#fff;color:#1c2033;font-size:14px;line-height:1.45;overflow:hidden}',
    '.float{position:fixed;right:20px;bottom:92px;width:370px;height:600px;max-height:calc(100vh - 120px);border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.25);z-index:2147483000}',
    '.inline{width:100%;min-height:460px;height:560px;border:1px solid #e6e8ef;border-radius:14px}',
    '.hidden{display:none!important}',
    '.head{background:var(--c);color:#fff;padding:14px 16px;display:flex;align-items:center;justify-content:space-between;gap:8px}',
    '.head>div{min-width:0;flex:1}.head strong{display:block;font-size:15px}.head small{opacity:.85;font-size:12px}',
    '.lang{flex:none;max-width:112px;height:34px;padding:0 6px;border:1px solid rgba(255,255,255,.45);border-radius:9px;background:rgba(0,0,0,.18);color:#fff;font-size:13px;cursor:pointer}.lang option{color:#1c2033;background:#fff}',
    '.x:focus-visible,.lang:focus-visible{outline:2px solid #fff;outline-offset:1px}',
    '.x{background:transparent;border:0;color:#fff;font-size:22px;cursor:pointer;line-height:1;padding:4px}',
    '.msgs{flex:1;overflow-y:auto;padding:14px;background:#f6f7fb;display:flex;flex-direction:column;gap:8px}',
    '.m{max-width:85%;padding:9px 12px;border-radius:14px;white-space:pre-line;word-wrap:break-word}',
    '.bot{background:#fff;border:1px solid #e9ebf2;align-self:flex-start;border-end-start-radius:4px}',
    '.me{background:var(--c);color:#fff;align-self:flex-end;border-end-end-radius:4px}',
    '.choices{display:flex;flex-wrap:wrap;gap:6px;align-self:stretch}',
    '.choices.grid{display:grid;grid-template-columns:repeat(4,1fr)}',
    '.ch{border:1px solid var(--c);color:var(--c);background:#fff;border-radius:18px;padding:7px 12px;cursor:pointer;font-size:13px;text-align:start}',
    '.ch:hover{background:var(--c);color:#fff}',
    '.ch small{display:block;opacity:.75;font-size:11px}',
    '.grid .ch{text-align:center;padding:7px 4px}',
    '.ch:disabled{opacity:.45;cursor:default;background:#fff;color:var(--c)}',
    '.typing{align-self:flex-start;color:#888;font-size:12px;padding:4px 8px}',
    'form.book{background:#fff;border:1px solid #e9ebf2;border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:8px;align-self:stretch}',
    'form.book input,form.book textarea{width:100%;padding:9px 10px;border:1px solid #d5d8e3;border-radius:8px;font-size:14px;background:#fff;color:#1c2033}',
    'form.book label{font-size:12px;color:#555b70}',
    '.consent{display:flex;gap:8px;align-items:flex-start;font-size:12px;color:#555b70}',
    '.consent input{width:auto!important;margin-top:2px}',
    '.consent a{color:var(--c)}',
    '.hp{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;border:0!important;opacity:0;clip-path:inset(50%);pointer-events:none}',
    '.primary{background:var(--c);color:#fff;border:0;border-radius:10px;padding:11px;font-size:15px;font-weight:600;cursor:pointer}',
    '.primary:disabled{opacity:.6}',
    '.err{color:#c0392b;font-size:13px}',
    'form.book select{width:100%;padding:9px 10px;border:1px solid #d5d8e3;border-radius:8px;font-size:14px;background:#fff;color:#1c2033}',
    '.two{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
    '.ch.blitz{position:relative;overflow:hidden;border:0;border-radius:14px;padding:10px 14px;width:100%;color:#fff;background:linear-gradient(100deg,#7c3aed,#db2777);box-shadow:0 6px 18px rgba(160,40,160,.28)}',
    '.ch.blitz:hover{color:#fff;filter:brightness(1.07)}',
    '.ch.blitz:disabled{background:linear-gradient(100deg,#7c3aed,#db2777);color:#fff}',
    '.ch.blitz small{opacity:.95;font-size:12px}',
    '.ch.blitz s{opacity:.7}',
    '.ch.blitz:after{content:"";position:absolute;inset:0;background:linear-gradient(110deg,transparent 35%,rgba(255,255,255,.35) 50%,transparent 65%);transform:translateX(-100%);animation:glanz 3.2s ease-in-out infinite}',
    '@keyframes glanz{55%,100%{transform:translateX(100%)}}',
    '@media (prefers-reduced-motion:reduce){.ch.blitz:after{animation:none;display:none}}',
    '.ask{display:flex;border-top:1px solid #e9ebf2;background:#fff}',
    '.ask input{flex:1;border:0;padding:13px 14px;font-size:14px;outline:none;background:#fff;color:#1c2033}',
    '.ask button{border:0;background:transparent;color:var(--c);font-size:18px;padding:0 14px;cursor:pointer}',
    '.brand{text-align:center;font-size:11px;color:#9aa0b4;padding:4px 0 6px;background:#fff}',
    '.brand a{color:#9aa0b4;text-decoration:none}',
    '.ok a{color:var(--c)}',
    '@media (max-width:480px){.float{right:0;bottom:0;width:100%;height:100%;max-height:100%;border-radius:0}.teaser{display:none}}'
  ].join('\n');

  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="M9 16l2 2 4-4"/></svg>';

  function mount(cfg, reopen) {
    var host = el('div', { 'data-buchungsassistent': '' });
    var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    var target = INLINE ? document.querySelector(INLINE) : document.body;
    if (!target) return;
    target.appendChild(host);
    host.style.setProperty('--c', cfg.color || '#4f46e5');
    root.appendChild(el('style', { text: CSS + '\n:host{--c:' + (cfg.color || '#4f46e5') + '}' }));

    var msgs = el('div', { class: 'msgs', role: 'log', 'aria-live': 'polite' });
    var askInput = el('input', { type: 'text', placeholder: t('Frage stellen …'), 'aria-label': t('Frage stellen'), maxlength: '300' });
    var askForm = el('form', { class: 'ask' }, [askInput, el('button', { type: 'submit', 'aria-label': t('Senden'), text: cfg.rtl ? '◀' : '➤' })]);
    var head = el('div', { class: 'head' }, [
      el('div', null, [el('strong', { text: cfg.name }), el('small', { text: t('Online-Terminbuchung · rund um die Uhr') })]),
      FIXED ? null : languages(),
      INLINE ? null : el('button', { class: 'x', 'aria-label': t('Schließen'), text: '×', onclick: function () { toggle(false); } })
    ]);
    var brand = cfg.branding
      ? el('div', { class: 'brand' }, [t('Buchung über') + ' ', cfg.branding.url ? el('a', { href: cfg.branding.url, target: '_blank', rel: 'noopener', text: cfg.branding.name }) : cfg.branding.name])
      : null;
    var panel = el('div', { class: 'panel ' + (INLINE ? 'inline' : 'float hidden'), role: 'dialog', lang: cfg.lang, dir: cfg.rtl ? 'rtl' : 'ltr', 'aria-label': t('Terminbuchung {0}', cfg.name) }, [head, msgs, askForm, brand]);
    root.appendChild(panel);

    // Andere Sprache: Assistent neu aufbauen, die Wahl merkt sich dieses Geraet
    function languages() {
      var s = el('select', { class: 'lang', 'aria-label': t('Sprache') }, cfg.langs.map(function (l) { return el('option', { value: l[0], lang: l[0], text: l[1] }); }));
      s.value = cfg.lang;
      s.addEventListener('change', function () {
        LANG = s.value;
        try { localStorage.setItem(MEMO, LANG); } catch (e) { /* privates Fenster */ }
        host.remove();
        init(true);
      });
      return s;
    }

    var bubble, teaser;
    var started = false;
    function toggle(open) {
      panel.classList.toggle('hidden', !open);
      if (teaser) teaser.classList.add('hidden');
      if (open && !started) start();
      if (open) setTimeout(function () { askInput.focus({ preventScroll: true }); }, 50);
    }
    if (!INLINE) {
      bubble = el('button', { class: 'bubble', 'aria-label': t('Termin buchen'), onclick: function () { toggle(panel.classList.contains('hidden')); } });
      bubble.innerHTML = ICON; // statisches SVG
      teaser = el('div', { class: 'teaser', dir: cfg.rtl ? 'rtl' : 'ltr', text: t('Termin online buchen?') + ' 📅', onclick: function () { toggle(true); } });
      root.appendChild(bubble);
      root.appendChild(teaser);
      setTimeout(function () { if (teaser) teaser.classList.add('hidden'); }, 9000);
    }

    var state = { service: null, day: null, time: null, blitz: null };

    function scroll() { msgs.scrollTop = msgs.scrollHeight; }
    function bot(text, extra) {
      var node = el('div', { class: 'm bot' + (extra ? ' ' + extra : '') }, [text]);
      msgs.appendChild(node);
      scroll();
      return node;
    }
    function me(text) { msgs.appendChild(el('div', { class: 'm me', text: text })); scroll(); }
    function typing() {
      var t = el('div', { class: 'typing', text: '…' });
      msgs.appendChild(t);
      scroll();
      return function () { t.remove(); };
    }
    function choices(list, grid) {
      var box = el('div', { class: 'choices' + (grid ? ' grid' : '') });
      list.forEach(function (item) {
        var b = el('button', { class: 'ch' + (item.cls ? ' ' + item.cls : ''), type: 'button' }, [item.label, item.sub ? (typeof item.sub === 'string' ? el('small', { text: item.sub }) : item.sub) : null]);
        b.addEventListener('click', function () {
          box.querySelectorAll('button').forEach(function (x) { x.disabled = true; });
          if (!item.silent) me(item.label);
          item.go();
        });
        box.appendChild(b);
      });
      msgs.appendChild(box);
      scroll();
    }

    function menu(text) {
      if (text) bot(text);
      choices([
        { label: '📅 ' + t('Termin buchen'), go: chooseService },
        { label: '🕒 ' + t('Öffnungszeiten'), go: function () { bot(cfg.hours); menu(); } },
        { label: '💶 ' + t('Leistungen & Preise'), go: function () {
          bot(cfg.services.map(function (s) { return '• ' + s.name + ' – ' + price(s.price) + ' (' + t('{0} Min.', s.duration) + ')'; }).join('\n') || t('Keine Angaben.'));
          menu();
        } },
        { label: '📍 ' + t('Adresse & Kontakt'), go: function () {
          bot([cfg.address, cfg.phone ? t('Tel. {0}', cfg.phone) : ''].filter(Boolean).join('\n') || t('Keine Angaben.'));
          menu();
        } }
      ]);
    }

    function start() {
      started = true;
      if (cfg.greeting.trim()) bot(cfg.greeting);
      blitz();
      menu();
    }

    // Kurzfristig frei gewordene Termine ganz oben anbieten
    function blitz() {
      var list = cfg.blitz || [];
      if (!list.length) return;
      bot('⚡ ' + (list.length === 1 ? t('Gerade frei geworden:') : t('Kurzfristig frei:')));
      choices(list.map(function (b) {
        var sub = el('small');
        if (b.price !== null && b.blitzPrice !== null && b.blitzPrice < b.price) {
          sub.appendChild(document.createTextNode(t('{0} statt', price(b.blitzPrice)) + ' '));
          sub.appendChild(el('s', { text: price(b.price) }));
        } else sub.appendChild(document.createTextNode(t('{0} Min.', b.duration) + ' · ' + price(b.price)));
        if (b.extra) sub.appendChild(document.createTextNode(' · ' + b.extra));
        return { cls: 'blitz', label: b.day + ' ' + b.start + ' · ' + b.name, sub: sub, go: function () {
          state = { service: { id: b.service, name: b.name }, day: { date: b.date, label: b.label }, time: b.start, blitz: b };
          askDetails();
        } };
      }));
    }

    function callUs() { return cfg.phone ? ' ' + t('Bitte rufen Sie an: {0}', cfg.phone) : ''; }

    function chooseService() {
      if (!cfg.services.length) { bot(t('Aktuell sind keine Leistungen online buchbar.') + callUs()); return menu(); }
      bot(t('Welche Leistung möchten Sie buchen?'));
      choices(cfg.services.map(function (s) {
        return { label: s.name, sub: t('{0} Min.', s.duration) + ' · ' + price(s.price), go: function () { state.service = s; state.blitz = null; chooseDay(); } };
      }));
    }

    function chooseDay() {
      var done = typing();
      getJson(api('/tage', 'service=' + state.service.id)).then(function (d) {
        done();
        if (!d.days.length) {
          bot(t('Leider sind in den nächsten Wochen keine Termine frei.') + callUs());
          if (cfg.waitlist) return choices([waitChoice('🔔 ' + t('Auf die Warteliste setzen')), { label: t('Zum Menü'), silent: true, go: menu }]);
          return menu();
        }
        bot(t('An welchem Tag passt es Ihnen?'));
        var show = function (from) {
          var list = d.days.slice(from, from + 8).map(function (day) {
            return { label: day.label, sub: t('{0} frei', day.free), go: function () { state.day = day; chooseTime(); } };
          });
          if (d.days.length > from + 8) list.push({ label: t('Weitere Tage') + (cfg.rtl ? ' ←' : ' →'), silent: true, go: function () { show(from + 8); } });
          if (cfg.waitlist && from === 0) list.push(waitChoice('🔔 ' + t('Früherer Termin? Warteliste')));
          choices(list);
        };
        show(0);
      }).catch(function (e) { done(); bot(problem(e)); });
    }

    function chooseTime() {
      var done = typing();
      getJson(api('/slots', 'service=' + state.service.id + '&date=' + state.day.date)).then(function (d) {
        done();
        if (!d.slots.length) { bot(t('Dieser Tag ist inzwischen ausgebucht.')); return chooseDay(); }
        bot(t('Freie Uhrzeiten am {0}:', d.label));
        var list = d.slots.map(function (time) { return { label: time, go: function () { state.time = time; askDetails(); } }; });
        choices(list, true);
        choices([{ label: (cfg.rtl ? '→ ' : '← ') + t('Anderer Tag'), silent: true, go: chooseDay }].concat(cfg.waitlist ? [waitChoice('🔔 ' + t('Zeit passt nicht? Warteliste'))] : []));
      }).catch(function (e) { done(); bot(problem(e)); });
    }

    // Kontaktformular – fuer Buchung und Warteliste gleich
    function contactForm(opts) {
      var name = el('input', { name: 'name', required: 'required', autocomplete: 'name', placeholder: t('Vor- und Nachname'), maxlength: '100' });
      var phone = el('input', { name: 'tel', type: 'tel', required: 'required', autocomplete: 'tel', placeholder: t('Telefonnummer'), maxlength: '40' });
      var email = el('input', { name: 'email', type: 'email', autocomplete: 'email', placeholder: opts.mailHint, maxlength: '150' });
      var note = opts.note ? el('textarea', { name: 'note', rows: '2', placeholder: t('Anmerkung (optional)'), maxlength: '500' }) : null;
      var hp = el('input', { name: 'website', tabindex: '-1', autocomplete: 'off', class: 'hp', 'aria-hidden': 'true' });
      var consent = el('input', { type: 'checkbox', required: 'required' });
      var err = el('div', { class: 'err', role: 'alert' });
      var submit = el('button', { class: 'primary', type: 'submit', text: opts.button });
      var form = el('form', { class: 'book' }, (opts.fields || []).concat([
        name, phone, email, note, hp,
        el('label', { class: 'consent' }, [consent, el('span', null, [opts.consent + ' ', el('a', { href: cfg.privacyUrl, target: '_blank', rel: 'noopener', text: t('Datenschutz') })])]),
        err, submit
      ]));
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        err.textContent = '';
        submit.disabled = true;
        submit.textContent = t('Einen Moment …');
        opts.send({ customer_name: name.value, customer_phone: phone.value, customer_email: email.value, note: note ? note.value : '', consent: consent.checked, website: hp.value, source: SOURCE })
          .then(function (d) { form.remove(); opts.done(d, email.value); })
          .catch(function (e) {
            submit.disabled = false;
            submit.textContent = opts.button;
            err.textContent = problem(e);
            if (opts.fail) opts.fail(e, form);
          });
      });
      msgs.appendChild(form);
      scroll();
      setTimeout(function () { name.focus({ preventScroll: true }); }, 50);
    }

    function askDetails() {
      bot(t('Fast geschafft! {0} am {1} um {2} Uhr.', state.service.name, state.day.label, state.time) + '\n' + t('Bitte noch Ihre Kontaktdaten:'));
      contactForm({
        note: true,
        button: t('Verbindlich buchen'),
        mailHint: t('E-Mail (für Bestätigung & Erinnerung)'),
        consent: t('Ich bin einverstanden, dass meine Angaben zur Terminbuchung verarbeitet werden.'),
        send: function (data) {
          data.service_id = state.service.id;
          data.date = state.day.date;
          data.start = state.time;
          if (state.blitz) data.gap_id = state.blitz.gap;
          return postJson(api(state.blitz ? '/blitz' : '/buchen'), data);
        },
        done: function (d, mail) {
          var b = d.booking;
          var ok = bot('', 'ok');
          ok.appendChild(document.createTextNode('✅ ' + t('Ihr Termin ist gebucht!') + '\n' + b.service + '\n' + t('{0}, {1} bis {2} Uhr', b.label, b.start, b.end) + '\n\n' + (mail ? t('Eine Bestätigung kommt per E-Mail.') + ' ' : '') + t('Falls etwas dazwischenkommt:') + ' '));
          ok.appendChild(el('a', { href: b.cancelUrl, target: '_blank', rel: 'noopener', text: t('Termin stornieren') }));
          if (d.combo && d.combo.length) combo(d.combo);
          else bot(t('Vielen Dank und bis bald!') + ' 😊');
          state = { service: null, day: null, time: null, blitz: null };
        },
        fail: function (e, form) {
          if (!e.taken) return;
          form.remove();
          bot(e.message);
          if (state.blitz) { cfg.blitz = []; state.blitz = null; menu(); } else chooseTime();
        }
      });
    }

    // Passende Termine in der Naehe (nur Betriebe, die im Netzwerk mitmachen)
    function combo(list) {
      bot(list[0].kind === 'waehrend' ? t('Sie haben währenddessen Zeit? In der Nähe ist frei:') : t('Gleich danach noch etwas erledigen? In der Nähe ist frei:'));
      choices(list.map(function (c) {
        return { silent: true, label: c.start + ' · ' + c.service, sub: c.shop + ' · ' + t('{0} Min. zu Fuß', c.walk) + ' · ' + price(c.price), go: function () { window.open(c.url, '_blank', 'noopener'); } };
      }));
      bot(t('Vielen Dank und bis bald!') + ' 😊');
    }

    // ---------- Warteliste ----------
    function waitChoice(label) { return { label: label, go: askWaitlist }; }
    function select(label, options) {
      var s = el('select', { 'aria-label': label }, options.map(function (o) { return el('option', { value: o[0], text: o[1] }); }));
      return { node: el('label', null, [label, s]), input: s };
    }
    function askWaitlist() {
      bot(t('Gerne! Wird ein passender Termin für „{0}“ frei, bekommen Sie sofort eine Nachricht mit einem Link. Ein Klick – und er gehört Ihnen.', state.service.name));
      var days = select(t('Zeitraum'), [['3', t('nächste 3 Tage')], ['7', t('nächste 7 Tage')], ['14', t('nächste 2 Wochen')], ['30', t('nächster Monat')]]);
      var time = select(t('Uhrzeit'), [['egal', t('egal, wann')], ['vormittag', t('vormittags')], ['nachmittag', t('nachmittags')], ['abend', t('abends ab 17 Uhr')]]);
      days.input.value = '14';
      contactForm({
        fields: [el('div', { class: 'two' }, [days.node, time.node])],
        button: t('Auf die Warteliste'),
        mailHint: t('E-Mail (dann sind Sie am schnellsten)'),
        consent: t('Ich möchte benachrichtigt werden, wenn ein Termin frei wird, und bin mit der Verarbeitung meiner Angaben dafür einverstanden. Austragen geht jederzeit.'),
        send: function (data) {
          data.service_id = state.service.id;
          data.days = days.input.value;
          data.daytime = time.input.value;
          return postJson(api('/warteliste'), data);
        },
        done: function (d) {
          bot('🔔 ' + t('Sie stehen auf der Warteliste!') + '\n' + d.service + '\n' + d.range + '\n\n' + (d.mail ? t('Bitte behalten Sie Ihr E-Mail-Postfach im Auge – wer zuerst zusagt, bekommt den Termin.') : t('Wir melden uns telefonisch oder per WhatsApp, sobald etwas frei wird.')));
          choices([{ label: '📅 ' + t('Trotzdem schon einen Termin buchen'), silent: true, go: chooseDay }]);
        }
      });
    }

    askForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var q = askInput.value.trim();
      if (!q) return;
      if (!started) start();
      askInput.value = '';
      me(q);
      var done = typing();
      postJson(api('/frage'), { question: q }).then(function (d) {
        done();
        bot(d.answer);
        choices([{ label: '📅 ' + t('Termin buchen'), go: chooseService }]);
      }).catch(function (e) { done(); bot(problem(e)); });
    });

    if (INLINE) start();
    else if (reopen) toggle(true);
  }


  function inactive(cfg) {
    if (!INLINE) return; // Chat-Blase einfach nicht anzeigen
    var target = document.querySelector(INLINE);
    if (!target) return;
    target.textContent = t('Die Online-Buchung ist derzeit nicht verfügbar.') + (cfg && cfg.phone ? ' ' + t('Bitte rufen Sie an: {0}', cfg.phone) : '');
  }

  function init(reopen) {
    getJson(api('/config')).then(function (cfg) {
      words = cfg.texts || {};
      LANG = cfg.lang || 'de';
      if (!cfg.active) return inactive(cfg);
      mount(cfg, reopen === true);
    }).catch(function () { inactive(null); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
