function need(name: string): string {
  const v = process.env[name]
  if (!v) throw new Error(`Falta la variable de entorno ${name}`)
  return v
}
export const env = {
  get databaseUrl() { return need('DATABASE_URL') },
  get authSecret() {
    const v = need('AUTH_SECRET')
    if (v.length < 32) throw new Error('AUTH_SECRET debe tener al menos 32 caracteres')
    return v
  },
  get appUrl() { return (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '') },
  get resendKey() { return process.env.RESEND_API_KEY || '' },
  // Envío por SMTP (por ejemplo una cuenta de Gmail con "contraseña de aplicación"). Tiene prioridad sobre Resend.
  get smtpHost() { return process.env.SMTP_HOST || '' },
  get smtpPort() { return Number(process.env.SMTP_PORT || 465) },
  get smtpUser() { return process.env.SMTP_USER || '' },
  get smtpPass() { return process.env.SMTP_PASS || '' },
  get mailFrom() { return process.env.MAIL_FROM || (process.env.SMTP_USER ? `Lucid Touch <${process.env.SMTP_USER}>` : 'Lucid Touch <onboarding@resend.dev>') },
}
