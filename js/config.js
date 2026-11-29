// ⚙️ CONFIGURATION — à remplir une seule fois
// Où trouver ces valeurs : Supabase > ton projet > Project Settings > API
//   - SUPABASE_URL      = "Project URL"           (ex. https://abcd1234.supabase.co)
//   - SUPABASE_ANON_KEY = clé "publishable" (sb_publishable_...) ou ancienne clé "anon".
//     JAMAIS la clé "secret" (sb_secret_...) ni "service_role" !
//
// La clé "anon" peut être publique : grâce au fichier supabase/schema.sql,
// elle permet seulement d'AJOUTER un email, jamais de lire la liste.
window.LEAD_CONFIG = {
  SUPABASE_URL: "https://exrhoggcdloyuhcgpyrh.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_LLWGs2LJcZ5P3TbnAbyqQQ_17wRa4Pc",
  TABLE: "subscribers",
  SOURCE: "plan-7-jours", // ✏️ nom de ton lead magnet (utile si tu en crées plusieurs)
  THANK_YOU_PAGE: "merci.html",
  ADMIN_PAGE_SIZE: 1000 // nombre d'emails chargés par requête dans l'admin
};
