# Configuración de base de datos y login (Regiduría)

Esta versión usa **PostgreSQL + Prisma** y autenticación por **usuario/email + contraseña** con sesión en cookie.

## 1) Requisitos

- Node.js 20+
- Una base de datos PostgreSQL accesible (local, Neon, Vercel Postgres, Supabase Postgres, etc.)

## 2) Variables de entorno

Copia `.env.example` a `.env` y rellena los valores:

```bash
cp .env.example .env
```

Variables:

- `DATABASE_URL`: cadena de conexión PostgreSQL.
- `AUTH_SECRET`: secreto largo y aleatorio para firmar sesiones. Genera uno con:
  ```bash
  openssl rand -base64 32
  ```
- `SEED_USER_EMAIL`: email del usuario inicial (por defecto `admin@regiduria.local`).
- `SEED_USER_NAME`: nombre de usuario inicial (por defecto `admin`).
- `SEED_USER_PASSWORD`: contraseña del usuario inicial. **Cámbiala antes de usarlo en serio.**
- `BLOB_READ_WRITE_TOKEN` (opcional): store privado de Vercel Blob para los PDFs. Sin él se guardan en Postgres.
- `PDF_USER_QUOTA_BYTES` (opcional): cuota total de PDFs por propietario (500 MB por defecto).
- `RESEND_API_KEY`, `EMAIL_FROM` y `APP_URL` (opcional): envío de invitaciones. Sin clave, el enlace se registra en el log y se devuelve para compartirlo a mano.

> No subas `.env` a GitHub. Ya está ignorado por `.gitignore`.

## 3) Instalar dependencias y preparar BD

```bash
npm install
npx prisma generate
npx prisma migrate deploy
npm run db:seed
```

Esto crea las tablas y el usuario inicial. Para local con Docker puedes usar `npm run db:local:up` y `npm run db:local:setup`, que fuerzan la URL local.

## 4) Arrancar en local

```bash
npm run dev
```

Abre `http://localhost:3000/login`.

## 5) Despliegue en Vercel

1. En Vercel, entra al proyecto > **Settings > Environment Variables** y añade:
   - `DATABASE_URL`
   - `AUTH_SECRET`
   - `BLOB_READ_WRITE_TOKEN` (recomendado)
   - `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL` (opcional)
   - `SEED_USER_EMAIL`, `SEED_USER_NAME`, `SEED_USER_PASSWORD` (solo para el seed inicial)
2. Usa una BD Postgres gestionada (Neon o Vercel Postgres). Copia su URL en `DATABASE_URL`.
3. Despliega. En el build, Vercel ejecutará `npm run build`; asegúrate de que la BD es accesible.
4. Aplica migraciones en la BD de producción desde tu máquina (con `DATABASE_URL` apuntando a producción) o desde un job:
   ```bash
   npx prisma migrate deploy
   npm run db:seed
   ```
   Tras crear el usuario inicial, puedes eliminar `SEED_USER_PASSWORD` de las variables de Vercel.

### Variables en Vercel: detalles importantes

- Crea `DATABASE_URL` y `AUTH_SECRET` con tipo **Secret** (solo escritura: nadie puede leer su valor después) y marca **Production**, **Preview** y **Development**.
- Las variables **no se aplican a despliegues ya construidos**: tras añadirlas o cambiarlas hay que **Redeploy**.
- `AUTH_SECRET` puede ser distinto en producción y en local; solo invalida cookies viejas.
- Dominio de producción: `https://regiduria-lime.vercel.app`.
- No asignes el dominio con `vercel alias set`: eso lo "fija" a un deployment concreto y los siguientes despliegues no lo actualizan. Si pasa, usa `vercel promote <deployment>` o el botón **Promote to Production** del panel.
- `.vercelignore` evita que un `vercel` manual suba `.env` al deployment.

## 6) Gestión de usuarios

No hay registro público: los usuarios se crean desde la terminal, así mantienes el control de quién puede entrar.

```bash
# Listar usuarios
npm run user:list

# Crear usuario (email opcional; por defecto usuario@regiduria.local)
npm run user:create -- invitado TU_CONTRASENA

# Cambiar contraseña (cierra las sesiones abiertas de ese usuario)
npm run user:password -- invitado nuevaContrasena

# Eliminar usuario y todos sus datos (pide confirmación escrita)
npm run user:delete -- invitado
```

El propietario de una obra puede compartirla desde **Acceso** en `/proyectos`: invita por email a una cuenta ya existente, asigna departamento y decide si puede editar. El propietario conserva el control total; los miembros editan solo los cues de su departamento y pueden lanzar cues en modo función.

## 7) Notas de seguridad / estado actual

- Cada usuario ve sus propios proyectos y aquellos en los que es miembro. La gestión de accesos (invitar, cambiar, quitar) es exclusiva del propietario.
- Las cuentas se crean solo desde terminal; no hay registro público ni creación de usuarios desde la interfaz.
- El login limita a 5 intentos fallidos por IP + identificador en 15 minutos; el bloqueo dura otros 15 minutos y se guarda en la tabla `LoginAttempt`.
- Los PDFs se guardan en Vercel Blob privado con URLs firmadas temporales. Sin `BLOB_READ_WRITE_TOKEN` se guardan como bytes en Postgres (`ScriptDocument.pdfData`) para desarrollo local.
- Para mover PDFs antiguos al Blob: `npm run pdf:backfill` (simulación) y `npm run pdf:backfill -- --apply`.
- Cambiar `AUTH_SECRET` invalida todas las cookies de sesión: los usuarios deberán volver a entrar.
