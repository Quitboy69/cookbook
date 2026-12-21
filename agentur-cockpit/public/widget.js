/*
 * Buchungs-Assistent (Chat-Widget)
 * Einbinden: <script src="https://DEIN-SERVER/widget.js" data-key="BOT-KEY" async></script>
 * Optional: data-inline="#element" -> statt Chat-Blase direkt in ein Element rendern.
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

  function getJson(url) {
    return fetch(url, { credentials: 'omit' }).then(function (r) {
      return r.json().then(function (d) {
        if (!r.ok) throw new Error(d.error || 'Fehler');
        return d;
      });
    });
  }

  function postJson(url, data) {
    // text/plain vermeidet einen zusaetzlichen CORS-Vorab-Request
    return fetch(url, { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(data) }).then(function (r) {
      return r.json().then(function (d) {
        if (!r.ok) {
          var e = new Error(d.error || 'Fehler');
          e.status = r.status;
          throw e;
        }
        return d;
      });
    });
  }

  function price(cents) {
    if (cents === null || cents === undefined) return 'auf Anfrage';
    if (cents === 0) return 'kostenlos';
    return (cents / 100).toFixed(2).replace('.', ',') + ' €';
  }

  var CSS = [
    ':host{all:initial}',
    '*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}',
    '.bubble{position:fixed;right:20px;bottom:20px;width:60px;height:60px;border-radius:50%;border:0;background:var(--c);color:#fff;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center;z-index:2147483000;transition:transform .15s}',
    '.bubble:hover{transform:scale(1.06)}',
    '.bubble svg{width:28px;height:28px}',
    '.teaser{position:fixed;right:90px;bottom:32px;background:#fff;color:#1c2033;padding:8px 12px;border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,.15);font-size:14px;z-index:2147483000;cursor:pointer;max-width:220px}',
    '.panel{display:flex;flex-direction:column;background:#fff;color:#1c2033;font-size:14px;line-height:1.45;overflow:hidden}',
    '.float{position:fixed;right:20px;bottom:92px;width:370px;height:600px;max-height:calc(100vh - 120px);border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.25);z-index:2147483000}',
    '.inline{width:100%;min-height:460px;height:560px;border:1px solid #e6e8ef;border-radius:14px}',
    '.hidden{display:none!important}',
    '.head{background:var(--c);color:#fff;padding:14px 16px;display:flex;align-items:center;justify-content:space-between;gap:8px}',
    '.head strong{display:block;font-size:15px}.head small{opacity:.85;font-size:12px}',
    '.x{background:transparent;border:0;color:#fff;font-size:22px;cursor:pointer;line-height:1;padding:4px}',
    '.msgs{flex:1;overflow-y:auto;padding:14px;background:#f6f7fb;display:flex;flex-direction:column;gap:8px}',
    '.m{max-width:85%;padding:9px 12px;border-radius:14px;white-space:pre-line;word-wrap:break-word}',
    '.bot{background:#fff;border:1px solid #e9ebf2;align-self:flex-start;border-bottom-left-radius:4px}',
    '.me{background:var(--c);color:#fff;align-self:flex-end;border-bottom-right-radius:4px}',
    '.choices{display:flex;flex-wrap:wrap;gap:6px;align-self:stretch}',
    '.choices.grid{display:grid;grid-template-columns:repeat(4,1fr)}',
    '.ch{border:1px solid var(--c);color:var(--c);background:#fff;border-radius:18px;padding:7px 12px;cursor:pointer;font-size:13px;text-align:left}',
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
    '.hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}',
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

  function mount(cfg) {
    var host = el('div', { 'data-buchungsassistent': '' });
    var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    var target = INLINE ? document.querySelector(INLINE) : document.body;
    if (!target) return;
    target.appendChild(host);
    host.style.setProperty('--c', cfg.color || '#4f46e5');
    root.appendChild(el('style', { text: CSS + '\n:host{--c:' + (cfg.color || '#4f46e5') + '}' }));

    var msgs = el('div', { class: 'msgs', role: 'log', 'aria-live': 'polite' });
    var askInput = el('input', { type: 'text', placeholder: 'Frage stellen …', 'aria-label': 'Frage stellen', maxlength: '300' });
    var askForm = el('form', { class: 'ask' }, [askInput, el('button', { type: 'submit', 'aria-label': 'Senden', text: '➤' })]);
    var head = el('div', { class: 'head' }, [
      el('div', null, [el('strong', { text: cfg.name }), el('small', { text: 'Online-Terminbuchung · rund um die Uhr' })]),
      INLINE ? null : el('button', { class: 'x', 'aria-label': 'Schließen', text: '×', onclick: function () { toggle(false); } })
    ]);
    var brand = cfg.branding
      ? el('div', { class: 'brand' }, ['Buchung via ', cfg.branding.url ? el('a', { href: cfg.branding.url, target: '_blank', rel: 'noopener', text: cfg.branding.name }) : cfg.branding.name])
      : null;
    var panel = el('div', { class: 'panel ' + (INLINE ? 'inline' : 'float hidden'), role: 'dialog', 'aria-label': 'Terminbuchung ' + cfg.name }, [head, msgs, askForm, brand]);
    root.appendChild(panel);

    var bubble, teaser;
    var started = false;
    function toggle(open) {
      panel.classList.toggle('hidden', !open);
      if (teaser) teaser.classList.add('hidden');
      if (open && !started) start();
      if (open) setTimeout(function () { askInput.focus({ preventScroll: true }); }, 50);
    }
    if (!INLINE) {
      bubble = el('button', { class: 'bubble', 'aria-label': 'Termin buchen', onclick: function () { toggle(panel.classList.contains('hidden')); } });
      bubble.innerHTML = ICON; // statisches SVG
      teaser = el('div', { class: 'teaser', text: 'Termin online buchen? 📅', onclick: function () { toggle(true); } });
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
        { label: '📅 Termin buchen', go: chooseService },
        { label: '🕒 Öffnungszeiten', go: function () { bot(cfg.hours); menu(); } },
        { label: '💶 Leistungen & Preise', go: function () {
          bot(cfg.services.map(function (s) { return '• ' + s.name + ' – ' + price(s.price) + ' (' + s.duration + ' Min.)'; }).join('\n') || 'Keine Angaben.');
          menu();
        } },
        { label: '📍 Adresse & Kontakt', go: function () {
          bot([cfg.address, cfg.phone ? 'Tel. ' + cfg.phone : ''].filter(Boolean).join('\n') || 'Keine Angaben.');
          menu();
        } }
      ]);
    }

    function start() {
      started = true;
      bot(cfg.greeting);
      blitz();
      menu();
    }

    // Kurzfristig frei gewordene Termine ganz oben anbieten
    function blitz() {
      var list = cfg.blitz || [];
      if (!list.length) return;
      bot(list.length === 1 ? '⚡ Gerade frei geworden:' : '⚡ Kurzfristig frei:');
      choices(list.map(function (b) {
        var sub = el('small');
        if (b.price !== null && b.blitzPrice !== null && b.blitzPrice < b.price) {
          sub.appendChild(document.createTextNode(price(b.blitzPrice) + ' statt '));
          sub.appendChild(el('s', { text: price(b.price) }));
        } else sub.appendChild(document.createTextNode(b.duration + ' Min. · ' + price(b.price)));
        if (b.extra) sub.appendChild(document.createTextNode(' · ' + b.extra));
        return { cls: 'blitz', label: b.day + ' ' + b.start + ' · ' + b.name, sub: sub, go: function () {
          state = { service: { id: b.service, name: b.name }, day: { date: b.date, label: b.label }, time: b.start, blitz: b };
          askDetails();
        } };
      }));
    }

    function chooseService() {
      if (!cfg.services.length) { bot('Aktuell sind keine Leistungen online buchbar.' + (cfg.phone ? ' Bitte rufen Sie an: ' + cfg.phone : '')); return menu(); }
      bot('Welche Leistung möchten Sie buchen?');
      choices(cfg.services.map(function (s) {
        return { label: s.name, sub: s.duration + ' Min. · ' + price(s.price), go: function () { state.service = s; state.blitz = null; chooseDay(); } };
      }));
    }

    function chooseDay() {
      var done = typing();
      getJson(API + '/tage?service=' + state.service.id).then(function (d) {
        done();
        if (!d.days.length) {
          bot('Leider sind in den nächsten Wochen keine Termine frei.' + (cfg.phone ? ' Rufen Sie uns gerne an: ' + cfg.phone : ''));
          if (cfg.waitlist) return choices([waitChoice('🔔 Auf die Warteliste setzen'), { label: 'Zum Menü', silent: true, go: menu }]);
          return menu();
        }
        bot('An welchem Tag passt es Ihnen?');
        var show = function (from) {
          var list = d.days.slice(from, from + 8).map(function (day) {
            return { label: day.label, sub: day.free + ' frei', go: function () { state.day = day; chooseTime(); } };
          });
          if (d.days.length > from + 8) list.push({ label: 'Weitere Tage →', silent: true, go: function () { show(from + 8); } });
          if (cfg.waitlist && from === 0) list.push(waitChoice('🔔 Früherer Termin? Warteliste'));
          choices(list);
        };
        show(0);
      }).catch(function (e) { done(); bot(e.message || 'Verbindungsfehler. Bitte später erneut versuchen.'); });
    }

    function chooseTime() {
      var done = typing();
      getJson(API + '/slots?service=' + state.service.id + '&date=' + state.day.date).then(function (d) {
        done();
        if (!d.slots.length) { bot('Dieser Tag ist inzwischen ausgebucht.'); return chooseDay(); }
        bot('Freie Uhrzeiten am ' + d.label + ':');
        var list = d.slots.map(function (t) { return { label: t, go: function () { state.time = t; askDetails(); } }; });
        choices(list, true);
        choices([{ label: '← Anderer Tag', silent: true, go: chooseDay }].concat(cfg.waitlist ? [waitChoice('🔔 Zeit passt nicht? Warteliste')] : []));
      }).catch(function (e) { done(); bot(e.message || 'Verbindungsfehler.'); });
    }

    // Kontaktformular – fuer Buchung und Warteliste gleich
    function contactForm(opts) {
      var name = el('input', { name: 'name', required: 'required', autocomplete: 'name', placeholder: 'Vor- und Nachname', maxlength: '100' });
      var phone = el('input', { name: 'tel', type: 'tel', required: 'required', autocomplete: 'tel', placeholder: 'Telefonnummer', maxlength: '40' });
      var email = el('input', { name: 'email', type: 'email', autocomplete: 'email', placeholder: opts.mailHint, maxlength: '150' });
      var note = opts.note ? el('textarea', { name: 'note', rows: '2', placeholder: 'Anmerkung (optional)', maxlength: '500' }) : null;
      var hp = el('input', { name: 'website', tabindex: '-1', autocomplete: 'off', class: 'hp', 'aria-hidden': 'true' });
      var consent = el('input', { type: 'checkbox', required: 'required' });
      var err = el('div', { class: 'err', role: 'alert' });
      var submit = el('button', { class: 'primary', type: 'submit', text: opts.button });
      var form = el('form', { class: 'book' }, (opts.fields || []).concat([
        name, phone, email, note, hp,
        el('label', { class: 'consent' }, [consent, el('span', null, [opts.consent + ' ', el('a', { href: cfg.privacyUrl, target: '_blank', rel: 'noopener', text: 'Datenschutz' })])]),
        err, submit
      ]));
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        err.textContent = '';
        submit.disabled = true;
        submit.textContent = 'Einen Moment …';
        opts.send({ customer_name: name.value, customer_phone: phone.value, customer_email: email.value, note: note ? note.value : '', consent: consent.checked, website: hp.value, source: SOURCE })
          .then(function (d) { form.remove(); opts.done(d, email.value); })
          .catch(function (e) {
            submit.disabled = false;
            submit.textContent = opts.button;
            err.textContent = e.message || 'Das hat leider nicht geklappt.';
            if (opts.fail) opts.fail(e, form);
          });
      });
      msgs.appendChild(form);
      scroll();
      setTimeout(function () { name.focus({ preventScroll: true }); }, 50);
    }

    function askDetails() {
      bot('Fast geschafft! ' + state.service.name + ' am ' + state.day.label + ' um ' + state.time + ' Uhr.\nBitte noch Ihre Kontaktdaten:');
      contactForm({
        note: true,
        button: 'Verbindlich buchen',
        mailHint: 'E-Mail (für Bestätigung & Erinnerung)',
        consent: 'Ich bin einverstanden, dass meine Angaben zur Terminbuchung verarbeitet werden.',
        send: function (data) {
          data.service_id = state.service.id;
          data.date = state.day.date;
          data.start = state.time;
          if (state.blitz) data.gap_id = state.blitz.gap;
          return postJson(API + (state.blitz ? '/blitz' : '/buchen'), data);
        },
        done: function (d, mail) {
          var b = d.booking;
          var ok = bot('', 'ok');
          ok.appendChild(document.createTextNode('✅ Ihr Termin ist gebucht!\n' + b.service + '\n' + b.label + ', ' + b.start + '–' + b.end + ' Uhr\n\n' + (mail ? 'Eine Bestätigung kommt per E-Mail. ' : '') + 'Falls etwas dazwischenkommt: '));
          ok.appendChild(el('a', { href: b.cancelUrl, target: '_blank', rel: 'noopener', text: 'Termin stornieren' }));
          if (d.combo && d.combo.length) combo(d.combo);
          else bot('Vielen Dank und bis bald! 😊');
          state = { service: null, day: null, time: null, blitz: null };
        },
        fail: function (e, form) {
          if (e.status !== 409 || !/nicht mehr frei|schon vergeben/.test(e.message)) return;
          form.remove();
          bot(e.message);
          if (state.blitz) { cfg.blitz = []; state.blitz = null; menu(); } else chooseTime();
        }
      });
    }

    // Passende Termine in der Naehe (nur Betriebe, die im Netzwerk mitmachen)
    function combo(list) {
      bot(list[0].kind === 'waehrend' ? 'Sie haben währenddessen Zeit? In der Nähe ist frei:' : 'Gleich danach noch etwas erledigen? In der Nähe ist frei:');
      choices(list.map(function (c) {
        return { silent: true, label: c.start + ' · ' + c.service, sub: c.shop + ' · ' + c.walk + ' Min. zu Fuß · ' + price(c.price), go: function () { window.open(c.url, '_blank', 'noopener'); } };
      }));
      bot('Vielen Dank und bis bald! 😊');
    }

    // ---------- Warteliste ----------
    function waitChoice(label) { return { label: label, go: askWaitlist }; }
    function select(label, options) {
      var s = el('select', { 'aria-label': label }, options.map(function (o) { return el('option', { value: o[0], text: o[1] }); }));
      return { node: el('label', null, [label, s]), input: s };
    }
    function askWaitlist() {
      bot('Gerne! Wird ein passender Termin für „' + state.service.name + '“ frei, bekommen Sie sofort eine Nachricht mit einem Link. Ein Klick – und er gehört Ihnen.');
      var days = select('Zeitraum', [['3', 'nächste 3 Tage'], ['7', 'nächste 7 Tage'], ['14', 'nächste 2 Wochen'], ['30', 'nächster Monat']]);
      var time = select('Uhrzeit', [['egal', 'egal, wann'], ['vormittag', 'vormittags'], ['nachmittag', 'nachmittags'], ['abend', 'abends ab 17 Uhr']]);
      days.input.value = '14';
      contactForm({
        fields: [el('div', { class: 'two' }, [days.node, time.node])],
        button: 'Auf die Warteliste',
        mailHint: 'E-Mail (dann sind Sie am schnellsten)',
        consent: 'Ich möchte benachrichtigt werden, wenn ein Termin frei wird, und bin mit der Verarbeitung meiner Angaben dafür einverstanden. Austragen geht jederzeit.',
        send: function (data) {
          data.service_id = state.service.id;
          data.days = days.input.value;
          data.daytime = time.input.value;
          return postJson(API + '/warteliste', data);
        },
        done: function (d) {
          bot('🔔 Sie stehen auf der Warteliste!\n' + d.service + '\n' + d.range + '\n\n' + (d.mail ? 'Bitte behalten Sie Ihr E-Mail-Postfach im Auge – wer zuerst zusagt, bekommt den Termin.' : 'Wir melden uns telefonisch oder per WhatsApp, sobald etwas frei wird.'));
          choices([{ label: '📅 Trotzdem schon einen Termin buchen', silent: true, go: chooseDay }]);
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
      postJson(API + '/frage', { question: q }).then(function (d) {
        done();
        bot(d.answer);
        choices([{ label: '📅 Termin buchen', go: chooseService }]);
      }).catch(function (e) { done(); bot(e.message || 'Das hat leider nicht geklappt.'); });
    });

    if (INLINE) start();
  }

  function inactive(cfg) {
    if (!INLINE) return; // Chat-Blase einfach nicht anzeigen
    var target = document.querySelector(INLINE);
    if (!target) return;
    target.textContent = 'Die Online-Buchung ist derzeit nicht verfügbar.' + (cfg && cfg.phone ? ' Bitte telefonisch: ' + cfg.phone : '');
  }

  function init() {
    getJson(API + '/config').then(function (cfg) {
      if (!cfg.active) return inactive(cfg);
      mount(cfg);
    }).catch(function () { inactive(null); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
