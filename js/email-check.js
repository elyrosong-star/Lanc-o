// Vérification des emails : format, fautes de frappe, emails jetables, et domaine
// capable de recevoir des mails (enregistrement MX vérifié via le DNS public).
// Le blocage des emails jetables est AUSSI fait côté Supabase (impossible à contourner).
(function () {
  "use strict";

  var FORMAT = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,24}$/;

  // Domaines jetables / temporaires (la même liste est dans Supabase : table blocked_domains)
  var DISPOSABLE = ["10minemail.com", "10minutemail.co.uk", "10minutemail.com", "10minutemail.net", "1secmail.com", "1secmail.net", "1secmail.org", "20minutemail.com", "armyspy.com", "burnermail.io", "byom.de", "cool.fr.nf", "courriel.fr.nf", "crazymailing.com", "cuvox.de", "dayrep.com", "discard.email", "discardmail.com", "dispostable.com", "dropmail.me", "einrot.com", "emailfake.com", "emailondeck.com", "fakeinbox.com", "fakemail.net", "fakemailgenerator.com", "fleckens.hu", "getnada.com", "grr.la", "guerrillamail.biz", "guerrillamail.com", "guerrillamail.de", "guerrillamail.net", "guerrillamail.org", "guerrillamailblock.com", "gustr.com", "harakirimail.com", "inboxkitten.com", "jetable.com", "jetable.fr.nf", "jetable.net", "jetable.org", "jourrapide.com", "mail.gw", "mail.tm", "mailcatch.com", "maildrop.cc", "mailinator.com", "mailinator.net", "mailinator.org", "mailnesia.com", "mailpoof.com", "mailtemp.net", "mega.zik.dj", "mintemail.com", "minuteinbox.com", "moakt.com", "mohmal.com", "moncourrier.fr.nf", "monemail.fr.nf", "monmail.fr.nf", "mvrht.net", "mytrashmail.com", "nada.email", "nomail.xl.cx", "nospam.ze.tc", "pokemail.net", "rhyta.com", "sharklasers.com", "spam4.me", "spambox.us", "spamex.com", "spamgourmet.com", "speed.1s.fr", "superrito.com", "teleworm.us", "temp-mail.io", "temp-mail.org", "tempail.com", "tempmail.com", "tempmail.net", "tempmailo.com", "tempr.email", "throwawaymail.com", "tmails.net", "tmpmail.net", "tmpmail.org", "trash-mail.com", "trashmail.com", "trashmail.de", "trashmail.fr", "trashmail.net", "yopmail.com", "yopmail.fr", "yopmail.net"];

  // Fautes de frappe fréquentes => correction proposée
  var TYPOS = {
    "gmial.com": "gmail.com", "gmai.com": "gmail.com", "gmal.com": "gmail.com", "gamil.com": "gmail.com",
    "gnail.com": "gmail.com", "gmail.co": "gmail.com", "gmail.fr": "gmail.com", "gmaill.com": "gmail.com",
    "gmail.cm": "gmail.com", "gmeil.com": "gmail.com", "gmali.com": "gmail.com",
    "hotmial.com": "hotmail.com", "hotmal.com": "hotmail.com", "hotmai.com": "hotmail.com", "hotmail.co": "hotmail.com",
    "hotmial.fr": "hotmail.fr", "hotmal.fr": "hotmail.fr", "hotmai.fr": "hotmail.fr", "homail.fr": "hotmail.fr",
    "outlok.com": "outlook.com", "outllok.com": "outlook.com", "outlook.co": "outlook.com", "outlok.fr": "outlook.fr",
    "yaho.fr": "yahoo.fr", "yahooo.fr": "yahoo.fr", "yahou.fr": "yahoo.fr", "yaho.com": "yahoo.com", "yahooo.com": "yahoo.com",
    "iclod.com": "icloud.com", "icloud.fr": "icloud.com", "iclould.com": "icloud.com",
    "orange.f": "orange.fr", "orage.fr": "orange.fr", "wanadoo.f": "wanadoo.fr", "wanado.fr": "wanadoo.fr",
    "free.f": "free.fr", "fre.fr": "free.fr", "laposte.fr": "laposte.net", "laposte.ne": "laposte.net",
    "sfr.f": "sfr.fr", "skynet.b": "skynet.be", "videotron.c": "videotron.ca", "bluewin.c": "bluewin.ch"
  };
  var TLD_TYPOS = { con: "com", cmo: "com", ocm: "com", vom: "com", comm: "com", fe: "fr", ft: "fr", frr: "fr", nett: "net", nte: "net" };

  var cache = {};

  function isDisposable(domain) {
    return DISPOSABLE.some(function (d) { return domain === d || domain.slice(-(d.length + 1)) === "." + d; });
  }

  function suggestion(email) {
    email = String(email || "").trim().toLowerCase();
    var at = email.lastIndexOf("@");
    if (at < 1) return null;
    var user = email.slice(0, at), domain = email.slice(at + 1);
    if (TYPOS[domain]) return user + "@" + TYPOS[domain];
    var dot = domain.lastIndexOf(".");
    var tld = domain.slice(dot + 1);
    if (dot > 0 && TLD_TYPOS[tld]) return user + "@" + domain.slice(0, dot) + "." + TLD_TYPOS[tld];
    return null;
  }

  function withTimeout(promise, ms) {
    return Promise.race([promise, new Promise(function (_, rej) { setTimeout(function () { rej(new Error("timeout")); }, ms); })]);
  }

  // Le domaine a-t-il un serveur de réception d'emails (MX) ?
  // true = oui, false = non, null = impossible de vérifier (on ne bloque pas).
  function hasMx(domain) {
    if (domain in cache) return Promise.resolve(cache[domain]);
    function ask(url) {
      return withTimeout(fetch(url, { headers: { accept: "application/dns-json" } }), 4000)
        .then(function (r) { if (!r.ok) throw new Error("dns"); return r.json(); });
    }
    var q = "?name=" + encodeURIComponent(domain) + "&type=MX";
    return ask("https://cloudflare-dns.com/dns-query" + q)
      .catch(function () { return ask("https://dns.google/resolve" + q); })
      .then(function (j) {
        var ok;
        if (j.Status === 3) ok = false;                 // le domaine n'existe pas
        else if (j.Status !== 0) ok = null;             // erreur DNS : on ne bloque pas
        else {
          var mx = (j.Answer || []).filter(function (a) { return a.type === 15; });
          // aucun MX, ou "MX nul" (0 .) = le domaine refuse tout email
          ok = mx.length > 0 && !mx.every(function (a) { return /^0\s+\.?$/.test(String(a.data).trim()); });
        }
        cache[domain] = ok;
        return ok;
      })
      .catch(function () { return null; });
  }

  // Vérification complète. Résultat : { ok: bool, message: "...", suggestion: "..." }
  function check(raw) {
    var email = String(raw || "").trim().toLowerCase();
    if (!FORMAT.test(email) || email.indexOf("..") !== -1) return Promise.resolve({ ok: false, message: "Cette adresse email n'est pas valide." });
    var domain = email.split("@")[1];
    if (isDisposable(domain)) return Promise.resolve({ ok: false, message: "Les adresses email temporaires ne sont pas acceptées. Utilise ta vraie adresse." });
    var sugg = suggestion(email);
    return hasMx(domain).then(function (mx) {
      if (mx === false) return { ok: false, message: "Le domaine « " + domain + " » ne reçoit pas d'emails. Vérifie ton adresse.", suggestion: sugg };
      return { ok: true, suggestion: sugg };
    });
  }

  window.EmailCheck = { check: check, suggestion: suggestion };
})();
