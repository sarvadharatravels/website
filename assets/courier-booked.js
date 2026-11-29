(function () {
  'use strict';
  var ADMIN_API = 'https://sarvadhara-admin.sarvadhara.workers.dev';
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function rupees(n) {
    var x = Number(n);
    if (!isFinite(x)) return '';
    return '₹' + Math.round(x).toLocaleString('en-IN');
  }
  function paint(d) {
    var title = $('bkTitle');
    var lead = $('bkLead');
    var status = $('bkStatus');
    var review = $('bkReview');
    var track = $('bkTrack');
    if (d && d.awb) {
      if (title) title.textContent = 'Your parcel is booked';
      if (lead) lead.textContent = 'Thank you. You can follow every mile with the tracking link.';
    } else {
      if (title) title.textContent = 'We have your request';
      if (lead) lead.textContent = 'Thank you. We will confirm your booking on WhatsApp and email shortly.';
    }
    if (status) {
      status.innerHTML = d && d.ref
        ? ('Reference: <strong>' + esc(d.ref) + '</strong>' + (d.invoice_no ? (' · Invoice ' + esc(d.invoice_no)) : ''))
        : 'We could not find that booking. WhatsApp us and we will help.';
    }
    if (review && d && d.ok) {
      review.hidden = false;
      var route = d.country && d.country !== 'IN' ? (d.pickup_pin + ' → ' + d.country) : (d.pickup_pin + ' → ' + d.delivery_pin);
      review.innerHTML =
        '<div class="cx-review-card cx-review-wide"><h4>Courier</h4><p><strong>' + esc(d.courier_name || '') + '</strong></p>' +
        '<p>' + esc(route || '') + (d.weight ? (' · ' + esc(String(d.weight)) + ' kg') : '') + '</p>' +
        (d.etd ? ('<p>Arrives ' + esc(d.etd) + '</p>') : '') +
        (d.selling_price ? ('<p class="cx-price">' + rupees(d.selling_price) + '</p>') : '') +
        (d.awb ? ('<p>Tracking no. ' + esc(d.awb) + '</p>') : '') + '</div>';
    }
    if (track && d) {
      if (d.track_url) { track.href = d.track_url; track.textContent = 'Open tracking'; }
      else if (d.awb) track.href = 'track.html?awb=' + encodeURIComponent(d.awb);
    }
  }
  document.addEventListener('DOMContentLoaded', function () {
    var ref = new URLSearchParams(location.search).get('ref');
    var cached = null;
    try { cached = JSON.parse(sessionStorage.getItem('sv_courier_booking') || 'null'); } catch (e) { cached = null; }
    if (!ref && cached && cached.ref) {
      var url = new URL(location.href);
      url.searchParams.set('ref', cached.ref);
      history.replaceState(null, '', url);
      ref = cached.ref;
    }
    if (!ref) { paint(cached); return; }
    fetch(ADMIN_API + '/courier/status?ref=' + encodeURIComponent(ref), { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (d) { paint(d && d.ok ? d : cached); })
      .catch(function () { paint(cached); });
  });
})();
