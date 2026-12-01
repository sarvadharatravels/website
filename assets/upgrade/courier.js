/* Courier booking request: 4 steps, volumetric weight helper, sent to info@ through FormSubmit.
   (The Sarathi "sending" animation comes from assets/sarathi-sending.js.) No prices are shown anywhere. */
(function () {
  "use strict";
  var form = document.getElementById("courierForm");
  if (!form) return;
  var $ = function (id) { return document.getElementById(id); };
  var steps = Array.prototype.slice.call(form.querySelectorAll(".cx-step"));
  var dots = Array.prototype.slice.call(document.querySelectorAll("#cxSteps li"));
  var back = $("cxBack"), next = $("cxNext"), send = $("cxSend"), err = $("cxErr");
  var cur = 0;

  /* ---- Sarathi guides every step: tip bubble + head, hand and eye animation ---- */
  var guide = null, tip = $("cxTip");
  var TIPS = [
    { act: "welcome", t: "Namaste! 🙏 First, tell me what you are sending and where it is going." },
    { act: "present", t: "Now the pickup and delivery details. Please check the phone numbers and PIN codes." },
    { act: "think", t: "Tell me the box size and weight. I will work out the chargeable weight for you." },
    { act: "wave", t: "Last step! Pick a pickup date and time, then press Send. I will carry it to our desk." }
  ];
  function say(text, act, smile) {
    if (tip) { tip.classList.add("swap"); setTimeout(function () { tip.textContent = text; tip.classList.remove("swap"); }, 180); }
    if (guide) { guide.act(act); guide.smile(!!smile); }
  }
  function mountGuide() {
    if (guide || !window.SVSarathi || !$("cxSar")) return;
    guide = SVSarathi.mount($("cxSar"), { act: "welcome", smile: true });
    say(TIPS[cur].t, TIPS[cur].act, true);
  }
  window.addEventListener("cx:open", mountGuide);

  function val(name) { var el = form.elements[name]; return el ? el.value : ""; }
  function isParcel() { return val("shipment_type") === "Parcel"; }
  function isIntl() { return val("shipment_scope") === "International"; }

  function show(i) {
    cur = Math.max(0, Math.min(steps.length - 1, i));
    steps.forEach(function (s, k) { s.hidden = k !== cur; });
    dots.forEach(function (d, k) { d.classList.toggle("on", k === cur); d.classList.toggle("done", k < cur); });
    back.hidden = cur === 0; next.hidden = cur === steps.length - 1; send.hidden = cur !== steps.length - 1;
    err.textContent = "";
    if (TIPS[cur]) say(TIPS[cur].t, TIPS[cur].act, TIPS[cur].act !== "think");
    var card = form.closest(".cmodal-card"); if (card) card.scrollTop = 0;
  }

  /* shape of the form depends on the shipment type and scope */
  function applyShape() {
    var parcel = isParcel(), intl = isIntl();
    $("cxDims").hidden = !parcel;
    ["length_cm", "width_cm", "height_cm", "box_size_preset"].forEach(function (n) { form.elements[n].disabled = !parcel; });
    var cl = form.querySelector(".cx-intl"); cl.hidden = !intl; form.elements.destination_country.disabled = !intl; form.elements.destination_country.required = intl;
    var pin = $("cxDelPin");
    form.querySelector(".cx-pinlbl").textContent = intl ? "Postal / ZIP code" : "PIN code";
    pin.maxLength = intl ? 12 : 6; pin.placeholder = intl ? "Postal code" : "6 digits"; pin.inputMode = intl ? "text" : "numeric";
    form.querySelector('[name=pickup_pin]').closest(".cx-box").querySelector("h3").textContent = "Pickup from (India)";
    calc();
  }

  /* volumetric weight = L x W x H / 5000 per box; chargeable = higher of actual and volumetric */
  function r2(n) { return Math.round(n * 100) / 100; }
  function calc() {
    var wt = parseFloat(val("actual_weight_kg")), boxes = Math.max(1, parseInt(val("boxes"), 10) || 1);
    var vol = NaN;
    if (isParcel()) {
      var l = parseFloat(val("length_cm")), w = parseFloat(val("width_cm")), h = parseFloat(val("height_cm"));
      if (l > 0 && w > 0 && h > 0) vol = (l * w * h / 5000) * boxes;
    }
    var haveW = wt > 0, haveV = vol > 0;
    $("cxVol").textContent = haveV ? r2(vol) + " kg" : (isParcel() ? "–" : "Not needed");
    var chg = haveW || haveV ? Math.max(haveW ? wt : 0, haveV ? vol : 0) : NaN;
    $("cxChg").textContent = chg > 0 ? r2(chg) + " kg" : "–";
    $("cxVolH").value = haveV ? r2(vol) : "";
    $("cxChgH").value = chg > 0 ? r2(chg) : "";
    var hint = $("cxWhint");
    if (!isParcel()) hint.textContent = "For documents the chargeable weight is the actual weight.";
    else if (haveW && haveV) hint.textContent = vol > wt
      ? "Your box is light but big, so the volumetric weight (" + r2(vol) + " kg) is higher and will be charged."
      : "The actual weight (" + r2(wt) + " kg) is higher, so it will be charged. Couriers charge the higher of actual and volumetric (L × W × H cm ÷ 5000).";
    else hint.textContent = "Couriers charge on the higher of the actual weight and the volumetric weight (L × W × H in cm ÷ 5000).";
  }

  /* quick-pick box sizes */
  var presets = $("cxPresets");
  presets.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    Array.prototype.forEach.call(presets.children, function (x) { x.classList.toggle("on", x === b); });
    if (b.hasAttribute("data-custom")) { $("cxPresetH").value = "Custom"; $("cxL").focus(); }
    else {
      $("cxL").value = b.dataset.l; $("cxW").value = b.dataset.w; $("cxH").value = b.dataset.h;
      $("cxPresetH").value = b.firstChild.textContent + " " + b.dataset.l + "x" + b.dataset.w + "x" + b.dataset.h;
    }
    calc();
    say("Good choice! " + (b.hasAttribute("data-custom") ? "Type the length, width and height in cm." : "I have filled the size for you. Please check the weight."), "think", true);
  });
  ["cxL", "cxW", "cxH"].forEach(function (id) {
    $(id).addEventListener("input", function () {
      Array.prototype.forEach.call(presets.children, function (x) { x.classList.toggle("on", x.hasAttribute("data-custom")); });
      $("cxPresetH").value = "Custom"; calc();
    });
  });
  ["cxWt", "cxBoxes"].forEach(function (id) { $(id).addEventListener("input", calc); });
  Array.prototype.forEach.call(form.querySelectorAll("[name=shipment_type],[name=shipment_scope]"), function (r) { r.addEventListener("change", applyShape); });
  Array.prototype.forEach.call(form.querySelectorAll("[data-pin]"), function (p) {
    p.addEventListener("input", function () { if (!(p.id === "cxDelPin" && isIntl())) p.value = p.value.replace(/\D/g, "").slice(0, 6); });
  });

  /* validation per step */
  function stepError(i) {
    var fields = steps[i].querySelectorAll("input, select, textarea");
    for (var k = 0; k < fields.length; k++) {
      var f = fields[k];
      if (f.disabled || f.type === "hidden" || f.closest("[hidden]")) continue;
      if (!f.checkValidity()) { f.focus(); return f.validationMessage || "Please fill this field."; }
      if (f.hasAttribute("data-pin") && !(f.id === "cxDelPin" && isIntl()) && !/^\d{6}$/.test(f.value)) { f.focus(); return "Please enter a 6-digit PIN code."; }
      if (f.name === "pickup_phone" || f.name === "delivery_phone") { if (f.value.replace(/\D/g, "").length < 7) { f.focus(); return "Please enter a valid phone number."; } }
    }
    return "";
  }
  next.addEventListener("click", function () {
    var m = stepError(cur);
    if (m) { err.textContent = m; say("Oops, please check this: " + m, "present", false); return; }
    show(cur + 1);
  });
  back.addEventListener("click", function () { show(cur - 1); });
  form.addEventListener("submit", function (e) {
    for (var i = 0; i < steps.length; i++) {
      var m = stepError(i);
      if (m) { e.preventDefault(); show(i); err.textContent = m; stepError(i); say("Oops, please check this: " + m, "present", false); return; }
    }
    calc();
  });
  form.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && e.target.tagName !== "TEXTAREA" && cur < steps.length - 1) { e.preventDefault(); next.click(); }
  });
  var dt = form.elements.pickup_date; if (dt) dt.min = new Date().toISOString().slice(0, 10);
  window.addEventListener("sx:sent", function () { setTimeout(function () { applyShape(); show(0); Array.prototype.forEach.call(presets.children, function (x) { x.classList.toggle("on", x.hasAttribute("data-custom")); }); }, 300); });
  applyShape(); show(0);
})();
