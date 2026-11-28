# Lucid Touch · backend

Next.js (API) + PostgreSQL + Drizzle ORM. La maqueta visual está en `../maqueta`.

## Puesta en marcha local
1. `cp .env.example .env.local` y completar `DATABASE_URL`, `AUTH_SECRET` (`openssl rand -hex 32`), `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
2. `npm install`
3. `npm run db:migrate` · `npm run db:seed` (crea la cuenta admin, ajustes y precios de ejemplo)
4. `npm run dev` · `npm test` (los tests usan la base `TEST_DATABASE_URL`, por defecto `lucidtouch_test`)

## Cambios en la base
Editar `src/db/schema.ts`, luego `npm run db:generate` y `npm run db:migrate`.

## Emails
Con `RESEND_API_KEY` se envían por Resend. Sin la key solo se guardan en la tabla `email_logs` (modo desarrollo).

## Estado
- [x] Fase 1: base de datos, registro, login, sesión, recuperar y cambiar contraseña, emails y avisos a la admin
- [ ] Fase 2: precios, productos, landing, ajustes, pedidos (estados, pagos, historial)
- [ ] Fase 3: tableros de inspo, imágenes, IA (Gemini), plantillas y novedades por email
- [ ] Fase 4: métricas, conectar el frontend, despliegue
