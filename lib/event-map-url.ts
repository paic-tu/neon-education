export function safeEventMapUrl(value: string | null | undefined): string | null {
  if (!value?.trim() || value.length > 2048) return null
  try {
    const url = new URL(value.trim())
    if (url.protocol !== "https:" || url.username || url.password) return null
    const googleMap = url.hostname === "maps.app.goo.gl"
      || url.hostname === "maps.google.com"
      || (["google.com", "www.google.com"].includes(url.hostname) && /^\/maps(?:\/|$)/.test(url.pathname))
      || (url.hostname === "goo.gl" && url.pathname.startsWith("/maps/"))
    return googleMap ? value.trim() : null
  } catch {
    return null
  }
}
