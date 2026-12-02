import { fileURLToPath, URL } from 'node:url';

const WEB_DIRECTORY = fileURLToPath(new URL('../web/', import.meta.url));
const POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

/** Callers pass fixed filenames only, never a request path. */
export function sendDemoAsset(response, filename) {
  response.set({
    'Content-Security-Policy': POLICY + (filename === 'display.html' ? "; img-src 'self'" : ''),
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  });
  return response.sendFile(filename, {
    root: WEB_DIRECTORY, dotfiles: 'deny', cacheControl: false, lastModified: false,
  });
}
