import { AI_REFERRERS } from "../crawler-analytics/classify";
import { AI_UTM_NAMES } from "./channel";

/**
 * REV-01 first-party tracking script, served by the app at /t.js. Installed with:
 *   <script async src="https://APP/t.js" data-key="agp_pk_…"></script>
 * - A random visitor id lives in localStorage; no cookies, no fingerprinting.
 * - Browsers sending Global Privacy Control or Do Not Track are not tracked (no pageviews, no id).
 * - agp.identify(email) links the visitor to a CRM lead (the server keeps only a salted hash);
 *   agp.track(name) records a conversion. Single-page navigation is followed via history.
 * - LEAD-01: forms marked data-lead-form send their submission as a lead (the form still submits
 *   normally); agp.lead({...}) does the same for custom forms. A lead is something the visitor
 *   chose to send, so it is captured under Do Not Track too, but without the visitor id (no visit
 *   history is linked). Password, payment, id-number and token fields are never read.
 * - LEAD-05: with data-assistant on the script tag, a chat widget appears when the brand enabled
 *   the website assistant. Replies are rendered as text (never HTML) inside a shadow root.
 * - C1.7: agp.cart(value, currency), agp.checkout(value, currency) and
 *   agp.purchase({ orderId, value, currency }) report store steps for sites without a connected
 *   store; a purchase becomes an order attributed to this visit (one per order id).
 * - C2.5: the assistant shows up to three matching catalog products with View and Add to cart
 *   (Shopify cart permalink) links; a cart click is reported as add_to_cart.
 * - C2.6: with data-meta-retarget on the script tag, a visit arriving from an AI assistant (same
 *   referrer and utm_source lists as the channel rules) fires the site's own Meta pixel event
 *   "AIAssistantVisit" (fbq trackCustom) once per page load, for a retargeting audience. Not
 *   under Do Not Track / Global Privacy Control; nothing is sent when the site has no pixel.
 * - CNV-02: when the assistant offers a hand-off and the brand set an https booking link, a
 *   "Book a meeting" link opens it in a new tab; the click is recorded as conversion
 *   "meeting_booking".
 */
const AI_HOSTS = Object.fromEntries(AI_REFERRERS.flatMap((r) => r.hosts.map((h) => [h, r.source])));

