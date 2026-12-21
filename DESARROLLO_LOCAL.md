# Desarrollo local sin conexión

Objetivo: desarrollar y usar la aplicación en local, sin internet, incluido el inicio de sesión.

## Por qué ya es posible

- La autenticación es propia: `bcryptjs` + JWT firmado con `jose` en una cookie. No usa NextAuth, OAuth ni ningún servicio externo.
- Los usuarios, sesiones y datos viven en la misma base de datos PostgreSQL.
- No hay fuentes de Google, CDNs, APIs externas ni imágenes remotas en el código.
- Vercel solo se usa para desplegar; `next dev` no lo necesita.

El único servicio externo es **PostgreSQL**. Si la base de datos es local, todo funciona sin conexión. Sin `BLOB_READ_WRITE_TOKEN`, los PDFs se guardan en Postgres; sin `RESEND_API_KEY`, las invitaciones se registran en el log y la API devuelve el enlace.

## Requisito

PostgreSQL accesible en `localhost`. Dos opciones:

### Opción A: Docker (recomendada)

El repositorio incluye `docker-compose.yml` con Postgres 16, volumen persistente y puerto `5433`:

```bash
npm run db:local:up
```

La primera vez descarga la imagen (necesita internet una vez). Después funciona sin conexión.

### Opción B: PostgreSQL nativo

Instala Postgres con Homebrew (`brew install postgresql@16`) y crea la base de datos y el usuario. Funciona sin conexión una vez instalado.

## Variables de entorno

Next.js y los scripts cargan el entorno con `@next/env` y la misma prioridad:

1. `.env.development.local`
2. `.env.local`
3. `.env.development`
4. `.env`

Recomendación: poner los valores locales en **`.env.development.local`**, que no se sube a git:

```bash
DATABASE_URL="postgresql://regiduria:regiduria@localhost:5433/regiduria?schema=public"
AUTH_SECRET="un-secreto-local-distinto"
SEED_USER_EMAIL="admin@regiduria.local"
SEED_USER_NAME="admin"
SEED_USER_PASSWORD="una-contrasena-local"
```

Así la base local es independiente de Neon y de los usuarios de producción. **No apuntes el desarrollo local a la base de datos de producción.**

## Preparar la base local

```bash
npm install
npm run db:local:setup   # migraciones + Prisma Client + usuario seed
npm run dev
```

`db:local:setup` fuerza la URL local (`localhost:5433`) sin importar lo que diga `.env`, así que es seguro aunque `.env` apunte a Neon. Puedes cambiar la URL con `LOCAL_DATABASE_URL`.

Scripts disponibles:

- `npm run db:local:up` / `db:local:down`: arranca o para el contenedor.
- `npm run db:local:migrate`: aplica migraciones y regenera Prisma Client.
- `npm run db:local:seed`: crea el usuario seed si no existe (no sobrescribe).
- `npm run db:local:setup`: todo lo anterior en orden.

Abre `http://localhost:3000/login` y entra con el usuario del seed. Todo el flujo (login, sesión, proyectos) funciona sin red.

## Seguridad de los scripts

- `prisma/seed.ts`, `scripts/manage-users.ts` y `scripts/migrate-pdfs-to-blob.ts` cargan el entorno con `@next/env` e imprimen el host y la base de datos de destino.
- `npm run user:delete -- <usuario>` pide escribir `ELIMINAR <usuario>` antes de borrar.
- `npm run pdf:backfill -- --apply --drop-bytes` pide escribir `ELIMINAR BYTES` antes de quitar los bytes de Postgres.
- Las migraciones contra producción se lanzan siempre con una `DATABASE_URL` explícita y revisando antes el destino.

## Checklist

- [x] `docker-compose.yml` y scripts `db:local:*`.
- [x] Carga de entorno unificada con `@next/env`.
- [x] Confirmación explícita en comandos destructivos.
- [x] Login probado con la red desconectada (`localhost` no necesita internet).
- [x] Documentado cómo alternar entre base local y Neon.
- [x] E2E de offline con Playwright (`npm run e2e`), siempre contra la Postgres local.

## Notas

- SQLite no es una buena opción aquí: el esquema usa enums y `Bytes`, y perderíamos la paridad con producción. Mejor Postgres local.
- Los datos locales y los de producción son independientes. Para copiar datos reales a local, usa `pg_dump` / `pg_restore`.
- La app no permite editar proyectos, cues ni documentos sin conexión. El **modo función** sí se opera offline tras pulsar "Preparar sin conexión": cues, cronómetro, descansos, incidencias y cierre se guardan en IndexedDB y se sincronizan al reconectar. El service worker (Serwist) mantiene el shell disponible para recargar sin red.
