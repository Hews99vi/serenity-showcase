// Structural checks only. Supabase verifies the token and enforces permissions.
export function validPublicConfig(url, key) {
  if (!url || !key) return false;
  try {
    const endpoint = new URL(url);
    const project = endpoint.hostname.split(".")[0];
    if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(url)) return false;
    if (/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key)) return true;

    const parts = key.split(".");
    if (parts.length !== 3 || !parts.every(part => /^[a-zA-Z0-9_-]+$/.test(part))) return false;
    const claims = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    return claims.role === "anon" && claims.ref === project &&
      Number.isFinite(claims.exp) && claims.exp * 1000 > Date.now();
  } catch {
    return false;
  }
}
