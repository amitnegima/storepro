const types = {'.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8'};

export function assetPath(path) {
  if (path === '/') return '/index.html';
  if (path === '/driver' || path === '/driver/') return '/driver/index.html';
  return path;
}

export function assetHeaders(path) {
  const type = types[path.slice(path.lastIndexOf('.'))] || 'application/octet-stream';
  const headers = {'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
    'Cache-Control': path.startsWith('/vendor/') ? 'public, max-age=31536000, immutable' : 'no-cache'};
  if (type.startsWith('text/html')) {
    headers['Content-Security-Policy'] = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'self'";
    headers['X-Frame-Options'] = 'SAMEORIGIN';
    headers['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=()';
  }
  return headers;
}
