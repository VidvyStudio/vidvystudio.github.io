/* Menyknappen på mobil och surfplatta: visar och döljer länkarna i nav.
   Utseendet ligger i stil.css under "Menyknapp". */
(function () {
    var nav = document.querySelector('nav');
    var knapp = nav && nav.querySelector('.meny-knapp');
    var lista = nav && nav.querySelector('.nav-links');
    if (!knapp || !lista) return;

    function satt(oppen) {
        nav.classList.toggle('meny-oppen', oppen);
        knapp.setAttribute('aria-expanded', oppen ? 'true' : 'false');
        knapp.setAttribute('aria-label', oppen ? 'Stäng menyn' : 'Öppna menyn');
    }

    knapp.addEventListener('click', function () {
        satt(!nav.classList.contains('meny-oppen'));
    });
    lista.addEventListener('click', function (e) {
        if (e.target.closest('a')) satt(false);
    });
    document.addEventListener('click', function (e) {
        if (!nav.contains(e.target)) satt(false);
    });
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && nav.classList.contains('meny-oppen')) {
            satt(false);
            knapp.focus();
        }
    });
})();
