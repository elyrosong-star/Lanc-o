// Espace admin : connexion Supabase Auth + liste, stats, export CSV des inscrits
// La sécurité est assurée côté Supabase (RLS) : sans compte admin, l'API ne renvoie rien.
(function () {
  "use strict";
  window.__adminReady = true;

  var cfg = window.LEAD_CONFIG || {};
  var BASE = (cfg.SUPABASE_URL || "").replace(/\/$/, "");
  var KEY = cfg.SUPABASE_ANON_KEY;
  var TABLE = cfg.TABLE || "subscribers";
  var PAGE_FETCH = cfg.ADMIN_PAGE_SIZE || 1000;
  var PER_PAGE = 50;
  var STORE = "lead-admin-session";

  var $ = function (id) { return document.getElementById(id); };
  var session = null;
  var all = [];
  var filtered = [];
  var page = 0;

  // ---------- Session ----------
  function saveSession(s) {
    session = { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: Date.now() + (s.expires_in || 3600) * 1000, email: (s.user && s.user.email) || (session && session.email) };
    sessionStorage.setItem(STORE, JSON.stringify(session));
  }
  function clearSession() { session = null; sessionStorage.removeItem(STORE); }

  function auth(grant, body) {
    return fetch(BASE + "/auth/v1/token?grant_type=" + grant, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: KEY },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error(j.error_description || j.msg || j.message || "Erreur de connexion");
        saveSession(j);
      });
    });
  }

  function ensureFresh() {
    if (session && session.expires_at - Date.now() < 60000) return auth("refresh_token", { refresh_token: session.refresh_token });
    return Promise.resolve();
  }

  // Appel à l'API REST avec le jeton de l'admin connecté
  function api(path, opts, retried) {
    opts = opts || {};
    return ensureFresh().then(function () {
      var headers = Object.assign({ apikey: KEY, Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" }, opts.headers || {});
      return fetch(BASE + "/rest/v1/" + path, Object.assign({}, opts, { headers: headers }));
    }).then(function (r) {
      if (r.status === 401 && !retried) {
        return auth("refresh_token", { refresh_token: session.refresh_token }).then(function () { return api(path, opts, true); });
      }
      if (r.status === 401) { logout(); throw new Error("Session expirée"); }
      return r;
    });
  }

  // ---------- Connexion / déconnexion ----------
  $("login-form").addEventListener("submit", function (e) {
    e.preventDefault();
    $("login-err").textContent = "";
    if (!BASE || BASE.indexOf("TON-PROJET") !== -1) { $("login-err").textContent = "Remplis d'abord js/config.js avec tes infos Supabase."; return; }
    var btn = $("login-btn");
    btn.disabled = true; btn.textContent = "Connexion…";
    auth("password", { email: $("login-email").value.trim(), password: $("login-password").value })
      .then(checkAdmin)
      .catch(function (err) {
        $("login-err").textContent = /invalid/i.test(err.message) ? "Email ou mot de passe incorrect." : err.message;
      })
      .then(function () { btn.disabled = false; btn.textContent = "Se connecter"; });
  });

  function logout() {
    if (session) fetch(BASE + "/auth/v1/logout", { method: "POST", headers: { apikey: KEY, Authorization: "Bearer " + session.access_token } }).catch(function () {});
    clearSession();
    all = [];
    $("rows").textContent = "";
    $("dash-view").hidden = true;
    $("login-view").hidden = false;
  }
  $("logout-btn").addEventListener("click", logout);

  function checkAdmin() {
    return api("rpc/is_admin", { method: "POST", body: "{}" })
      .then(function (r) { return r.json(); })
      .then(function (ok) {
        if (ok !== true) { logout(); throw new Error("Ce compte n'a pas les droits admin. Lance supabase/admin.sql avec ton email."); }
        $("login-view").hidden = true;
        $("dash-view").hidden = false;
        $("who").textContent = session.email || "";
        return load();
      });
  }

  // ---------- Chargement des inscrits (par lots de 1000) ----------
  function load() {
    all = [];
    $("count-text").textContent = "Chargement…";
    function next(from) {
      return api(TABLE + "?select=id,email,prenom,nom,adresse,code_postal,ville,pays,objectif,source,created_at,completed_at,unsubscribed_at,consent_text&order=created_at.desc", {
        headers: { Range: from + "-" + (from + PAGE_FETCH - 1), "Range-Unit": "items" }
      }).then(function (r) {
        if (!r.ok) throw new Error("Lecture impossible (" + r.status + ")");
        return r.json();
      }).then(function (rows) {
        all = all.concat(rows);
        if (rows.length === PAGE_FETCH) return next(from + PAGE_FETCH);
      });
    }
    return next(0).then(function () { fillSources(); renderStats(); applyFilters(); })
      .catch(function (err) { toast(err.message); $("count-text").textContent = ""; });
  }
  $("reload-btn").addEventListener("click", load);

  // ---------- Statistiques ----------
  function renderStats() {
    var now = new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    var week = Date.now() - 7 * 864e5;
    var active = 0, t = 0, w = 0, unsub = 0, bySource = {};
    all.forEach(function (s) {
      var d = new Date(s.created_at).getTime();
      if (s.unsubscribed_at) { unsub++; return; }
      active++;
      if (d >= today) t++;
      if (d >= week) w++;
      var src = s.source || "(inconnue)";
      bySource[src] = (bySource[src] || 0) + 1;
    });
    $("t-active").textContent = fmt(active);
    $("t-today").textContent = fmt(t);
    $("t-week").textContent = fmt(w);
    $("t-unsub").textContent = fmt(unsub);

    var tb = $("sources");
    tb.textContent = "";
    var list = Object.keys(bySource).sort(function (a, b) { return bySource[b] - bySource[a]; });
    if (!list.length) { tb.appendChild(row([cell("Pas encore de données", "", 3)])); return; }
    list.forEach(function (src) {
      tb.appendChild(row([cell(src), cell(fmt(bySource[src]), "num"), cell(Math.round(bySource[src] / active * 100) + " %", "num")]));
    });
  }

  function fillSources() {
    var sel = $("f-source");
    var current = sel.value;
    var seen = {};
    all.forEach(function (s) { seen[s.source || ""] = true; });
    while (sel.options.length > 1) sel.remove(1);
    Object.keys(seen).sort().forEach(function (src) {
      var o = document.createElement("option");
      o.value = src; o.textContent = src || "(inconnue)";
      sel.appendChild(o);
    });
    sel.value = seen[current] ? current : "";
  }

  // ---------- Filtres + tableau ----------
  function applyFilters() {
    var q = $("q").value.trim().toLowerCase();
    var st = $("f-status").value;
    var src = $("f-source").value;
    filtered = all.filter(function (s) {
      if (st === "active" && s.unsubscribed_at) return false;
      if (st === "unsub" && !s.unsubscribed_at) return false;
      if (src && (s.source || "") !== src) return false;
      if (q && [s.email, s.prenom, s.nom, s.ville, s.code_postal, s.pays, paysNom(s.pays), s.objectif].join(" ").toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    page = 0;
    renderTable();
  }
  ["q", "f-status", "f-source"].forEach(function (id) { $(id).addEventListener("input", applyFilters); });

  function renderTable() {
    var tb = $("rows");
    tb.textContent = "";
    var pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
    if (page >= pages) page = pages - 1;
    filtered.slice(page * PER_PAGE, (page + 1) * PER_PAGE).forEach(function (s) {
      var status = document.createElement("span");
      status.className = "badge " + (s.unsubscribed_at ? "off" : "on");
      status.textContent = s.unsubscribed_at ? "Désinscrit" : "Actif";

      var actions = document.createElement("div");
      actions.className = "actions";
      actions.appendChild(button(s.unsubscribed_at ? "Réactiver" : "Désinscrire", "", function () { toggleUnsub(s); }));
      actions.appendChild(button("Supprimer", "danger", function () { remove(s); }));

      var c = cell(s.email, "email");
      c.title = "Consentement : " + (s.consent_text || "");
      tb.appendChild(row([
        cell(new Date(s.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })),
        c,
        cell([s.prenom, s.nom].filter(Boolean).join(" ") || "–", "hide-sm"),
        cell(paysNom(s.pays) || "–"),
        lieuCell(s),
        cell(s.objectif || "–", "hide-md"),
        cell(s.source || "–", "hide-lg"),
        nodeCell(status),
        nodeCell(actions)
      ]));
    });
    $("empty").hidden = filtered.length > 0;
    $("count-text").textContent = filtered.length ? fmt(filtered.length) + " résultat(s) · page " + (page + 1) + " / " + pages : "";
    $("prev-btn").disabled = page === 0;
    $("next-btn").disabled = page >= pages - 1;
  }
  $("prev-btn").addEventListener("click", function () { page--; renderTable(); });
  $("next-btn").addEventListener("click", function () { page++; renderTable(); });

  // ---------- Actions ----------
  function toggleUnsub(s) {
    var value = s.unsubscribed_at ? null : new Date().toISOString();
    api(TABLE + "?id=eq." + encodeURIComponent(s.id), { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ unsubscribed_at: value }) })
      .then(function (r) {
        if (!r.ok) throw new Error("Modification impossible (" + r.status + ")");
        s.unsubscribed_at = value;
        renderStats(); applyFilters();
        toast(value ? "Désinscrit" : "Réactivé");
      }).catch(function (e) { toast(e.message); });
  }

  function remove(s) {
    if (!window.confirm("Supprimer définitivement " + s.email + " ?\n(À utiliser pour une demande d'effacement RGPD.)")) return;
    api(TABLE + "?id=eq." + encodeURIComponent(s.id), { method: "DELETE", headers: { Prefer: "return=minimal" } })
      .then(function (r) {
        if (!r.ok) throw new Error("Suppression impossible (" + r.status + ")");
        all = all.filter(function (x) { return x.id !== s.id; });
        fillSources(); renderStats(); applyFilters();
        toast("Supprimé");
      }).catch(function (e) { toast(e.message); });
  }

  // Export CSV des lignes filtrées (compatible Excel, Brevo, MailerLite)
  $("csv-btn").addEventListener("click", function () {
    if (!filtered.length) { toast("Rien à exporter"); return; }
    var head = ["email", "prenom", "nom", "adresse", "code_postal", "ville", "pays", "objectif", "source", "date_inscription", "statut", "consentement"];
    var lines = [head.join(",")].concat(filtered.map(function (s) {
      return [s.email, s.prenom, s.nom, s.adresse, s.code_postal, s.ville, paysNom(s.pays), s.objectif, s.source, s.created_at, s.unsubscribed_at ? "desinscrit" : "actif", s.consent_text].map(function (v) { return csv(v == null ? "" : v); }).join(",");
    }));
    var blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "inscrits-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast(fmt(filtered.length) + " contact(s) exporté(s)");
  });

  $("copy-btn").addEventListener("click", function () {
    var text = filtered.map(function (s) { return s.email; }).join("\n");
    if (!text) { toast("Rien à copier"); return; }
    navigator.clipboard.writeText(text).then(function () { toast(fmt(filtered.length) + " email(s) copié(s)"); }, function () { toast("Copie impossible"); });
  });

  // ---------- Petits outils ----------
  function csv(v) {
    v = String(v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; // empêche l'injection de formules dans Excel
    return '"' + v.replace(/"/g, '""') + '"';
  }
  function fmt(n) { return n.toLocaleString("fr-FR"); }
  function row(cells) { var tr = document.createElement("tr"); cells.forEach(function (c) { tr.appendChild(c); }); return tr; }
  function cell(text, cls, span) { var td = document.createElement("td"); td.textContent = text; if (cls) td.className = cls; if (span) td.colSpan = span; return td; }
  function lieuCell(s) {
    var td = cell([s.code_postal, s.ville].filter(Boolean).join(" ") || "–", "hide-sm");
    if (s.adresse) td.title = s.adresse + ", " + [s.code_postal, s.ville, paysNom(s.pays)].filter(Boolean).join(" ");
    return td;
  }
  var PAYS = { FR: "France", BE: "Belgique", CH: "Suisse", CA: "Canada", LU: "Luxembourg", MC: "Monaco" };
  function paysNom(code) { return code ? (PAYS[code] || code) : ""; }
  function nodeCell(node) { var td = document.createElement("td"); td.appendChild(node); return td; }
  function button(label, cls, fn) { var b = document.createElement("button"); b.className = "btn small " + cls; b.textContent = label; b.addEventListener("click", fn); return b; }
  var toastTimer;
  function toast(text) { var t = $("toast"); t.textContent = text; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 2600); }

  // ---------- Reprise de session ----------
  try { session = JSON.parse(sessionStorage.getItem(STORE)); } catch (e) { session = null; }
  if (session && session.refresh_token) checkAdmin().catch(function () { logout(); });
})();
