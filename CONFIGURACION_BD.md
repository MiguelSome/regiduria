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

> No subas `.env` a GitHub. Ya está ignorado por `.gitignore`.

## 3) Instalar dependencias y preparar BD

```bash
npm install
npx prisma generate
npx prisma migrate dev --name init
npm run db:seed
```

Esto crea las tablas y el usuario inicial.

## 4) Arrancar en local

```bash
npm run dev
```

Abre `http://localhost:3000/login`.

## 5) Despliegue en Vercel

1. En Vercel, entra al proyecto > **Settings > Environment Variables** y añade:
   - `DATABASE_URL`
   - `AUTH_SECRET`
   - `SEED_USER_EMAIL` (opcional)
   - `SEED_USER_NAME` (opcional)
   - `SEED_USER_PASSWORD` (opcional, recomendado solo para el seed inicial)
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

# Eliminar usuario y todos sus datos
npm run user:delete -- invitado
```

Cada usuario solo ve sus propios proyectos: la cuenta `invitado` no puede ver los proyectos de la cuenta principal.

## 7) Notas de seguridad / estado actual

- Los proyectos son **por cuenta de usuario**: cada usuario solo ve sus propios proyectos.
- La opción de crear usuarios desde la UI **no está visible** todavía (por control de acceso). El seed crea el primer usuario.
- La base local Dexie antigua no se migra automáticamente; se empieza con BD limpia.
- Los PDFs se guardan como bytes en Postgres (`ScriptDocument.pdfData`). Para mucho volumen, conviene moverlos a S3/Blob storage más adelante.
- La función "Compartir proyecto" entre usuarios queda pendiente para una fase posterior.
