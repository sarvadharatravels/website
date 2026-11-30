/* Per-section Indian instrumental music.
   One AudioContext and two audio elements are created and play()’d inside the
   first tap or swipe, so later slide changes — including ones with no gesture,
   such as the video auto-advance — can keep playing. The outgoing track is
   faded only after the incoming play() succeeds, so a rejected play() cannot
   leave the page silent. */
(function () {
  var KEY = 'sv-sound';
  var FADE = 1.25;
  var SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
  var btn = document.getElementById('snd');
  var sections = Array.prototype.slice.call(document.querySelectorAll('section[data-music]'));
  if (!btn || !sections.length) return;

  var enabled = true;
  try { enabled = localStorage.getItem(KEY) !== 'off'; } catch (e) {}
  var unlocked = false;
  var index = -1;
  var ctx = null;
  var master = null;
  var slots = [null, null];
  var fg = 0;
  var wantUrl = '';
  var masterFade = 0;

  function label() {
    btn.classList.toggle('off', !enabled);
    btn.classList.toggle('wait', enabled && !unlocked);
    var span = btn.querySelector('span');
    if (span) span.textContent = !enabled ? 'Sound off' : (unlocked ? 'Sound on' : 'Tap for sound');
    btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    btn.setAttribute('aria-label', enabled ? 'Mute music' : 'Unmute music');
  }
  function remember() {
    try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch (e) {}
  }
  function sectionIndex() {
    for (var i = 0; i < sections.length; i++) {
      if (sections[i].classList.contains('on')) return i;
    }
    return index < 0 ? 0 : index;
  }
  function urlFor(i) {
    var s = sections[i];
    return s ? s.getAttribute('data-music') : '';
  }
  function keepVideosMuted() {
    var vids = document.querySelectorAll('.sc video');
    for (var i = 0; i < vids.length; i++) {
      vids[i].muted = true;
      vids[i].defaultMuted = true;
    }
  }
  function fadeSlot(slot, to, dur) {
    if (!slot) return;
    slot.level = to;
    slot.fadeId = (slot.fadeId || 0) + 1;
    var id = slot.fadeId;
    var from = slot.gain.gain.value;
    var t0 = performance.now();
    var ms = Math.max(40, dur * 1000);
    function step(now) {
      if (slot.fadeId !== id) return;
      var k = Math.min(1, (now - t0) / ms);
      var e = k * k * (3 - 2 * k);
      slot.gain.gain.value = from + (to - from) * e;
      if (k < 1) requestAnimationFrame(step);
      else slot.gain.gain.value = to;
    }
    requestAnimationFrame(step);
  }
  function fadeMaster(to) {
    if (!master) return;
    var from = master.gain.value;
    var id = ++masterFade;
    var t0 = performance.now();
    function step(now) {
      if (id !== masterFade) return;
      var k = Math.min(1, (now - t0) / 280);
      master.gain.value = from + (to - from) * k;
      if (k < 1) requestAnimationFrame(step);
      else master.gain.value = to;
    }
    requestAnimationFrame(step);
  }
  function arm() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = enabled ? 1 : 0;
      master.connect(ctx.destination);
      ctx.onstatechange = function () {
        if (!unlocked || !enabled || document.hidden) return;
        if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
          var resumed = ctx.resume();
          if (resumed && resumed.then) resumed.then(function () { ensureForeground(); }).catch(function () {});
        }
      };
      for (var i = 0; i < 2; i++) {
        var audio = new Audio();
        audio.loop = true;
        audio.preload = 'auto';
        audio.volume = 1;
        audio.setAttribute('playsinline', '');
        var first = urlFor(sectionIndex());
        audio.src = i === 0 && first ? first : SILENT;
        var gain = ctx.createGain();
        gain.gain.value = 0;
        ctx.createMediaElementSource(audio).connect(gain);
        gain.connect(master);
        slots[i] = { audio: audio, gain: gain, url: i === 0 ? first : '', level: 0, starting: false, fadeId: 0 };
      }
    }
    var resumed = ctx.resume();
    if (resumed && resumed.catch) resumed.catch(function () {});
    for (var n = 0; n < slots.length; n++) {
      var play = slots[n].audio.play();
      if (play && play.catch) play.catch(function () {});
    }
    return true;
  }
  function crossfadeTo(url) {
    if (!ctx || !url || !enabled) return;
    wantUrl = url;
    var current = slots[fg];
    if (current && current.url === url && !current.audio.paused && !current.starting) {
      if ((current.level || 0) < 0.99) fadeSlot(current, 1, 0.35);
      return;
    }
    var ni = 1 - fg;
    var next = slots[ni];
    if (!next) return;
    if (next.starting && next.url === url) return;
    next.starting = true;
    next.url = url;
    next.audio.loop = true;
    next.audio.volume = 1;
    if (next.audio.getAttribute('src') !== url) next.audio.src = url;
    try { next.audio.currentTime = 0; } catch (e) {}
    var play = next.audio.play();
    var finish = function () {
      next.starting = false;
      if (!enabled || wantUrl !== url || next.audio.paused) return;
      var dur = current && current.url ? FADE : 0.45;
      fadeSlot(next, 1, dur);
      if (current && current !== next && current.url) {
        fadeSlot(current, 0, dur);
        var old = current;
        setTimeout(function () {
          if (slots[fg] === old) return;
          if ((old.level || 0) < 0.05) { try { old.audio.pause(); } catch (e) {} }
        }, dur * 1000 + 90);
      }
      fg = ni;
    };
    var keep = function () {
      next.starting = false;
      if (current && current.url && enabled) fadeSlot(current, 1, 0.25);
    };
    if (play && play.then) play.then(finish).catch(keep);
    else finish();
  }
  function ensureForeground() {
    if (!unlocked || !enabled || !ctx) return;
    if (ctx.state !== 'running') {
      var resumed = ctx.resume();
      if (resumed && resumed.catch) resumed.catch(function () {});
    }
    var url = urlFor(sectionIndex());
    if (url) crossfadeTo(url);
  }
  function sync() {
    index = sectionIndex();
    keepVideosMuted();
    if (!unlocked || !enabled) return;
    crossfadeTo(urlFor(index));
  }
  function onGesture() {
    if (!enabled) return;
    if (!unlocked) {
      unlocked = true;
      label();
      if (!arm()) return;
    } else if (ctx && ctx.state !== 'running') {
      var resumed = ctx.resume();
      if (resumed && resumed.catch) resumed.catch(function () {});
    }
    sync();
  }

  /* Bubble phase, registered after the reel, so the slide has already changed
     and play() still runs inside the same tap, swipe, wheel or key. */
  ['touchend', 'pointerup', 'keyup', 'wheel', 'keydown'].forEach(function (type) {
    window.addEventListener(type, function (e) {
      if (e.target && e.target.closest && e.target.closest('#snd')) return;
      onGesture();
    }, type === 'wheel' ? { passive: true } : false);
  });

  if (sections[0].classList.contains('sc')) {
    var mo = new MutationObserver(function () { sync(); });
    sections.forEach(function (s) {
      mo.observe(s, { attributes: true, attributeFilter: ['class'] });
    });
  } else if ('IntersectionObserver' in window) {
    var ratios = new Map();
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        ratios.set(en.target, en.isIntersecting ? en.intersectionRatio : 0);
      });
      var best = null;
      var bestRatio = 0.55;
      ratios.forEach(function (ratio, el) {
        if (ratio > bestRatio) { bestRatio = ratio; best = el; }
      });
      if (!best) return;
      var i = sections.indexOf(best);
      if (i !== -1 && i !== index) sync();
    }, { threshold: [0.55, 0.7, 0.85] });
    sections.forEach(function (s) { io.observe(s); });
  }

  btn.addEventListener('click', function (e) {
    e.preventDefault();
    e.stopPropagation();
    if (!unlocked || !enabled) {
      enabled = true;
      unlocked = true;
      remember();
      label();
      if (!arm()) return;
      sync();
      fadeMaster(1);
      return;
    }
    enabled = !enabled;
    remember();
    label();
    fadeMaster(enabled ? 1 : 0);
    if (enabled) ensureForeground();
  });

  document.addEventListener('visibilitychange', function () {
    if (!ctx || !unlocked) return;
    if (document.hidden) {
      var suspended = ctx.suspend();
      if (suspended && suspended.catch) suspended.catch(function () {});
    } else if (enabled) {
      var resumed = ctx.resume();
      var go = function () { ensureForeground(); };
      if (resumed && resumed.then) resumed.then(go).catch(go);
      else go();
    }
  });
  window.addEventListener('focus', function () {
    if (unlocked && enabled) ensureForeground();
  });

  for (var n = 0; n < sections.length; n++) {
    if (sections[n].classList.contains('on')) index = n;
  }
  label();

  window.__svMusic = {
    status: function () {
      var s = slots[fg];
      return {
        paused: !s || !!s.audio.paused,
        volume: s ? s.audio.volume : 0,
        gain: s && s.gain ? s.gain.gain.value : 0,
        level: s ? (s.level || 0) : 0,
        master: master ? master.gain.value : 0,
        state: ctx ? ctx.state : 'none',
        url: (s && s.url) || '',
        want: wantUrl,
        enabled: enabled,
        unlocked: unlocked,
        index: index
      };
    }
  };
})();
