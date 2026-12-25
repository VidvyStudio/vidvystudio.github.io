// Kommentarer direkt på 3D-modellen på leveranssidorna (status "modell").
// Kunden trycker på huset, skriver vad som ska ändras och skickar allt på en gång.
// Mejlet innehåller texterna och en länk (#k=...) som visar punkterna på modellen.
// Kommentarer som inte är skickade sparas bara i kundens egen webbläsare.
(function () {
    'use strict';

    var wrap = document.getElementById('model-viewer');
    var ruta = document.getElementById('kommentarer');
    if (!wrap || !ruta) return;

    var MAX_ANTAL = 20;
    var MAX_LANKTEXT = 80; // längre texter kortas i länken, hela texten står i mejlet
    var LAGER = 'vidvy-kommentarer:' + location.pathname;

    var pins = wrap.querySelector('.model-pins');
    var editor = wrap.querySelector('.model-editor');
    var falt = editor.querySelector('textarea');
    var editorRubrik = editor.querySelector('label');
    var taBort = editor.querySelector('[data-gor="ta-bort"]');
    var intro = ruta.querySelector('.kom-intro');
    var lista = ruta.querySelector('.kom-lista');
    var knappar = ruta.querySelector('.kom-knappar');
    var helaKnapp = ruta.querySelector('[data-gor="hela"]');
    var skicka = ruta.querySelector('[data-gor="skicka"]');
    var status = ruta.querySelector('.kom-status');

    // En kommentar: {t: text, p: [x, y, z], n: [x, y, z]}. p och n (ytans riktning)
    // är i modellens eget koordinatsystem och saknas när den gäller hela modellen.
    var kommentarer = [];
    var visning = null; // satt när modellen är redo
    var oppen = -1;     // kommentaren som redigeras, kommentarer.length = ny
    var utkast = null;
    var placera = false; // skrivrutan ska flyttas så att den inte täcker punkten
    var last = false;   // true när sidan bara visar kommentarer

    function koda(lista) {
        var kort = lista.map(function (k) {
            var t = Array.from(k.t);
            var o = { t: t.length > MAX_LANKTEXT ? t.slice(0, MAX_LANKTEXT - 1).join('') + '…' : k.t };
            if (k.p) { o.p = k.p; o.n = k.n; }
            return o;
        });
        var bytes = new TextEncoder().encode(JSON.stringify(kort)), s = '';
        bytes.forEach(function (b) { s += String.fromCharCode(b); });
        return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function avkoda(s) {
        var bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
        var u = Uint8Array.from(bin, function (c) { return c.charCodeAt(0); });
        return rensa(JSON.parse(new TextDecoder().decode(u)));
    }

    function trippel(a) {
        return Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
    }

    function rensa(a) {
        return (Array.isArray(a) ? a : []).filter(function (k) {
            return k && typeof k.t === 'string' && k.t.trim();
        }).slice(0, MAX_ANTAL).map(function (k) {
            return trippel(k.p) && trippel(k.n) ? { t: k.t, p: k.p, n: k.n } : { t: k.t };
        });
    }

    function spara() {
        try {
            if (kommentarer.length) localStorage.setItem(LAGER, JSON.stringify(kommentarer));
            else localStorage.removeItem(LAGER);
        } catch (e) { /* privat läge: kommentarerna finns kvar tills sidan stängs */ }
    }

    var iLank = /[#&]k=([\w-]+)/.exec(location.hash);
    if (iLank) {
        try { kommentarer = avkoda(iLank[1]); } catch (e) { /* trasig länk */ }
        last = kommentarer.length > 0;
    }
    if (!last) {
        try { kommentarer = rensa(JSON.parse(localStorage.getItem(LAGER))); } catch (e) { /* inget sparat */ }
    }

    // ---- Lista och punkter ----

    function rita() {
        lista.textContent = '';
        pins.textContent = '';
        kommentarer.forEach(function (k, i) {
            var li = document.createElement('li');
            var b = document.createElement('button');
            b.type = 'button';
            var nr = document.createElement('span');
            nr.className = 'kom-nr';
            nr.textContent = i + 1;
            var text = document.createElement('span');
            text.className = 'kom-text';
            text.textContent = k.t;
            if (!k.p) {
                var hela = document.createElement('small');
                hela.textContent = 'Hela modellen';
                text.prepend(hela);
            }
            b.append(nr, text);
            b.addEventListener('click', function () { valj(i); });
            li.append(b);
            lista.append(li);
            if (k.p) pins.append(nyPunkt(i, k));
        });
        if (utkast && utkast.p) pins.append(nyPunkt(kommentarer.length, utkast));
        lista.hidden = !kommentarer.length;
        knappar.hidden = last;
        helaKnapp.disabled = kommentarer.length >= MAX_ANTAL;
        skicka.hidden = !kommentarer.length;
        skicka.textContent = kommentarer.length === 1
            ? 'Skicka kommentaren' : 'Skicka ' + kommentarer.length + ' kommentarer';
    }

    function nyPunkt(i, k) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'model-pin' + (i === oppen ? ' is-open' : '');
        b.textContent = i + 1;
        b.setAttribute('aria-label', 'Kommentar ' + (i + 1) + (k.t ? ': ' + k.t : ''));
        b.addEventListener('click', function () { if (i < kommentarer.length) valj(i); });
        b.vidvy = k;
        return b;
    }

    function valj(i) {
        var k = kommentarer[i];
        if (k.p && visning) visning.vandTill(k);
        if (last) {
            oppen = i;
            rita();
            if (k.p) wrap.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } else {
            oppna(i);
        }
    }

    // ---- Skrivrutan ----

    function oppna(i, punkt) {
        utkast = i === kommentarer.length ? (punkt || {}) : null;
        oppen = i;
        var k = utkast || kommentarer[i];
        editorRubrik.textContent = k.p ? 'Vad ska ändras här?' : 'Vad ska ändras på modellen?';
        falt.value = k.t || '';
        taBort.hidden = !!utkast;
        editor.hidden = false;
        editor.classList.remove('is-top');
        placera = !!k.p;
        wrap.classList.add('is-editing');
        status.textContent = '';
        rita();
        falt.focus();
    }

    function stang() {
        oppen = -1;
        utkast = null;
        editor.hidden = true;
        wrap.classList.remove('is-editing');
        rita();
    }

    function sparaText() {
        var t = falt.value.trim();
        if (!t) { falt.focus(); return false; }
        if (utkast) {
            utkast.t = t;
            kommentarer.push(utkast);
        } else {
            kommentarer[oppen].t = t;
        }
        spara();
        stang();
        return true;
    }

    editor.addEventListener('submit', function (e) { e.preventDefault(); sparaText(); });
    editor.querySelector('[data-gor="avbryt"]').addEventListener('click', stang);
    taBort.addEventListener('click', function () {
        kommentarer.splice(oppen, 1);
        spara();
        stang();
    });
    falt.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') stang();
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sparaText(); }
    });
    helaKnapp.addEventListener('click', function () {
        if (!editor.hidden && falt.value.trim()) sparaText();
        if (kommentarer.length < MAX_ANTAL) oppna(kommentarer.length);
    });

    // ---- Skicka ----

    skicka.addEventListener('click', function () {
        // Text som står kvar i rutan ska med
        if (!editor.hidden) {
            if (falt.value.trim()) sparaText();
            else stang();
        }
        var text = kommentarer.map(function (k, i) {
            return (i + 1) + '. ' + (k.p ? '' : '(hela modellen) ') + k.t;
        }).join('\n\n');
        var data = new FormData();
        data.append('access_key', ruta.dataset.nyckel);
        data.append('subject', ruta.dataset.amne);
        data.append('from_name', 'Vidvy Studio hemsida');
        data.append('message', text);
        data.append('visa_punkterna', location.origin + location.pathname + '#k=' + koda(kommentarer));
        skicka.disabled = helaKnapp.disabled = true;
        status.textContent = 'Skickar...';
        fetch('https://api.web3forms.com/submit', {
            method: 'POST', headers: { 'Accept': 'application/json' }, body: data
        }).then(function (r) { return r.json(); }).then(function (svar) {
            if (!svar.success) throw new Error(svar.message);
            last = true;
            try { localStorage.removeItem(LAGER); } catch (e) { /* inget sparat */ }
            stang();
            intro.hidden = true;
            wrap.classList.add('is-last');
            status.textContent = 'Tack! Jag har fått dina kommentarer och hör av mig när modellen är ändrad.';
        }).catch(function () {
            status.textContent = 'Det gick inte att skicka. Försök igen, eller ';
            var a = document.createElement('a');
            a.href = 'mailto:kontakt@vidvystudio.se?subject=' + encodeURIComponent(ruta.dataset.amne) +
                '&body=' + encodeURIComponent(text);
            a.textContent = 'skicka dem som mejl';
            status.append(a, '.');
        }).then(function () {
            skicka.disabled = false;
            helaKnapp.disabled = kommentarer.length >= MAX_ANTAL;
        });
    });

    // ---- Modellen ----

    wrap.addEventListener('modell-klar', function (e) {
        var v = e.detail.vy, controls = e.detail.controls, T = v.T;
        var canvas = v.renderer.domElement;
        var ray = new T.Raycaster(), pos = new T.Vector3(), norm = new T.Vector3();
        var ner = null, resa = null;

        function traff(x, y) {
            var r = canvas.getBoundingClientRect();
            ray.setFromCamera(new T.Vector2(
                (x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2), v.camera);
            return ray.intersectObjects(v.holder.children, false)[0];
        }

        // Ett tryck utan att dra lägger en punkt
        canvas.addEventListener('pointerdown', function (ev) {
            resa = null;
            ner = ev.isPrimary && ev.button === 0 ? { x: ev.clientX, y: ev.clientY, t: ev.timeStamp } : null;
        });
        canvas.addEventListener('pointercancel', function () { ner = null; });
        canvas.addEventListener('pointerup', function (ev) {
            var d = ner;
            if (!d || !ev.isPrimary || last) return;
            ner = null;
            if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 8 || ev.timeStamp - d.t > 600) return;
            var h = traff(ev.clientX, ev.clientY);
            if (!h) return;
            // Skriver kunden redan på en kommentar sparas den först
            if (!editor.hidden && falt.value.trim()) sparaText();
            if (kommentarer.length >= MAX_ANTAL) {
                stang();
                status.textContent = 'Du kan skicka ' + MAX_ANTAL + ' kommentarer åt gången.';
                return;
            }
            var p = v.holder.worldToLocal(h.point.clone());
            oppna(kommentarer.length, {
                p: p.toArray().map(function (n) { return Math.round(n * 10) / 10; }),
                n: h.face.normal.toArray().map(function (n) { return Math.round(n * 100) / 100; })
            });
        });

        function vandTill(k) {
            controls.autoRotate = false;
            var n = norm.fromArray(k.n).transformDirection(v.holder.matrixWorld);
            var nu = new T.Spherical().setFromVector3(v.camera.position.clone().sub(controls.target));
            var phi = Math.min(1.25, Math.max(0.6, Math.acos(Math.min(1, Math.max(-1, n.y)))));
            // På plana tak räcker det att titta uppifrån, från samma håll som nu
            var theta = Math.hypot(n.x, n.z) > 0.2 ? Math.atan2(n.x, n.z) : nu.theta;
            var dt = Math.atan2(Math.sin(theta - nu.theta), Math.cos(theta - nu.theta));
            resa = { fran: nu, dphi: phi - nu.phi, dt: dt, start: performance.now() };
        }

        e.detail.varjeBild(function () {
            if (resa) {
                var u = Math.min(1, (performance.now() - resa.start) / 600), s = u * u * (3 - 2 * u);
                v.camera.position.setFromSphericalCoords(
                    resa.fran.radius, resa.fran.phi + resa.dphi * s, resa.fran.theta + resa.dt * s
                ).add(controls.target);
                v.camera.lookAt(controls.target);
                if (u === 1) resa = null;
            }
            v.camera.updateMatrixWorld();
            var w = wrap.clientWidth, h = wrap.clientHeight;
            Array.prototype.forEach.call(pins.children, function (el) {
                pos.fromArray(el.vidvy.p).applyMatrix4(v.holder.matrixWorld);
                norm.fromArray(el.vidvy.n).transformDirection(v.holder.matrixWorld);
                // Punkter på husets baksida tonas ner
                el.classList.toggle('is-behind', norm.dot(v.camera.position.clone().sub(pos)) < 0);
                pos.project(v.camera);
                if (placera && !resa && el.classList.contains('is-open')) {
                    editor.classList.toggle('is-top', pos.y < 0);
                    placera = false;
                }
                el.style.transform = 'translate(' + ((pos.x + 1) / 2 * w).toFixed(1) + 'px,' +
                    ((1 - pos.y) / 2 * h).toFixed(1) + 'px) translate(-50%,-50%)';
            });
        });

        visning = { vandTill: vandTill };
        rita();
        if (last) {
            var forsta = kommentarer.findIndex(function (k) { return k.p; });
            if (forsta >= 0) { oppen = forsta; rita(); vandTill(kommentarer[forsta]); }
        }
    });

    if (last) {
        intro.textContent = 'Tryck på en kommentar så vrids modellen till rätt ställe.';
        wrap.classList.add('is-last');
    }
    rita();
})();
