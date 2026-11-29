// Page de capture : animations + envoi du formulaire vers Supabase (API REST, sans librairie)
(function () {
  "use strict";
  window.__leadReady = true;

  var cfg = window.LEAD_CONFIG || {};
  var year = document.getElementById("year");
  if (year) year.textContent = new Date().getFullYear();

  // ---------- Animations d'apparition au scroll ----------
  var reveals = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.remove("pre"); io.unobserve(en.target); }
      });
    }, { threshold: 0.05 });
    reveals.forEach(function (el) {
      // On ne masque que ce qui est sous l'écran (pas de clignotement)
      if (el.getBoundingClientRect().top > window.innerHeight) { el.classList.add("pre"); io.observe(el); }
    });
    // Tout réapparaît pour l'impression
    window.addEventListener("beforeprint", function () { reveals.forEach(function (el) { el.classList.remove("pre"); }); });

    // Bouton collant mobile : visible seulement quand le formulaire est hors écran
    var sticky = document.getElementById("sticky-cta");
    var formZone = document.getElementById("inscription");
    if (sticky && formZone) {
      new IntersectionObserver(function (entries) {
        sticky.classList.toggle("show", !entries[0].isIntersecting && window.scrollY > 200);
      }).observe(formZone);
    }
  }

  // Les boutons "#inscription" placent le curseur directement dans le champ email
  document.querySelectorAll('a[href="#inscription"]').forEach(function (a) {
    a.addEventListener("click", function () {
      setTimeout(function () { var e = document.getElementById("email"); if (e) e.focus({ preventScroll: true }); }, 500);
    });
  });

  // ---------- Formulaire en 2 étapes ----------
  // Étape 1 : email + prénom + consentement => enregistré tout de suite (le lead n'est jamais perdu)
  // Étape 2 : infos facultatives (nom, téléphone, adresse…) => ajoutées à la même fiche
  var form = document.getElementById("lead-form");
  if (!form) return;
  var form2 = document.getElementById("lead-step2");
  var btn = document.getElementById("submit-btn");
  var msg = document.getElementById("form-msg");
  var btnLabel = btn.textContent;
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var BASE = (cfg.SUPABASE_URL || "").replace(/\/$/, "");
  var leadId = null;
  var prenom = "";

  function showError(el, text) { el.textContent = text; el.className = "msg error"; }

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = new Uint8Array(16); crypto.getRandomValues(b);
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join("");
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
  }

  function getSource() {
    var p = new URLSearchParams(window.location.search);
    var utm = p.get("utm_source") || p.get("src");
    return (cfg.SOURCE || "lead-magnet") + (utm ? ":" + utm.replace(/[^\w-]/g, "").slice(0, 40) : "");
  }

  function goThankYou() {
    window.location.href = cfg.THANK_YOU_PAGE + (prenom ? "?prenom=" + encodeURIComponent(prenom) : "");
  }

  function post(path, body) {
    return fetch(BASE + "/rest/v1/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: cfg.SUPABASE_ANON_KEY, Prefer: "return=minimal" },
      body: JSON.stringify(body)
    });
  }

  function explain(res) {
    return res.text().then(function (t) {
      console.error("Supabase", res.status, t);
      if (res.status === 404 || /PGRST20|does not exist|Could not find/.test(t)) throw new Error("Base pas à jour : relance supabase/schema.sql dans Supabase.");
      if (res.status === 401 || res.status === 403) throw new Error("Accès refusé : vérifie la clé dans js/config.js et relance schema.sql.");
      throw new Error("");
    });
  }

  // ----- Étape 1 -----
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    msg.textContent = ""; msg.className = "msg";

    var email = form.email.value.trim().toLowerCase();
    prenom = form.prenom.value.trim();

    if (form.site_web.value) { goThankYou(); return; } // robot
    if (!EMAIL_RE.test(email)) { showError(msg, "Entre une adresse email valide."); form.email.focus(); return; }
    if (!form.consent.checked) { showError(msg, "Coche la case pour recevoir ton plan gratuit."); return; }
    if (!BASE || BASE.indexOf("TON-PROJET") !== -1) { showError(msg, "Configuration manquante : remplis js/config.js avec tes infos Supabase."); return; }

    btn.disabled = true; btn.textContent = "Un instant…";
    var id = uuid();

    post(cfg.TABLE, {
      id: id,
      email: email,
      prenom: prenom || null,
      consent: true,
      consent_text: document.getElementById("consent-text").textContent.trim(),
      source: getSource()
    })
      .then(function (res) {
        if (res.status === 409) { goThankYou(); return; }        // déjà inscrit : on donne le cadeau
        if (!res.ok) return explain(res);
        leadId = id;
        if (!form2) { goThankYou(); return; }
        // Passage à l'étape 2
        form.hidden = true;
        var head = document.getElementById("step1-head"); if (head) head.hidden = true;
        form2.hidden = false;
        var first = document.getElementById("nom"); if (first) first.focus();
      })
      .catch(function (err) {
        showError(msg, (err && !(err instanceof TypeError) && err.message) || "Oups, un problème est survenu. Réessaie dans un instant.");
        btn.disabled = false; btn.textContent = btnLabel;
      });
  });

  // ----- Étape 2 (facultative) -----
  if (form2) {
    var btn2 = document.getElementById("step2-btn");
    var skip = document.getElementById("skip-step2");
    if (skip) skip.addEventListener("click", function (e) { e.preventDefault(); goThankYou(); });

    form2.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = function (name) { var el = form2.elements[name]; return el ? el.value.trim() : ""; };
      var data = { nom: v("nom"), telephone: v("telephone"), adresse: v("adresse"), code_postal: v("code_postal"), ville: v("ville"), pays: v("pays"), objectif: v("objectif") };
      var filled = Object.keys(data).some(function (k) { return data[k] && !(k === "pays" && data[k] === "France"); });
      if (!filled || !leadId) { goThankYou(); return; }

      btn2.disabled = true; btn2.textContent = "Un instant…";
      post("rpc/complete_lead", {
        p_id: leadId, p_nom: data.nom, p_telephone: data.telephone, p_adresse: data.adresse,
        p_code_postal: data.code_postal, p_ville: data.ville, p_pays: data.pays, p_objectif: data.objectif
      })
        .then(function (res) { if (!res.ok) return explain(res); })
        .catch(function (err) { console.error(err); }) // l'email est déjà enregistré : on ne bloque jamais l'accès au cadeau
        .then(goThankYou);
    });
  }
})();
