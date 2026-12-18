(function () {
  'use strict';
  var RATES_API = 'https://shiprocket-rates.sarvadhara.workers.dev';
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function show(data, awb) {
    var status = $('tkStatus');
    var tl = $('tkTimeline');
    var link = $('tkLink');
    var open = $('tkOpen');
    var fallback = 'https://shiprocket.co/tracking/' + encodeURIComponent(awb);
    var current = data && (data.current_status || data.shipment_status);
    if (status) {
      status.textContent = current
        ? ('Status: ' + current + (data.courier_name ? (' · ' + data.courier_name) : ''))
        : 'No updates for this number yet. If you booked recently, the courier may not have scanned it. Check the number, or open full tracking below.';
    }
    var acts = (data && data.activities) || [];
    if (tl) {
      if (acts.length) {
        tl.hidden = false;
        tl.innerHTML = acts.map(function (a) {
          return '<li><strong>' + esc(a.activity || a.status || a.label || 'Update') + '</strong>' +
            '<span>' + esc([a.date, a.location].filter(Boolean).join(' · ')) + '</span></li>';
        }).join('');
      } else {
        tl.hidden = true;
        tl.innerHTML = '';
      }
    }
    if (link && open) {
      link.hidden = false;
      open.href = (data && data.track_url) || fallback;
    }
  }
  function track(awb) {
    var status = $('tkStatus');
    if (status) status.textContent = 'Looking up your parcel…';
    var fallback = 'https://shiprocket.co/tracking/' + encodeURIComponent(awb);
    fetch(RATES_API + '/track?awb=' + encodeURIComponent(awb), { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (x) { show(x.ok ? x.d : {}, awb); })
      .catch(function () {
        if (status) status.textContent = 'We could not load the status here. You can still open full tracking.';
        var link = $('tkLink'); var open = $('tkOpen');
        if (link && open) { link.hidden = false; open.href = fallback; }
      });
  }
  document.addEventListener('DOMContentLoaded', function () {
    var form = $('tkForm');
    var input = $('awb');
    var q = new URLSearchParams(location.search).get('awb');
    if (input && q) input.value = q;
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var awb = String(input && input.value || '').trim().replace(/\s+/g, '');
        if (!awb) return;
        var url = new URL(location.href);
        url.searchParams.set('awb', awb);
        history.replaceState(null, '', url);
        track(awb);
      });
    }
    if (q) track(String(q).trim());
  });
})();
