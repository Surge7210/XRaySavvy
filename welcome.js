/* Welcome block on the Projections tab (home page): behaviour only.
   The markup and CSS are static in index.html (so the page never shifts when this file loads); this file wires the buttons,
   the Founding 50 counter and the signed-out-only rule. */
(function () {
  var DISMISS_KEY = 'xraysavvy.welcomeStrip.v1';
  var root = document.getElementById('xrs-welcome');
  if (!root) return;
  var html = document.documentElement;
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function goQuiz() { var t = document.getElementById('tab-quiz'); if (t) t.click(); window.scrollTo(0, 0); }

  var tryBtn = document.getElementById('xw-try');
  if (tryBtn) tryBtn.onclick = goQuiz;
  var x = document.getElementById('xw-x');
  if (x) x.onclick = function () { lsSet(DISMISS_KEY, '1'); html.classList.add('xw-nostrip'); };

  Array.prototype.forEach.call(root.querySelectorAll('.xw-card[data-xw]'), function (c) {
    c.onclick = c.getAttribute('data-xw') === 'zen' ? openZen : goQuiz;
  });

  // Live Founding 50 counter. The line is always laid out (hidden until the number is known) so its arrival moves nothing.
  var f50 = document.getElementById('xw-f50'), fnum = document.getElementById('xw-fnum'), ftxt = document.getElementById('xw-ftxt');
  function setSpots(n) {
    if (typeof n !== 'number' || !isFinite(n) || !(n > 0)) return;   // keep it hidden, space stays reserved
    n = Math.min(50, Math.floor(n));
    fnum.textContent = String(n);
    ftxt.textContent = ' of 50 spots left';
    f50.classList.remove('xw-pending');
  }
  if (window.XRS && XRS.foundingSpotsCached) { try { var c = XRS.foundingSpotsCached(); if (c) setSpots(c.n); } catch (e) {} }
  if (window.XRS && XRS.foundingSpots) { try { XRS.foundingSpots().then(setSpots, function () {}); } catch (e) {} }

  function openZen() {
    // The Background chooser (Study Zen) lives on the quiz mode bar: open Multiple Choice, then the chooser.
    var mc = document.getElementById('tab-mc'); if (mc) mc.click();
    var tries = 0;
    (function wait() {
      var b = document.getElementById('cozy-bg');
      if (b && b.offsetParent !== null) { setTimeout(function () { b.click(); }, 0); return; }   // after the card's own click has finished bubbling (the menu closes on outside clicks)
      if (++tries < 30) setTimeout(wait, 100);
    })();
  }

  // Signed-out only. index.html already hides the block for a stored session before first paint; this keeps it in step with sign-in / sign-out.
  function sync() {
    var signedIn = !!(window.XRS && XRS.user && XRS.user.id);
    html.classList.toggle('xw-off', signedIn);
  }
  sync();
  if (window.XRS && XRS.on) XRS.on(sync);
})();
