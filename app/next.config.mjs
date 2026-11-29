const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
]

export default {
  poweredByHeader: false,
  serverExternalPackages: ['pdfkit'],
  // pdfkit carga sus fuentes con require() dinámico: sin esto Vercel no las incluye y el PDF falla (Cannot find module './standard-fonts/Helvetica.cjs')
  outputFileTracingIncludes: { '/api/catalog.pdf': ['./node_modules/pdfkit/js/standard-fonts/**/*', './node_modules/pdfkit/js/data/**/*'] },
  async headers() { return [{ source: '/:path*', headers: securityHeaders }] },
  // La app web (un solo archivo) responde en cualquier ruta que no sea /api (p. ej. /pedido/LT-0001 o /reset)
  async rewrites() { return { beforeFiles: [], afterFiles: [], fallback: [{ source: '/:path((?!api/|_next/).*)', destination: '/app.html' }] } },
}