export function trackerScript(endpoint: string, leadEndpoint?: string): string {
  const leads = leadEndpoint ?? endpoint.replace(/\/api\/t$/, "/api/leads");
  const assistant = endpoint.replace(/\/api\/t$/, "/api/assistant");
  return `(function () {
  var script = document.currentScript;
  var key = script && script.getAttribute("data-key");
  if (!key) return;
  var endpoint = ${JSON.stringify(endpoint)};
  var leadEndpoint = ${JSON.stringify(leads)};
  var assistantEndpoint = ${JSON.stringify(assistant)};
  var tracking = !(navigator.globalPrivacyControl || navigator.doNotTrack === "1" || window.doNotTrack === "1");
  var id = null;
  var fresh = function () {
    return (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9-]/g, "");
  };
  if (tracking) {
    try {
      id = localStorage.getItem("agp_aid");
      if (!id) { id = fresh(); localStorage.setItem("agp_aid", id); }
    } catch (e) { id = fresh(); }
  }
  function post(url, data) {
    var body = JSON.stringify(data);
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(url, new Blob([body], { type: "text/plain" }))) return;
    } catch (e) {}
    try { fetch(url, { method: "POST", body: body, keepalive: true, headers: { "content-type": "text/plain" } }).catch(function () {}); } catch (e) {}
  }
  function send(type, extra) {
    if (!tracking) return;
    var event = { k: key, a: id, t: type, u: location.href, r: document.referrer || null };
    for (var name in extra) event[name] = extra[name];
    post(endpoint, event);
  }

  function commerce(name, value, currency, orderId) {
    var extra = { n: name };
    var amount = Number(value);
    if (value != null && isFinite(amount) && amount >= 0) extra.v = amount;
    if (typeof currency === "string" && /^[A-Za-z]{3}$/.test(currency)) extra.c = currency;
    if (orderId) extra.o = orderId;
    send("commerce", extra);
  }

  var SKIP = /pass(word)?|pwd|secret|token|csrf|xsrf|captcha|card|cvv|cvc|iban|account.?number|routing|ssn|aadhaar|pan.?(no|number|card)|passport/i;
  function lead(data) {
    if (!data || typeof data.email !== "string" || data.email.indexOf("@") < 1) return;
    var payload = { k: key, u: location.href };
    if (id) payload.a = id;
    ["email", "name", "phone", "company", "message", "hp"].forEach(function (f) {
      if (data[f] != null && data[f] !== "") payload[f] = String(data[f]).slice(0, f === "message" ? 5000 : 254);
    });
    if (data.form) payload.f = String(data.form).slice(0, 100);
    if (data.whatsappOptIn === true) payload.wa = true;
    if (data.fields && typeof data.fields === "object") {
      var extra = {}, count = 0;
      for (var n in data.fields) {
        if (count >= 20 || SKIP.test(n)) continue;
        extra[n] = String(data.fields[n]).slice(0, 500);
        count++;
      }
      payload.fields = extra;
    }
    post(leadEndpoint, payload);
  }
  function fromForm(form) {
    var out = { form: form.getAttribute("data-lead-form") || form.id || form.getAttribute("name") || null, fields: {} };
    var first = "", last = "";
    for (var i = 0; i < form.elements.length; i++) {
      var el = form.elements[i];
      var name = el.name || el.id;
      var type = (el.type || "").toLowerCase();
      if (!name || el.disabled) continue;
      if (name === "agp_hp") { out.hp = el.value; continue; }
      if (/^(password|file|submit|button|reset|image|hidden)$/.test(type) || SKIP.test(name) || SKIP.test(el.autocomplete || "")) continue;
      if ((type === "checkbox" || type === "radio") && !el.checked) continue;
      if (/^whatsapp.?opt.?in$/i.test(name)) { out.whatsappOptIn = true; continue; }
      var value = (el.value || "").trim();
      if (!value) continue;
      var lower = name.toLowerCase();
      if (!out.email && (type === "email" || /e-?mail/.test(lower))) out.email = value;
      else if (!out.phone && (type === "tel" || /phone|mobile|tel/.test(lower))) out.phone = value;
      else if (/first.?name|fname|given/.test(lower)) first = value;
      else if (/last.?name|lname|surname|family/.test(lower)) last = value;
      else if (!out.name && /(^|[^a-z])(full.?)?name$|your.?name/.test(lower)) out.name = value;
      else if (!out.company && /company|organi[sz]ation|business|employer/.test(lower)) out.company = value;
      else if (!out.message && (el.tagName === "TEXTAREA" || /message|comment|enquiry|inquiry|question|details/.test(lower))) out.message = value;
      else out.fields[name] = value;
    }
    if (!out.name && (first || last)) out.name = (first + " " + last).trim();
    return out;
  }
  function trap(form) {
    if (form.querySelector("input[name=agp_hp]")) return;
    var input = document.createElement("input");
    input.type = "text"; input.name = "agp_hp"; input.tabIndex = -1; input.autocomplete = "off";
    input.setAttribute("aria-hidden", "true");
    input.style.cssText = "position:absolute;left:-10000px;width:1px;height:1px;opacity:0";
    form.appendChild(input);
  }
  function armForms() {
    var forms = document.querySelectorAll("form[data-lead-form]");
    for (var i = 0; i < forms.length; i++) trap(forms[i]);
  }
  document.addEventListener("submit", function (event) {
    var form = event.target;
    if (form && form.hasAttribute && form.hasAttribute("data-lead-form")) lead(fromForm(form));
  }, true);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", armForms); else armForms();

  var current;
  function page() {
    if (location.href === current) return;
    var referrer = current || document.referrer || null;
    current = location.href;
    send("pageview", { r: referrer });
    armForms();
  }
  if (tracking) {
    ["pushState", "replaceState"].forEach(function (method) {
      var original = history[method];
      history[method] = function () {
        var result = original.apply(this, arguments);
        setTimeout(page, 0);
        return result;
      };
    });
    window.addEventListener("popstate", page);
  }
  function chat(cfg) {
    var host = document.createElement("div");
    host.setAttribute("data-statwide-assistant", "");
    document.body.appendChild(host);
    var root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
    root.innerHTML =
      "<style>" +
      ".b{position:fixed;right:20px;bottom:20px;z-index:2147483000;border:0;border-radius:24px;padding:12px 18px;background:#111;color:#fff;font:600 14px system-ui,sans-serif;cursor:pointer}" +
      ".p{position:fixed;right:20px;bottom:76px;z-index:2147483000;width:min(360px,calc(100vw - 40px));max-height:70vh;display:flex;flex-direction:column;background:#fff;color:#111;border:1px solid #ddd;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.15);font:14px/1.45 system-ui,sans-serif}" +
      ".p[hidden],.l[hidden],.k[hidden]{display:none}.k{display:block;margin:0 10px 8px;padding:8px 12px;border-radius:6px;background:#1f4fb8;color:#fff;text-align:center;text-decoration:none;font-weight:600}.h{padding:12px 14px;font-weight:600;border-bottom:1px solid #eee}.m{flex:1;overflow:auto;padding:12px 14px}" +
      ".m div{margin:0 0 10px;padding:8px 10px;border-radius:8px;white-space:pre-wrap}.v{background:#f1f1f1;margin-left:30px!important}.a{background:#eef4ff;margin-right:30px!important}" +
      "form{display:flex;gap:6px;padding:10px;border-top:1px solid #eee}input{flex:1;padding:8px;border:1px solid #ccc;border-radius:6px;font:inherit}" +
      "form button{border:0;border-radius:6px;padding:8px 12px;background:#111;color:#fff;font:inherit;cursor:pointer}.n{font-size:11px;color:#666;padding:0 14px 8px}" +
      ".m .c{background:#fff;border:1px solid #e5e5e5;margin-right:30px!important;white-space:normal}.c b{display:block}.c span{color:#555;font-size:13px}.c a{display:inline-block;margin:6px 8px 0 0;color:#1f4fb8;font-weight:600;text-decoration:none}" +
      "</style>" +
      "<button class='b' type='button'>Chat</button>" +
      "<div class='p' role='dialog' hidden><div class='h'></div><div class='m' aria-live='polite'></div>" +
      "<form class='l' hidden><input type='email' required aria-label='Your email' placeholder='Your email'><button>Send</button></form>" +
      "<a class='k' hidden target='_blank' rel='noopener noreferrer'>Book a meeting</a>" +
      "<form class='f'><input required maxlength='500' aria-label='Your question' placeholder='Ask a question'><button>Send</button></form>" +
      "<div class='n'>AI assistant. Answers come from the company's published information.</div></div>";
    var q = function (sel) { return root.querySelector(sel); };
    var panel = q(".p"), log = q(".m"), ask = q(".f"), leave = q(".l"), book = q(".k"), conversation = null, last = "";
    function offerBooking(url) {
      if (typeof url !== "string" || url.indexOf("https://") !== 0) return;
      book.setAttribute("href", url);
      book.hidden = false;
    }
    book.addEventListener("click", function () { send("conversion", { n: "meeting_booking" }); });
    q(".h").textContent = cfg.brandName;
    panel.setAttribute("aria-label", "Chat with " + cfg.brandName);
    function add(kind, text) {
      var row = document.createElement("div");
      row.className = kind;
      row.textContent = text;
      log.appendChild(row);
      log.scrollTop = log.scrollHeight;
    }
    add("a", cfg.greeting);
    // C2.5: a suggested product, as text plus https links (never HTML from the server).
    function product(p) {
      if (!p || typeof p.title !== "string" || typeof p.url !== "string" || p.url.indexOf("https://") !== 0) return;
      var card = document.createElement("div");
      card.className = "c";
      var title = document.createElement("b");
      title.textContent = p.title;
      card.appendChild(title);
      if (typeof p.price === "string") { var price = document.createElement("span"); price.textContent = p.price; card.appendChild(price); }
      var view = document.createElement("a");
      view.href = p.url; view.textContent = "View"; view.target = "_top";
      view.addEventListener("click", function () { send("conversion", { n: "assistant_product_view" }); });
      card.appendChild(view);
      if (typeof p.cartUrl === "string" && p.cartUrl.indexOf("https://") === 0) {
        var cart = document.createElement("a");
        cart.href = p.cartUrl; cart.textContent = "Add to cart"; cart.target = "_top";
        cart.addEventListener("click", function () { commerce("add_to_cart"); });
        card.appendChild(cart);
      }
      log.appendChild(card);
      log.scrollTop = log.scrollHeight;
    }
    q(".b").addEventListener("click", function () { panel.hidden = !panel.hidden; if (!panel.hidden) ask.querySelector("input").focus(); });
    ask.addEventListener("submit", function (event) {
      event.preventDefault();
      var input = ask.querySelector("input"), text = input.value.trim();
      if (!text) return;
      input.value = ""; last = text; add("v", text);
      var body = { k: key, u: location.href, q: text };
      if (id) body.a = id;
      if (conversation) body.c = conversation;
      fetch(assistantEndpoint, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "text/plain" } })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) {
          if (!res.ok) { add("a", "Sorry, I can't answer right now. Leave your email and the team will reply."); leave.hidden = false; return; }
          conversation = res.j.conversationId;
          add("a", res.j.reply);
          if (Array.isArray(res.j.products)) res.j.products.slice(0, 3).forEach(product);
          if (res.j.offerContact) { leave.hidden = false; offerBooking(res.j.bookingUrl); }
        })
        .catch(function () { add("a", "Sorry, something went wrong."); });
    });
    leave.addEventListener("submit", function (event) {
      event.preventDefault();
      var email = leave.querySelector("input").value.trim();
      lead({ email: email, form: "AI assistant", message: last, fields: conversation ? { assistant_conversation: conversation } : {} });
      leave.hidden = true;
      add("a", "Thanks! The team will get back to you at " + email + ".");
    });
  }
  function assistantWidget() {
    if (!script.hasAttribute("data-assistant") || !window.fetch) return;
    fetch(assistantEndpoint + "?k=" + encodeURIComponent(key) + "&u=" + encodeURIComponent(location.href))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (cfg) { if (cfg && cfg.enabled) chat(cfg); })
      .catch(function () {});
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", assistantWidget); else assistantWidget();

  function aiAssistant() {
    var hosts = ${JSON.stringify(AI_HOSTS)}, names = ${JSON.stringify(AI_UTM_NAMES)};
    try {
      var host = document.referrer ? new URL(document.referrer).hostname.toLowerCase() : "";
      for (var h in hosts) if (host === h || host.slice(-h.length - 1) === "." + h) return hosts[h];
      var utm = (new URLSearchParams(location.search).get("utm_source") || "").toLowerCase();
      if (hosts[utm]) return hosts[utm];
      return names[utm.replace(/\\.(com|ai)$/, "")] || null;
    } catch (e) { return null; }
  }
  if (tracking && script.hasAttribute("data-meta-retarget")) {
    var assistantName = aiAssistant(), tries = 0;
    var firePixel = function () {
      if (typeof window.fbq === "function") { window.fbq("trackCustom", "AIAssistantVisit", { assistant: assistantName }); return; }
      if (++tries < 10) setTimeout(firePixel, 500);
    };
    if (assistantName) firePixel();
  }

  window.agp = {
    identify: function (email) { if (typeof email === "string" && email.indexOf("@") > 0) send("identify", { e: email }); },
    track: function (name) { send("conversion", { n: String(name || "conversion").slice(0, 100) }); },
    lead: lead,
    cart: function (value, currency) { commerce("add_to_cart", value, currency); },
    checkout: function (value, currency) { commerce("begin_checkout", value, currency); },
    purchase: function (order) {
      if (!order || order.orderId == null) return;
      commerce("purchase", order.value, order.currency, String(order.orderId).slice(0, 100));
    }
  };
  page();
})();
`;
}
