/* One background track for the whole visit: the original opening music.
   It starts on the first tap or swipe, then keeps looping across every slide.
   Two copies of the same file overlap at the join so the ending fade does not
   leave a gap. Nothing here changes the page design. */
(function () {
  var KEY = 'sv-sound';
  var script = document.currentScript;
  var TRACK = (script && script.getAttribute('data-track')) || '3d/opening-sound.mp3';
  var OVERLAP = 1.05;
  var btn = document.getElementById('snd');
  if (!btn) return;

  var enabled = true;
  try { enabled = localStorage.getItem(KEY) !== 'off'; } catch (e) {}
  var unlocked = false;
  var ctx = null;
  var master = null;
  var slots = [null, null];
  var fg = 0;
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
  function keepVideosMuted() {
    var vids = document.querySelectorAll('.sc video');
    for (var i = 0; i < vids.length; i++) {
      vids[i].muted = true;
      vids[i].defaultMuted = true;
    }
  }
  function fadeGain(param, to, dur) {
    var from = param.value;
    var id = (param._id = (param._id || 0) + 1);
    var t0 = performance.now();
    var ms = Math.max(40, dur * 1000);
    function step(now) {
      if (param._id !== id) return;
      var k = Math.min(1, (now - t0) / ms);
      var e = k * k * (3 - 2 * k);
      param.value = from + (to - from) * e;
      if (k < 1) requestAnimationFrame(step);
      else param.value = to;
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
  function makeSlot() {
    var audio = new Audio();
    audio.preload = 'auto';
    audio.loop = false;
    audio.volume = 1;
    audio.src = TRACK;
    audio.setAttribute('playsinline', '');
    var gain = ctx.createGain();
    gain.gain.value = 0;
    ctx.createMediaElementSource(audio).connect(gain);
    gain.connect(master);
    audio.addEventListener('ended', function () {
      var current = slots[fg];
      if (!current || current.audio !== audio || !enabled || !unlocked) return;
      if (current.handing) return;
      try { audio.currentTime = 0; } catch (err) {}
      var again = audio.play();
      if (again && again.catch) again.catch(function () {});
    });
    return { audio: audio, gain: gain, handing: false };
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
          if (resumed && resumed.then) resumed.then(ensure).catch(function () {});
        }
      };
      slots[0] = makeSlot();
      slots[1] = makeSlot();
      requestAnimationFrame(watch);
    }
    var resumed = ctx.resume();
    if (resumed && resumed.catch) resumed.catch(function () {});
    var primary = slots[fg];
    var spare = slots[1 - fg];
    var first = primary.audio.play();
    if (first && first.catch) first.catch(function () {});
    var second = spare.audio.play();
    if (second && second.then) second.then(function () {
      var stillSpare = slots[1 - fg] && slots[1 - fg].audio === spare.audio && !slots[fg].handing;
      if (stillSpare) { try { spare.audio.pause(); } catch (e) {} }
    }).catch(function () {});
    fadeGain(primary.gain.gain, 1, 0.35);
    return true;
  }
  function overlap() {
    var current = slots[fg];
    var next = slots[1 - fg];
    if (!current || current.handing) return;
    current.handing = true;
    try { next.audio.currentTime = 0; } catch (e) {}
    next.gain.gain.value = 0;
    var play = next.audio.play();
    var go = function () {
      if (next.audio.paused) { current.handing = false; return; }
      fadeGain(next.gain.gain, 1, OVERLAP * 0.8);
      fadeGain(current.gain.gain, 0, OVERLAP * 0.8);
      var old = current;
      setTimeout(function () {
        try { old.audio.pause(); } catch (e) {}
        old.handing = false;
        fg = 1 - fg;
      }, OVERLAP * 800 + 40);
    };
    if (play && play.then) play.then(go).catch(function () { current.handing = false; });
    else go();
  }
  function watch() {
    requestAnimationFrame(watch);
    if (!unlocked || !enabled || !ctx || ctx.state !== 'running') return;
    var current = slots[fg];
    if (!current || current.audio.paused || current.handing) return;
    var dur = current.audio.duration;
    if (!dur || !isFinite(dur)) return;
    if (current.audio.currentTime >= dur - OVERLAP) overlap();
  }
  function ensure() {
    if (!unlocked || !enabled || !ctx) return;
    if (ctx.state !== 'running') {
      var resumed = ctx.resume();
      if (resumed && resumed.catch) resumed.catch(function () {});
    }
    var current = slots[fg];
    if (current && current.audio.paused) {
      var play = current.audio.play();
      if (play && play.catch) play.catch(function () {});
      fadeGain(current.gain.gain, 1, 0.25);
    }
  }
  function onGesture() {
    keepVideosMuted();
    if (!enabled) return;
    if (!unlocked) {
      unlocked = true;
      label();
      arm();
      return;
    }
    if (ctx && ctx.state !== 'running') ensure();
  }

  ['touchend', 'pointerup', 'keyup', 'wheel', 'keydown'].forEach(function (type) {
    window.addEventListener(type, function (e) {
      if (e.target && e.target.closest && e.target.closest('#snd')) return;
      onGesture();
    }, type === 'wheel' ? { passive: true } : false);
  });

  btn.addEventListener('click', function (e) {
    e.preventDefault();
    e.stopPropagation();
    if (!unlocked || !enabled) {
      enabled = true;
      unlocked = true;
      remember();
      label();
      arm();
      fadeMaster(1);
      return;
    }
    enabled = !enabled;
    remember();
    label();
    fadeMaster(enabled ? 1 : 0);
    if (enabled) ensure();
  });

  document.addEventListener('visibilitychange', function () {
    if (!ctx || !unlocked) return;
    if (document.hidden) {
      var suspended = ctx.suspend();
      if (suspended && suspended.catch) suspended.catch(function () {});
    } else if (enabled) {
      var resumed = ctx.resume();
      var go = function () { ensure(); };
      if (resumed && resumed.then) resumed.then(go).catch(go);
      else go();
    }
  });
  window.addEventListener('focus', function () {
    if (unlocked && enabled) ensure();
  });

  label();
  window.__svMusic = {
    track: TRACK,
    status: function () {
      var s = slots[fg];
      return {
        paused: !s || !!s.audio.paused,
        volume: s ? s.audio.volume : 0,
        gain: s && s.gain ? s.gain.gain.value : 0,
        master: master ? master.gain.value : 0,
        state: ctx ? ctx.state : 'none',
        url: TRACK,
        time: s ? s.audio.currentTime : 0,
        enabled: enabled,
        unlocked: unlocked
      };
    }
  };
})();
