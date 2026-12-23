/* Rörelse på startsidan: namnet som krymper in i menyn, startbilden, in-toningar
   i tur och ordning, priser som räknas upp och en linje genom processen.
   Rutorna med film och före/efter-reglaget fungerar alltid; resten hoppas över
   om besökaren har valt minskad rörelse i sitt system. */
(function () {
    var root = document.documentElement;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    var clamp = function (v) { return Math.max(0, Math.min(1, v)); };

    /* ---------- Var jag filmar: rutorna spelar film när man pekar på dem ---------- */
    var kanPeka = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    var rutor = document.querySelectorAll('.ruta');
    function spela(ruta, pa) {
        var v = ruta.querySelector('video');
        if (!v) return;
        if (pa) {
            if (v.preload !== 'auto') { v.preload = 'auto'; v.load(); }
            ruta.classList.add('spelar');
            var lofte = v.play();
            if (lofte && lofte.catch) lofte.catch(function () {});
        } else {
            ruta.classList.remove('spelar');
            v.pause();
        }
    }
    rutor.forEach(function (ruta) {
        if (kanPeka) {
            ruta.addEventListener('mouseenter', function () { spela(ruta, true); });
            ruta.addEventListener('mouseleave', function () { spela(ruta, false); });
        }
    });
    // Telefoner och surfplattor kan inte peka: där spelar rutan när den syns ordentligt
    if (!kanPeka && !reduce && 'IntersectionObserver' in window) {
        var rutObs = new IntersectionObserver(function (entries) {
            entries.forEach(function (e) { spela(e.target, e.intersectionRatio >= 0.6); });
        }, { threshold: [0, 0.6] });
        rutor.forEach(function (ruta) { rutObs.observe(ruta); });
    }

    /* ---------- Efterarbete: dra linjen mellan originalet och den färdiga bilden ---------- */
    var fe = document.querySelector('.fore-efter');
    var feSvep = null;
    if (fe) {
        var reglage = fe.querySelector('.fe-reglage');
        var satt = function (x) {
            x = clamp(x);
            fe.style.setProperty('--x', (x * 100).toFixed(2) + '%');
            if (reglage) reglage.value = Math.round(x * 100);
        };
        var franPekare = function (e) {
            var r = fe.getBoundingClientRect();
            satt((e.clientX - r.left) / r.width);
        };
        var drar = false;
        fe.addEventListener('pointerdown', function (e) {
            drar = true;
            if (feSvep) feSvep.stopp();
            franPekare(e);
            if (fe.setPointerCapture) { try { fe.setPointerCapture(e.pointerId); } catch (err) {} }
        });
        fe.addEventListener('pointermove', function (e) { if (drar) franPekare(e); });
        fe.addEventListener('pointerup', function () { drar = false; });
        fe.addEventListener('pointercancel', function () { drar = false; });
        if (reglage) {
            reglage.addEventListener('input', function () {
                if (feSvep) feSvep.stopp();
                satt(reglage.value / 100);
            });
        }
        feSvep = {
            stoppad: false,
            stopp: function () { this.stoppad = true; },
            // Linjen glider en gång åt vardera hållet när bilden syns, så att man ser att den går att dra
            kor: function () {
                var self = this;
                var t0 = performance.now();
                var dur = 2200;
                (function steg(now) {
                    if (self.stoppad) return;
                    var t = Math.min(1, (now - t0) / dur);
                    satt(0.5 + Math.sin(t * Math.PI * 2) * 0.16 * (1 - t * 0.35));
                    if (t < 1) requestAnimationFrame(steg); else satt(0.5);
                })(t0);
            }
        };
    }

    // Utan rörelse: visa allt direkt, precis som förut
    if (reduce || !('IntersectionObserver' in window)) {
        root.classList.remove('rorelse');
        document.querySelectorAll('.fade-in').forEach(function (el) { el.classList.add('visible'); });
        return;
    }

    root.classList.add('rorelse');
    window.vidvyRorelse = true;

    var ease = function (t) { return 1 - Math.pow(1 - t, 3); };

    /* ---------- Startbilden: bilden glider på plats och följer scrollen lite långsammare ---------- */
    var heroBox = document.querySelector('.hero-image');
    var heroMedia = heroBox ? heroBox.querySelectorAll('img, video') : [];
    var start = performance.now();
    var settle = 2600;      // ms tills inzoomningen har landat
    var scaleFrom = 1.16;
    var scaleRest = 1.08;   // lite marginal så att parallaxen aldrig visar kanten
    var ticking = false;

    function drawHero(now) {
        if (!heroBox) return;
        var t = Math.min(1, (now - start) / settle);
        var s = scaleFrom + (scaleRest - scaleFrom) * ease(t);
        var h = heroBox.offsetHeight || 1;
        var y = Math.min(window.scrollY, h);
        var shift = (y / h) * h * 0.035;   // högst 3,5 % av höjden
        var tf = 'translate3d(0,' + shift.toFixed(1) + 'px,0) scale(' + s.toFixed(4) + ')';
        for (var i = 0; i < heroMedia.length; i++) heroMedia[i].style.transform = tf;
        return t < 1;
    }

    function loop(now) {
        if (drawHero(now)) requestAnimationFrame(loop);
    }
    var heroIgang = false;
    function startaHero() {
        if (heroIgang) return;
        heroIgang = true;
        root.classList.add('hero-igang');
        start = performance.now();
        requestAnimationFrame(loop);
    }

    /* ---------- Stort namn som krymper in i menyns logga när man scrollar ---------- */
    var namnSek = document.querySelector('.namn-sektion');
    var namn = namnSek ? namnSek.querySelector('.stort-namn') : null;
    var navEl = document.querySelector('nav');
    var navLogo = navEl ? navEl.querySelector('.logo') : null;
    var heroSek = document.querySelector('.hero');
    var ritaNamn = function () {};
    if (namn && navLogo && heroSek) {
        root.classList.add('har-namn');
        var namnUnder = namnSek.querySelector('.namn-under');
        ritaNamn = function () {
            var vh = window.innerHeight;
            var span = Math.max(1, namnSek.offsetHeight - vh);
            var t = ease(clamp(window.scrollY / (span * 0.85)));
            var lr = navLogo.getBoundingClientRect();
            var nw = namn.offsetWidth, nh = namn.offsetHeight;
            var s1 = lr.height / nh * 1.05;
            var x0 = (window.innerWidth - nw) / 2, y0 = (vh - nh) / 2;
            var x1 = lr.left, y1 = lr.top - nh * s1 * 0.04;
            var sk = 1 + (s1 - 1) * t;
            namn.style.position = t >= 1 ? 'fixed' : 'absolute';
            namn.style.zIndex = '1001';
            namn.style.transform = 'translate(' + (x0 + (x1 - x0) * t).toFixed(1) + 'px,' + (y0 + (y1 - y0) * t).toFixed(1) + 'px) scale(' + sk.toFixed(4) + ')';
            namn.classList.add('klar');
            if (namnUnder) namnUnder.style.opacity = (1 - clamp(t * 3)).toFixed(3);
            navEl.classList.toggle('syns', t > 0.6);
        };
        var namnRitas = false;
        window.addEventListener('scroll', function () {
            if (namnRitas) return;
            namnRitas = true;
            requestAnimationFrame(function () { namnRitas = false; ritaNamn(); });
        }, { passive: true });
        window.addEventListener('resize', ritaNamn);
        navEl.addEventListener('transitionend', ritaNamn);
        (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(ritaNamn);
        ritaNamn();
        // Startbilden börjar när den kommer in i bild
        var heroObs = new IntersectionObserver(function (entries) {
            if (entries.some(function (e) { return e.isIntersecting; })) { startaHero(); heroObs.disconnect(); }
        }, { threshold: 0.25 });
        heroObs.observe(heroSek);
    } else {
        startaHero();
    }

    /* ---------- Tunn grön linje i menyn som visar hur långt ner man har scrollat ---------- */
    var nav = document.querySelector('nav');
    var bar = null;
    if (nav) {
        bar = document.createElement('div');
        bar.className = 'scroll-linje';
        bar.setAttribute('aria-hidden', 'true');
        nav.appendChild(bar);
    }

    function onScroll() {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(function (now) {
            ticking = false;
            if (heroIgang && performance.now() - start >= settle) drawHero(now);
            if (bar) {
                var max = document.documentElement.scrollHeight - window.innerHeight;
                bar.style.transform = 'scaleX(' + (max > 0 ? window.scrollY / max : 0).toFixed(4) + ')';
            }
            if (nav) nav.classList.toggle('is-scrolled', window.scrollY > 40);
        });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();


    /* ---------- "Från ovan": in genom O:et när man scrollar ---------- */
    var flyg = document.querySelector('.flyg');
    if (flyg) {
        var fSvg = flyg.querySelector('.flyg-mask');
        var fText = flyg.querySelector('.flyg-ord');
        var fBild = flyg.querySelector('.flyg-bild');
        var fUnder = flyg.querySelector('.flyg-under');
        var origin = null;
        var maxScale = 90;

        function measure() {
            fSvg.style.transform = 'none';
            // Mät O:et på en osynlig kopia, text inuti en mask mäts inte alltid
            var probe = fText.cloneNode(true);
            probe.setAttribute('fill-opacity', '0');
            fSvg.appendChild(probe);
            var idx = probe.textContent.indexOf('O');
            var box = probe.getExtentOfChar(idx);
            fSvg.removeChild(probe);
            var pt = fSvg.createSVGPoint();
            pt.x = box.x + box.width * 0.12;   // i O:ets vänstra kant, där filmen syns
            pt.y = box.y + box.height * 0.53;
            var scr = pt.matrixTransform(fSvg.getScreenCTM());
            var r = fSvg.getBoundingClientRect();
            origin = (scr.x - r.left) + 'px ' + (scr.y - r.top) + 'px';
            fSvg.style.transformOrigin = origin;
        }

        function drawFlyg() {
            if (!origin) return;
            var r = flyg.getBoundingClientRect();
            var span = flyg.offsetHeight - window.innerHeight;
            var p = Math.max(0, Math.min(1, -r.top / (span || 1)));
            var t = Math.max(0, Math.min(1, (p - 0.08) / 0.72));
            var s = Math.exp(Math.pow(t, 2.2) * Math.log(maxScale));
            fSvg.style.transform = 'scale(' + s.toFixed(3) + ')';
            fSvg.style.opacity = t >= 0.97 ? '0' : '1';
            fUnder.style.opacity = Math.max(0, 1 - t * 6).toFixed(3);
            fBild.style.transform = 'scale(' + (1.18 - 0.18 * ease(t)).toFixed(4) + ')';
        }

        var fontReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
        fontReady.then(function () { measure(); drawFlyg(); });
        window.addEventListener('resize', function () { measure(); drawFlyg(); });
        window.addEventListener('scroll', function () { requestAnimationFrame(drawFlyg); }, { passive: true });
    }

    /* ---------- In-toningar: det som kommer in samtidigt tonar in i tur och ordning ---------- */
    document.querySelectorAll('.portfolio-item').forEach(function (el) { el.classList.add('fade-in', 'r-bild'); });
    document.querySelectorAll('.showreel').forEach(function (el) { el.classList.add('r-bild'); });
    var steps = document.querySelector('.process-steps');
    if (steps) {
        steps.querySelectorAll('.process-step').forEach(function (el) { el.classList.remove('fade-in'); });
        steps.classList.add('fade-in', 'r-linje');
    }

    function countUp(priceEl) {
        if (priceEl.dataset.raknad) return;
        priceEl.dataset.raknad = '1';
        var node = null;
        for (var i = 0; i < priceEl.childNodes.length; i++) {
            var n = priceEl.childNodes[i];
            if (n.nodeType === 3 && /\d/.test(n.nodeValue)) { node = n; break; }
        }
        if (!node) return;
        var text = node.nodeValue;
        var m = text.match(/(\d[\d\s\u00a0]*\d|\d)/);
        if (!m) return;
        var target = parseInt(m[1].replace(/[\s\u00a0]/g, ''), 10);
        var before = text.slice(0, m.index);
        var after = text.slice(m.index + m[1].length);
        var span = document.createElement('span');
        span.className = 'pris-tal';
        span.textContent = m[1];
        node.nodeValue = before;
        priceEl.insertBefore(document.createTextNode(after), node.nextSibling);
        priceEl.insertBefore(span, node.nextSibling);
        // Lås bredden så att texten bredvid inte hoppar medan siffrorna räknas
        span.style.minWidth = span.getBoundingClientRect().width + 'px';
        var t0 = performance.now();
        var dur = 1100;
        function fmt(v) { return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0'); }
        function step(now) {
            var t = Math.min(1, (now - t0) / dur);
            var v = Math.round(target * ease(t) / (target >= 1000 ? 50 : 10)) * (target >= 1000 ? 50 : 10);
            span.textContent = fmt(t < 1 ? v : target);
            if (t < 1) requestAnimationFrame(step);
        }
        span.textContent = fmt(0);
        requestAnimationFrame(step);
    }

    var io = new IntersectionObserver(function (entries) {
        var incoming = entries.filter(function (e) { return e.isIntersecting; }).map(function (e) { return e.target; });
        incoming.sort(function (a, b) {
            var ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
            return (ra.top - rb.top) || (ra.left - rb.left);
        });
        incoming.forEach(function (el, i) {
            var delay = Math.min(i, 6) * 90;
            el.style.setProperty('--d', delay + 'ms');
            el.classList.add('visible');
            io.unobserve(el);
            if (el === fe && feSvep) setTimeout(function () { feSvep.kor(); }, 700);
            var price = el.querySelector && el.querySelector('.price');
            if (price) setTimeout(function () { countUp(price); }, delay + 150);
        });
    }, { threshold: 0.12, rootMargin: '0px 0px -60px 0px' });

    document.querySelectorAll('.fade-in').forEach(function (el) { io.observe(el); });
})();
