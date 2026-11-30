/* Per-section Indian instrumental music.
   Starts after the first gesture (autoplay policy), crossfades when the
   visible slide changes, and loops each piece for its full length.
   Mute is the header button #snd and is remembered in localStorage. */
(function () {
  var KEY = 'sv-sound';
  var CHANGE_FADE = 1.25;
  var ENTER_FADE = 0.8;
  var btn = document.getElementById('snd');
  var sections = Array.prototype.slice.call(document.querySelectorAll('section[data-music]'));
  if (!btn || !sections.length) return;

  var enabled = true;
  try { enabled = localStorage.getItem(KEY) !== 'off'; } catch (e) {}
  var unlocked = false;
  var index = -1;
  var ctx = null;
  var master = null;
  var active = null;
  var generation = 0;
  var cache = Object.create(null);
  var stacked = sections[0].classList.contains('sc');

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

  function ensureCtx() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = enabled ? 1 : 0;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') {
      var resumed = ctx.resume();
      if (resumed && resumed.catch) resumed.catch(function () {});
    }
    return true;
  }

  function loadBuffer(url) {
    if (!cache[url]) {
      cache[url] = fetch(url).then(function (res) {
        if (!res.ok) throw new Error('music');
        return res.arrayBuffer();
      }).then(function (buf) {
        return ctx.decodeAudioData(buf);
      });
    }
    return cache[url];
  }

  function prefetchAround(i) {
    [i + 1, i - 1].forEach(function (n) {
      var s = sections[n];
      if (s && ctx) loadBuffer(s.getAttribute('data-music')).catch(function () {});
    });
  }

  function playUrl(url, fade) {
    if (!ensureCtx()) return;
    if (active && active.url === url) {
      generation++;
      return;
    }
    var token = ++generation;
    loadBuffer(url).then(function (buffer) {
      if (token !== generation) return;
      var now = ctx.currentTime;
      var gain = ctx.createGain();
      gain.gain.setValueAtTime(0, now);
      gain.connect(master);
      var src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(gain);
      src.start(now);
      gain.gain.linearRampToValueAtTime(1, now + fade);
      var previous = active;
      active = { src: src, gain: gain, url: url };
      if (previous) {
        previous.gain.gain.cancelScheduledValues(now);
        previous.gain.gain.setValueAtTime(previous.gain.gain.value, now);
        previous.gain.gain.linearRampToValueAtTime(0, now + fade);
        var oldSrc = previous.src;
        setTimeout(function () {
          try { oldSrc.stop(); } catch (e) {}
        }, fade * 1000 + 80);
      }
      prefetchAround(index);
    }).catch(function () {});
  }

  function show(i) {
    if (i < 0 || i >= sections.length) return;
    index = i;
    if (!unlocked || !enabled) return;
    playUrl(sections[i].getAttribute('data-music'), active ? CHANGE_FADE : ENTER_FADE);
  }

  function unlock() {
    if (unlocked) return;
    unlocked = true;
    label();
    if (enabled) show(index < 0 ? 0 : index);
  }

  function setEnabled(on) {
    enabled = on;
    remember();
    label();
    if (!ensureCtx()) return;
    var now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(enabled ? 1 : 0, now + 0.3);
    if (enabled) {
      var i = index < 0 ? 0 : index;
      if (!active || active.url !== sections[i].getAttribute('data-music')) show(i);
    }
  }

  var mo = new MutationObserver(function () {
    var i = -1;
    for (var n = 0; n < sections.length; n++) {
      if (sections[n].classList.contains('on')) i = n;
    }
    if (i !== -1 && i !== index) show(i);
    else if (i !== -1) index = i;
  });
  if (stacked) {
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
      if (i !== -1 && i !== index) show(i);
    }, { threshold: [0.55, 0.7, 0.85] });
    sections.forEach(function (s) { io.observe(s); });
  }

  ['pointerup', 'keydown', 'touchend'].forEach(function (type) {
    window.addEventListener(type, function (e) {
      if (e.target && e.target.closest && e.target.closest('#snd')) return;
      unlock();
    }, { capture: true, passive: true });
  });

  btn.addEventListener('click', function (e) {
    e.preventDefault();
    e.stopPropagation();
    if (!unlocked) {
      unlocked = true;
      setEnabled(true);
      return;
    }
    setEnabled(!enabled);
  });

  document.addEventListener('visibilitychange', function () {
    if (!ctx) return;
    if (document.hidden) {
      var suspended = ctx.suspend();
      if (suspended && suspended.catch) suspended.catch(function () {});
    } else if (unlocked) {
      var resumed = ctx.resume();
      if (resumed && resumed.catch) resumed.catch(function () {});
    }
  });

  for (var n = 0; n < sections.length; n++) {
    if (sections[n].classList.contains('on')) index = n;
  }
  label();
  window.__svMusic = {
    get index() { return index; },
    get enabled() { return enabled; },
    get unlocked() { return unlocked; },
    get url() { return active ? active.url : ''; },
    get running() { return !!(ctx && ctx.state === 'running'); }
  };
})();
