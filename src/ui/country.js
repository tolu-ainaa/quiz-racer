let names = null;
try {
  names = new Intl.DisplayNames(['en'], { type: 'region' });
} catch { /* very old browser: show the code instead */ }

/** "BR" → { flag, name }, or null when Cloudflare couldn't tell. */
export function country(code) {
  if (!/^[A-Z]{2}$/.test(code ?? '') || code === 'XX') return null;
  const flag = String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
  return { flag, name: names?.of(code) ?? code };
}
