# Desarrollo local sin conexión

Objetivo: poder desarrollar y usar la aplicación en local, sin internet, incluido el inicio de sesión.

## Por qué ya es posible

- La autenticación es propia: `bcryptjs` + JWT firmado con `jose` en una cookie. No usa NextAuth, OAuth ni ningún servicio externo.
- Los usuarios y las sesiones viven en la misma base de datos que el resto de datos.
- No hay fuentes de Google, CDNs, APIs externas ni imágenes remotas en el código.
- Vercel solo se usa para desplegar; `next dev` no lo necesita.

El único servicio externo es **PostgreSQL**. Si la base de datos es local, todo funciona sin conexión.

## Requisito

Tener PostgreSQL accesible en `localhost`. Dos opciones:

### Opción A: Docker (recomendada)

Imagen oficial de Postgres 16, datos en un volumen y puerto `5433` para no chocar con otras instalaciones:

```yaml
# docker-compose.yml
services:
  db:
    image: postgres:16
    restart: unless-stopped
    environment:
      POSTGRES_USER: regiduria
      POSTGRES_PASSWORD: regiduria
      POSTGRES_DB: regiduria
    ports:
      - "5433:5432"
    volumes:
      - regiduria-db:/var/lib/postgresql/data

volumes:
  regiduria-db:
```

```bash
docker compose up -d
```

La primera vez descarga la imagen (necesita internet una vez). Después funciona sin conexión.

### Opción B: PostgreSQL nativo

Instala Postgres con Homebrew (`brew install postgresql@16`) y crea la base de datos y el usuario. Funciona sin conexión una vez instalado.

## Variables de entorno para local

Next.js carga los archivos en este orden de prioridad (de más a menos):

1. `.env.development.local`
2. `.env.local`
3. `.env.development`
4. `.env`

Recomendación: poner los valores locales en **`.env.development.local`**, que no se sube a git y que `vercel env pull` no sobrescribe:

```bash
DATABASE_URL="postgresql://regiduria:regiduria@localhost:5433/regiduria?schema=public"
AUTH_SECRET="un-secreto-local-distinto"
```

Para el usuario inicial del seed, define también:

```bash
SEED_USER_EMAIL="admin@regiduria.local"
SEED_USER_NAME="admin"
SEED_USER_PASSWORD="una-contrasena-local"
```

Así la base local es independiente de Neon y de los usuarios de producción. **No apuntes el desarrollo local a la base de datos de producción.**

## Preparar la base local

```bash
npm install
npx prisma migrate deploy
npm run db:seed
npm run dev
```

Abre `http://localhost:3000/login` y entra con el usuario del seed. Todo el flujo (login, sesión, proyectos) funciona sin red.

## Punto pendiente: scripts y variables de entorno

El servidor de Next lee `.env.development.local`, pero los scripts (`prisma/seed.ts` y `scripts/manage-users.ts`) usan `dotenv/config`, que solo lee `.env`. Si un día `.env` apunta a Neon y `.env.development.local` a local, la app usaría local pero los scripts Neon: confuso y peligroso.

Solución recomendada cuando se implemente: cargar el entorno con `@next/env` (incluido con Next.js) al inicio de los scripts:

```ts
import { loadEnvConfig } from "@next/env";
loadEnvConfig(process.cwd());
```

Así los scripts y la app leen exactamente los mismos archivos y con la misma prioridad.

## Checklist para dejarlo operativo

- [ ] Añadir `docker-compose.yml` (o instalar Postgres nativo).
- [ ] Unificar la carga de entorno de los scripts con `@next/env`.
- [ ] Añadir scripts `db:local:up`, `db:local:down` y `db:local:setup`.
- [ ] Probar el login con la red desconectada (`localhost` no necesita internet).
- [ ] Documentar cómo alternar entre base local y Neon.

## Notas

- SQLite no es una buena opción aquí: el esquema usa enums y `Bytes`, y perderíamos la paridad con producción. Mejor Postgres local.
- Los datos locales y los de producción son independientes. Para copiar datos reales a local, usa `pg_dump` / `pg_restore`.
- Si en el futuro se quiere que la app desplegada funcione sin conexión (PWA offline), eso es otro trabajo distinto: caché del cliente, sincronización y resolución de conflictos.
