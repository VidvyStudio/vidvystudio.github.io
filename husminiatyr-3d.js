// 3D-visning av exempelmodellen på husminiatyrsidan och av kundens modell på
// leveranssidorna (leverans/_verktyg/ny_leverans.py, status "modell").
// three.js laddas först när besökaren klickar, så sidan blir inte tyngre för andra.
// På leveranssidorna ligger modellen i sidan (#modell-data) och startar direkt.
(function () {
    'use strict';

    function b64(s) {
        var bin = atob(s), u = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        return u.buffer;
    }

    // Kameraposition från vinklar i modellens eget koordinatsystem (z uppåt):
    // az = vinkel runt modellen, el = höjd över sockeln, båda i grader.
    function viewPos(T, az, el, dist, center) {
        var a = az * Math.PI / 180, e = el * Math.PI / 180;
        return new T.Vector3(
            center.x + dist * Math.cos(e) * Math.cos(a),
            center.y + dist * Math.sin(e),
            center.z - dist * Math.cos(e) * Math.sin(a)
        );
    }

    // Bygger scenen. Används av sidan och av skriptet som tar fram stillbilderna.
    function build(canvas, data, opts) {
        var T = window.THREE;
        opts = opts || {};
        T.ColorManagement.legacyMode = false;

        var renderer = new T.WebGLRenderer({
            canvas: canvas, antialias: true, alpha: true,
            preserveDrawingBuffer: !!opts.preserveDrawingBuffer
        });
        renderer.setPixelRatio(opts.pixelRatio || Math.min(window.devicePixelRatio || 1, 2));
        renderer.outputEncoding = T.sRGBEncoding;
        renderer.setClearColor(0x000000, 0);
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = T.PCFSoftShadowMap;

        var scene = new T.Scene();
        scene.add(new T.HemisphereLight(0xffffff, 0x9aa19a, 0.5));
        var sun = new T.DirectionalLight(0xfff8ee, 0.8);
        sun.castShadow = true;
        sun.shadow.mapSize.set(2048, 2048);
        sun.shadow.bias = -0.0004;
        scene.add(sun, sun.target);
        var fill = new T.DirectionalLight(0xeef3ff, 0.22);
        scene.add(fill);

        // Modellen är ritad med z uppåt, three.js har y uppåt
        var holder = new T.Group();
        holder.rotation.x = -Math.PI / 2;
        data.parts.forEach(function (p) {
            var v = new Float32Array(b64(p.v));
            var ix = p.w === 2 ? new Uint16Array(b64(p.i)) : new Uint32Array(b64(p.i));
            var g = new T.BufferGeometry();
            g.setAttribute('position', new T.BufferAttribute(v, 3));
            g.setIndex(new T.BufferAttribute(ix, 1));
            g = g.toNonIndexed();
            g.computeVertexNormals();
            var m = new T.Mesh(g, new T.MeshStandardMaterial({
                color: p.c, roughness: 0.82, metalness: 0
            }));
            m.castShadow = true;
            m.receiveShadow = true;
            holder.add(m);
        });
        scene.add(holder);

        // Ställ modellen mitt på marken
        var box = new T.Box3().setFromObject(holder);
        var c = box.getCenter(new T.Vector3());
        holder.position.set(-c.x, -box.min.y, -c.z);
        box.setFromObject(holder);
        var size = box.getSize(new T.Vector3());
        var radius = size.length() / 2;
        var center = new T.Vector3(0, size.y * 0.32, 0);

        // Mjuk skugga under modellen
        var ground = new T.Mesh(
            new T.PlaneGeometry(radius * 8, radius * 8),
            new T.ShadowMaterial({ opacity: 0.2 })
        );
        ground.rotation.x = -Math.PI / 2;
        ground.position.y = 0.01;
        ground.receiveShadow = true;
        scene.add(ground);

        sun.position.set(radius * 0.9, radius * 2.2, radius * 1.3);
        sun.target.position.set(0, 0, 0);
        var sc = sun.shadow.camera;
        sc.left = sc.bottom = -radius * 1.3;
        sc.right = sc.top = radius * 1.3;
        sc.near = 1;
        sc.far = radius * 6;
        fill.position.set(-radius * 2, radius, -radius * 0.6);

        var camera = new T.PerspectiveCamera(30, 1, 1, radius * 20);

        function fitDist(aspect, factor) {
            var vf = camera.fov * Math.PI / 360;
            var hf = Math.atan(Math.tan(vf) * aspect);
            return radius / Math.sin(Math.min(vf, hf)) * (factor || 1);
        }

        function setView(az, el, factor) {
            camera.position.copy(viewPos(T, az, el, fitDist(camera.aspect, factor), center));
            camera.lookAt(center);
        }

        function resize(w, h) {
            renderer.setSize(w, h, false);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
        }

        return {
            T: T, renderer: renderer, scene: scene, camera: camera,
            center: center, radius: radius, holder: holder,
            setView: setView, resize: resize, fitDist: fitDist,
            render: function () { renderer.render(scene, camera); }
        };
    }

    window.VidvyModell = { build: build };

    // Visningen på sidan
    var wrap = document.getElementById('model-viewer');
    if (!wrap) return;
    var startBtn = wrap.querySelector('.model-start');
    var canvas = wrap.querySelector('canvas');
    var tools = wrap.querySelector('.model-tools');
    var hint = wrap.querySelector('.model-hint');
    var bas = wrap.dataset.bas || '';
    var inbyggd = document.getElementById('modell-data');

    // Modellen i sidan är gzippad JSON i base64
    function packaUpp(s) {
        var strom = new Blob([b64(s.trim())]).stream().pipeThrough(new DecompressionStream('gzip'));
        return new Response(strom).json();
    }

    function hamta() {
        if (inbyggd) return Promise.resolve(inbyggd.textContent).then(packaUpp);
        return fetch(wrap.dataset.model).then(function (r) {
            if (!r.ok) throw new Error(r.status);
            return r.json();
        });
    }

    function loadScript(src) {
        return new Promise(function (resolve, reject) {
            var s = document.createElement('script');
            s.src = src;
            s.onload = resolve;
            s.onerror = reject;
            document.head.appendChild(s);
        });
    }

    var started = false;
    function start() {
        if (started) return;
        started = true;
        startBtn.disabled = true;
        startBtn.querySelector('span').textContent = 'Laddar modellen...';
        var dataP = hamta();
        loadScript(bas + 'vendor/three/three.min.js')
            .then(function () { return loadScript(bas + 'vendor/three/OrbitControls.js'); })
            .then(function () { return dataP; })
            .then(show)
            .catch(function () {
                started = false;
                startBtn.disabled = false;
                startBtn.querySelector('span').textContent = 'Det gick inte att ladda modellen. Försök igen';
            });
    }

    function show(data) {
        var v = build(canvas, data);
        var T = v.T;
        var controls = new T.OrbitControls(v.camera, canvas);
        controls.target.copy(v.center);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.enablePan = false;
        // Hjulet ska scrolla sidan, inte zooma. Zoom finns som knappar och med två fingrar.
        controls.enableZoom = false;
        controls.rotateSpeed = 0.7;
        controls.minPolarAngle = 0.15;
        controls.maxPolarAngle = Math.PI / 2 - 0.06;
        controls.autoRotate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        controls.autoRotateSpeed = 1.1;

        var minD, maxD;
        function size() {
            var r = wrap.getBoundingClientRect();
            v.resize(Math.max(1, Math.round(r.width)), Math.max(1, Math.round(r.height)));
            minD = v.fitDist(v.camera.aspect, 0.45);
            maxD = v.fitDist(v.camera.aspect, 1.6);
        }
        var az = parseFloat(wrap.dataset.az) || 205, el = parseFloat(wrap.dataset.el) || 34;
        size();
        v.setView(az, el, 1.02);
        controls.update();

        var visible = true, raf = 0, varjeBild = [];
        function loop() {
            raf = 0;
            if (!visible) return;
            controls.update();
            varjeBild.forEach(function (f) { f(); });
            v.render();
            raf = requestAnimationFrame(loop);
        }
        function kick() { if (!raf && visible) raf = requestAnimationFrame(loop); }

        new ResizeObserver(function () { size(); kick(); }).observe(wrap);
        new IntersectionObserver(function (e) {
            visible = e[0].isIntersecting;
            kick();
        }).observe(wrap);

        controls.addEventListener('start', function () {
            controls.autoRotate = false;
            if (hint) hint.classList.add('is-hidden');
        });

        // Zoom med två fingrar på mobil
        var pinch = 0;
        function touchDist(e) {
            var a = e.touches[0], b = e.touches[1];
            return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        }
        canvas.addEventListener('touchstart', function (e) {
            if (e.touches.length === 2) pinch = touchDist(e);
        }, { passive: true });
        canvas.addEventListener('touchmove', function (e) {
            if (e.touches.length === 2 && pinch) {
                var d = touchDist(e);
                zoomBy(pinch / d);
                pinch = d;
            }
        }, { passive: true });

        function zoomBy(f) {
            var off = v.camera.position.clone().sub(controls.target);
            var len = Math.min(maxD, Math.max(minD, off.length() * f));
            v.camera.position.copy(controls.target).add(off.setLength(len));
            kick();
        }

        tools.querySelector('[data-zoom="in"]').addEventListener('click', function () { zoomBy(0.8); });
        tools.querySelector('[data-zoom="out"]').addEventListener('click', function () { zoomBy(1.25); });
        tools.querySelector('[data-zoom="reset"]').addEventListener('click', function () {
            v.setView(az, el, 1.02);
            controls.target.copy(v.center);
            controls.update();
            kick();
        });

        v.render();
        wrap.classList.add('is-live');
        tools.hidden = false;
        // leverans/modell-kommentarer.js lägger kundens kommentarer på modellen
        wrap.dispatchEvent(new CustomEvent('modell-klar', { detail: {
            vy: v, controls: controls, varjeBild: function (f) { varjeBild.push(f); }
        } }));
        kick();
    }

    startBtn.addEventListener('click', start);
    if (wrap.hasAttribute('data-autostart')) start();
})();
