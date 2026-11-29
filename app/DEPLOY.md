# Cómo publicar Lucid Touch

Todo se hace desde páginas web, sin instalar nada. Tiempo estimado: 1 hora.

## 1. Base de datos (Supabase o Neon)
1. Crear un proyecto en **supabase.com** (o **neon.tech**) y elegir la región más cercana (São Paulo).
2. Copiar dos links de conexión desde *Project Settings → Database*:
   - **Directo** (puerto 5432): se usa una sola vez para crear las tablas.
   - **Pooler / transaction** (puerto 6543): es el que usa la app publicada.
3. Guardar la contraseña de la base en un lugar seguro.

## 2. Crear las tablas y la cuenta de Ameli (una sola vez)
> Las actualizaciones posteriores de la base de datos se aplican solas en cada publicación de Vercel (el comando `vercel-build` corre las migraciones antes de compilar). En el registro del build tiene que aparecer *Migraciones aplicadas ✓*.

Desde una computadora con Node 22 (o un Codespace de GitHub):
```
cd app && npm install
DATABASE_URL="<link DIRECTO>" npm run db:migrate
DATABASE_URL="<link DIRECTO>" AUTH_SECRET="cualquier-texto-de-32-letras-o-mas" \
  ADMIN_EMAIL="email-de-ameli@..." ADMIN_PASSWORD="una-clave-larga" npm run db:seed
```
Después Ameli entra con ese email y esa clave, y la cambia desde **Ajustes**. (Con `-- --demo` se cargan productos de ejemplo.)

## 3. Emails
**Opción A: con una cuenta de Gmail (la más simple, no necesita dominio).**
1. En la cuenta de Google que va a enviar los emails, activá la **verificación en dos pasos** (myaccount.google.com/security).
2. Entrá a **myaccount.google.com/apppasswords** y creá una *contraseña de aplicación* (nombre: "Lucid Touch"). Copiá las 16 letras.
3. En Vercel cargá: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER=tu-email@gmail.com`, `SMTP_PASS=<las 16 letras>` (tipo Secret) y, si querés, `MAIL_FROM=Lucid Touch <tu-email@gmail.com>`. Después, *Redeploy*.
- Límites: Gmail permite unos 500 emails por día y los emails salen con tu dirección de Gmail. Para novedades a muchas clientas conviene la opción B.

**Opción B: Resend (más profesional).**
1. Crear cuenta en **resend.com** y **verificar un dominio** (sin dominio solo se puede enviar a tu propio email).
2. Crear una *API key* y definir `MAIL_FROM`, por ejemplo `Lucid Touch <hola@tudominio.com>`.

## 4. IA (Google AI Studio)
Entrar a **aistudio.google.com**, crear una *API key* y activar facturación solo si se supera el cupo gratuito. El gasto lo controla el límite diario por clienta (Ajustes → "Diseños con IA por clienta por día").

## 5. Publicar la app
- **Vercel** (vercel.com → *Add New Project* → importar este repositorio):
  - *Root Directory*: `app`
  - Variables de entorno (*Settings → Environment Variables*):

| Variable | Valor |
|---|---|
| `DATABASE_URL` | link **pooler** de Supabase/Neon |
| `AUTH_SECRET` | texto aleatorio de 32+ letras (`openssl rand -hex 32`). **No cambiarlo después** (cierra todas las sesiones) |
| `APP_URL` | la dirección pública, ej. `https://lucidtouch.com` |
| `RESEND_API_KEY` | la key de Resend |
| `MAIL_FROM` | remitente verificado |
| `GEMINI_API_KEY` | la key de Google AI Studio |

- ⚠️ El plan gratuito de Vercel (*Hobby*) **no permite uso comercial**. Para un negocio hace falta el plan *Pro* (~20 USD/mes) o un servicio equivalente (Render, Railway, Fly.io, ~5–7 USD/mes).
- **Dominio propio**: *Settings → Domains* (≈10–15 USD/año). Después actualizar `APP_URL`.

## 6. Checklist antes de lanzar
- [ ] Registrarse como clienta de prueba, hacer un pedido y ver que llegan los emails (clienta y Ameli).
- [ ] Probar "Olvidé mi contraseña".
- [ ] Cargar precios, productos, categorías, preguntas frecuentes y guía de talles reales.
- [ ] Completar en Ajustes el WhatsApp (con código de país, sin +), el alias y el email de avisos.
- [ ] Probar generar un diseño con IA y analizar una foto.
- [ ] Descargar el catálogo PDF y revisarlo.
- [ ] Activar copias de seguridad de la base (Supabase Pro las incluye; en el plan gratuito, exportar de vez en cuando).

## Costos orientativos (mensuales)
Base de datos gratis → ~25 USD · Hosting 0 → 20 USD · Emails gratis hasta 3.000/mes · IA: centavos por imagen, acotado por el límite diario · Dominio ≈1 USD.

## Datos que se guardan
Nombre, email y contraseña cifrada de cada clienta, sus pedidos, tableros e imágenes. Conviene publicar una política de privacidad y pedir permiso de un adulto si hay menores (la app ya pide aceptar los términos al registrarse).
