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

  // ---------- Formulaire ----------
  var form = document.getElementById("lead-form");
  if (!form) return;
  var btn = document.getElementById("submit-btn");
  var msg = document.getElementById("form-msg");
  var btnLabel = btn.textContent;
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function showError(text) { msg.textContent = text; msg.className = "msg error"; }

  function getSource() {
    // ?utm_source=tiktok dans ton lien => tu sais d'où viennent tes inscrits
    var p = new URLSearchParams(window.location.search);
    var utm = p.get("utm_source") || p.get("src");
    return (cfg.SOURCE || "lead-magnet") + (utm ? ":" + utm.replace(/[^\w-]/g, "").slice(0, 40) : "");
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    msg.textContent = "";
    msg.className = "msg";

    var email = form.email.value.trim().toLowerCase();
    var prenom = form.prenom.value.trim();

    if (form.site_web.value) { window.location.href = cfg.THANK_YOU_PAGE; return; } // robot
    if (!EMAIL_RE.test(email)) { showError("Entre une adresse email valide."); form.email.focus(); return; }
    if (!form.consent.checked) { showError("Coche la case pour recevoir ton plan gratuit."); return; }
    if (!cfg.SUPABASE_URL || cfg.SUPABASE_URL.indexOf("TON-PROJET") !== -1) {
      showError("Configuration manquante : remplis js/config.js avec tes infos Supabase.");
      return;
    }

    btn.disabled = true;
    btn.textContent = "Un instant…";

    fetch(cfg.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/" + cfg.TABLE, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: cfg.SUPABASE_ANON_KEY, // suffit pour les clés "publishable" comme pour les anciennes clés "anon"
        Prefer: "return=minimal"
      },
      body: JSON.stringify({
        email: email,
        prenom: prenom || null,
        consent: true,
        consent_text: document.getElementById("consent-text").textContent.trim(),
        source: getSource()
      })
    })
      .then(function (res) {
        // 201 = nouvel inscrit, 409 = déjà inscrit : dans les deux cas, on donne le cadeau
        if (res.ok || res.status === 409) {
          window.location.href = cfg.THANK_YOU_PAGE + (prenom ? "?prenom=" + encodeURIComponent(prenom) : "");
          return;
        }
        return res.text().then(function (t) {
          console.error("Supabase", res.status, t);
          // Messages clairs pour toi pendant la mise en place
          if (res.status === 404 || /PGRST205|does not exist/.test(t)) throw new Error("La table est introuvable : lance supabase/schema.sql dans Supabase.");
          if (res.status === 401 || res.status === 403) throw new Error("Accès refusé : vérifie la clé dans js/config.js et relance schema.sql.");
          throw new Error("");
        });
      })
      .catch(function (err) {
        showError((err && !(err instanceof TypeError) && err.message) || "Oups, un problème est survenu. Réessaie dans un instant.");
        btn.disabled = false;
        btn.textContent = btnLabel;
      });
  });
})();
