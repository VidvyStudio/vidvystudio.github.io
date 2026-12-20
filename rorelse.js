/* Sparsam rörelse på startsidan: startbilden, in-toningar i tur och ordning,
   priser som räknas upp och en linje genom processen.
   Allt hoppas över om besökaren har valt minskad rörelse i sitt system. */
(function () {
    var root = document.documentElement;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
    requestAnimationFrame(loop);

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
            if (performance.now() - start >= settle) drawHero(now);
            if (bar) {
                var max = document.documentElement.scrollHeight - window.innerHeight;
                bar.style.transform = 'scaleX(' + (max > 0 ? window.scrollY / max : 0).toFixed(4) + ')';
            }
            if (nav) nav.classList.toggle('is-scrolled', window.scrollY > 40);
        });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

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
            var price = el.querySelector && el.querySelector('.price');
            if (price) setTimeout(function () { countUp(price); }, delay + 150);
        });
    }, { threshold: 0.12, rootMargin: '0px 0px -60px 0px' });

    document.querySelectorAll('.fade-in').forEach(function (el) { io.observe(el); });
})();
