# Lucid Touch · backend

Next.js (API) + PostgreSQL + Drizzle ORM. La maqueta visual está en `../maqueta`.

## Puesta en marcha local
1. `cp .env.example .env.local` y completar `DATABASE_URL`, `AUTH_SECRET` (`openssl rand -hex 32`), `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
2. `npm install`
3. `npm run db:migrate` · `npm run db:seed` (crea la cuenta admin, ajustes, precios y preguntas de ejemplo; con `-- --demo` también categorías y productos)
4. `npm run dev` (abre http://localhost:3000) · `npm test` (los tests usan la base `TEST_DATABASE_URL`, por defecto `lucidtouch_test`)

## Cambios en la base
Editar `src/db/schema.ts`, luego `npm run db:generate` y `npm run db:migrate`.

## Emails
Con `RESEND_API_KEY` se envían por Resend. Sin la key solo se guardan en la tabla `email_logs` (modo desarrollo).

## Estado
- [x] Fase 1: base de datos, registro, login, sesión, recuperar y cambiar contraseña, emails y avisos a la admin
- [x] Fase 2: precios, categorías, productos, preguntas frecuentes, guía de talles, inicio editable, ajustes, pedidos (estados, pagos, historial, emails) y catálogo PDF tipo revista (`GET /api/catalog.pdf`)
- [x] Fase 3: subida de imágenes, tableros de inspo, clientas e inspos para la admin, soporte, IA con Gemini (analizar diseño + precio, generar diseño, límite diario), plantillas de email editables y novedades con baja
- [x] Fase 4: métricas del dashboard, pantallas conectadas al servidor (`public/app.html`), cabeceras de seguridad, CI y guía de publicación (`DEPLOY.md`)
