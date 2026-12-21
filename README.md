# Regiduría

Regiduría es una aplicación de gestión escénica para producciones teatrales, con foco en la coordinación de libretos, cues, funciones, incidencias y documentación técnica.

## Base técnica

- Next.js con App Router
- TypeScript
- Tailwind CSS
- Componentes accesibles y reutilizables
- Zustand para el estado global de la interfaz
- Zod para validación de modelos
- PostgreSQL + Prisma para persistencia remota y multidispositivo
- Autenticación propia con contraseña (`bcryptjs`) y sesión JWT en cookie (`jose`)
- Vitest para pruebas unitarias
- PDF.js como dependencia base para el visor de libretos
- Vercel Blob privado para los PDFs (con fallback a Postgres en local)

## Estructura funcional

- `src/app`: rutas principales de la aplicación y API.
- `src/components`: layout, dashboard, cues, visor de libretos y modo función.
- `src/lib`: modelos y validaciones, acceso a datos, autenticación, permisos, almacenamiento de PDFs y utilidades de cues, navegación y clases de estilo.
- `src/store`: estado del tema y sesión activa.

## Estado actual

La primera iteración incluye una base operativa con los siguientes módulos:

- panel general de producción
- gestión de proyectos creados por el usuario, con PDF obligatorio vinculado a cada obra, selección activa, guardado automático del editor y gestión de equipo artístico y técnico
- cues con diferenciación de preparación y función, campo Pie para registrar la acción que los dispara y mostrarla durante la función
- libreto PDF con nombre visible derivado del archivo y editable, además de etiquetas de acto, escena y cue ubicadas en página
- cues de libreto con identificador automático editable; se admiten identificadores enteros y decimales (por ejemplo, LX-5.5), y la sugerencia automática continúa con el siguiente entero libre; en la edición de cues se pueden subir y bajar para fijar el orden de ejecución
- tipos de cue con colores identificativos: LX amarillo, SON verde, MOV azul, PREVENIR naranja, PROY gris, ENT/MUT gris claro, UT azul marino, SIM verde y AVISO rosa (VEST usa un tono neutro); las cues SIM muestran sus señales con franjas diagonales compartidas
- PREVENIR identifica un aviso asociado a un MOV con el prefijo PREV; puede compartir el número del MOV y no incrementa la numeración automática de movimientos
- cues simultáneos configurables con dos o más tipos de señal; los avisos a intérpretes se asignan al departamento Reparto
- modo función para ensayos y representaciones, con preparación previa, avisos temporizados 30/15/5, checklist por sonido y departamentos, un visor de libreto y lanzamiento de cues antes o después de iniciar el cronómetro sin perder el progreso
- incidencias y reportes
- persistencia en PostgreSQL: los proyectos, cues, funciones y equipos se comparten entre dispositivos y navegadores con la misma cuenta
- **modo danza**: proyectos sin PDF obligatorio, documento/escaleta derivada, tracks con cronómetro en tiempo activo, un único cronómetro de función que sirve de referencia temporal, cuentas atrás con bandas, lanzamiento integrado en `/modo-funcion` (un cue de sonido puede arrancar un track), ensayo/función, informe de desviaciones, plantillas y ajustes de accesibilidad; el flujo estándar con PDF sigue intacto

## Modo Danza

El modo se elige al crear el proyecto y no se puede cambiar después. En danza el documento principal es la escaleta estructurada; el PDF, si se aporta, es un libreto complementario. El cronómetro de cada track y el cronómetro único de función miden tiempo activo (sin pausas); este último es también la referencia de los cues con tiempo absoluto, y el informe guarda la desviación de cada cue respecto a su objetivo. No hay un reloj "Espectáculo" independiente.

En `/modo-funcion` las cues y el cronómetro ocupan el centro de la vista; los tracks aparecen debajo de las cues y el cierre de función está a la derecha, bajo la preparación. Los registros de sesiones anteriores se consultan pulsando "Registro de funciones". Para arrancar una canción sin buscar su track, crea un cue de sonido y en "Tiempo en la escaleta" usa **Vincular a track** y elige un track existente: al pinchar ese cue ("Pincha") el track empieza desde cero, y la tarjeta del cue lo indica. Si había otro track en marcha, se cierra con la regla de parada manual.

La pestaña «Panel» del modo General se llama ahora **Inicio**. Muestra cuatro paneles desplegables —Proyectos activos, Cues guardadas, Funciones registradas y Documentación— que se abren dentro de la pestaña: en "Cues guardadas" primero se elige el proyecto y luego se despliegan sus cues, y Documentación reúne responsables, técnicos y equipo artístico ya registrados. Cada función enlaza a sus reportes en `/reportes`.

Rutas específicas:

- `/`: pestaña Inicio del modo General, con los cuatro paneles desplegables.
- `/documento` y `/documento/imprimir`: documento y escaleta imprimible.
- `/plantillas`: biblioteca global de plantillas, con importación/exportación JSON y exportación de la escaleta del proyecto; la pestaña solo aparece cuando la producción seleccionada es de danza.
- `/ajustes`: bandas de cuenta atrás, tamaño de fuente, alto contraste, sonido y umbral por defecto.
- `/reportes` y `/reportes/imprimir`: funciones registradas, informe de desviaciones y generación del reporte de función a partir de la plantilla Word marcada (`public/plantillas/reportes/REPORTE_FUNCION_PLANTILLA.docx`). El botón «Crear reporte» despliega un formulario con campos automáticos (revisables) y manuales; «Generar PDF» abre la impresión del navegador para guardar el PDF. Para regenerar la plantilla marcada tras editar el Word original: `python3 scripts/prepare-report-template.py`.
- `/modo-funcion`: ejecución de danza con pestaña interna "Documento"; no existe una ruta `/modo-danza` separada.

Ensayo permite lanzar fuera de orden sin crear registro. Función exige la siguiente cue de la escaleta, registra cada lanzamiento y ofrece dos vías de cierre: lanzar la última cue o "Finalizar función" (solo con un registro abierto). "Descartar función" elimina el registro y no contabiliza la función. Los registros abiertos de sesiones anteriores se muestran como limitación heredada de la spec 001.

## Puesta en marcha

Requisitos: Node.js 20+ y PostgreSQL 16 (puede ser local con Docker).

1. Instala dependencias:
   ```bash
   npm install
   ```
2. Crea tu entorno a partir de `.env.example`:
   ```bash
   cp .env.example .env
   ```
   Define `DATABASE_URL` (Postgres) y `AUTH_SECRET` (`openssl rand -base64 32`).
3. Para desarrollo local con Docker:
   ```bash
   npm run db:local:up      # Postgres en localhost:5433
   npm run db:local:setup   # migraciones + Prisma Client + usuario seed
   ```
   Añade la URL local en `.env.development.local` para que `next dev` use la base local sin tocar `.env`:
   ```bash
   DATABASE_URL="postgresql://regiduria:regiduria@localhost:5433/regiduria?schema=public"
   AUTH_SECRET="un-secreto-local-distinto"
   ```
4. Arranca la aplicación:
   ```bash
   npm run dev
   ```
   Abre `http://localhost:3000/login` con el usuario del seed (`admin` / `admin@regiduria.local`) y cambia la contraseña.

Los scripts de base de datos cargan el entorno con `@next/env` (misma prioridad que Next) e imprimen siempre el host y la base de datos de destino. `user:delete` y el borrado de bytes del backfill piden confirmación escrita; nunca se ejecutan contra producción por accidente.

### Gestión de usuarios

No hay registro público: las cuentas se crean desde terminal.

```bash
npm run user:list
npm run user:create -- <usuario> <contraseña> [email]
npm run user:password -- <usuario> <nueva-contraseña>
npm run user:delete -- <usuario>
```

### Rotación de `AUTH_SECRET`

Cambia `AUTH_SECRET` y redespliega. Las cookies firmadas con el secreto anterior dejan de ser válidas, así que todos los usuarios tendrán que volver a iniciar sesión. Los datos y las sesiones guardadas en la base de datos no se pierden.

## Compartir proyectos e invitaciones

El regidor (propietario) de una obra puede compartirla con otros usuarios ya existentes:

- Las cuentas se crean únicamente desde terminal con `npm run user:create -- <usuario> <contraseña> [email]`.
- En `/proyectos`, el botón **Acceso** abre el diálogo para invitar por email, elegir departamento, activar o desactivar la edición y quitar miembros.
- Cada miembro ve la obra compartida y puede lanzar cues en modo función, pero solo edita los cues de su departamento (y los simultáneos en los que participa su señal).
- La invitación envía un correo con un enlace a `/invitaciones/<token>`. Si no hay `RESEND_API_KEY`, el correo se registra en el log y la API devuelve el enlace para compartirlo manualmente.
- Variables opcionales: `RESEND_API_KEY`, `EMAIL_FROM` y `APP_URL` (ver `.env.example`).

## Almacenamiento de PDFs

Los libretos PDF se guardan en un store privado de Vercel Blob cuando existe `BLOB_READ_WRITE_TOKEN`:

- Solo el propietario puede subir, reemplazar o quitar el PDF; los miembros lo leen mediante URLs firmadas de corta duración.
- La API valida tamaño (máximo 50 MB), tipo real (`%PDF-`) y que la ruta pertenezca a la producción.
- Sin `BLOB_READ_WRITE_TOKEN` (desarrollo local) el PDF se guarda en Postgres como antes.
- Crea el store en Vercel → Storage → Blob con **acceso privado** y define `BLOB_READ_WRITE_TOKEN` en el entorno.
- Cuota configurable por propietario con `PDF_USER_QUOTA_BYTES` (500 MB por defecto).
- Para mover los PDFs antiguos de Postgres al Blob: `npm run pdf:backfill` (simulación) y después `npm run pdf:backfill -- --apply`. Con `--drop-bytes` elimina los bytes de Postgres tras verificar el blob.

## Verificación

```bash
npm run lint
npm test
npm run build
```

Las pruebas de navegador (incluido el flujo offline) usan Playwright contra un build de producción y la Postgres local:

```bash
npm run db:local:up
npm run db:local:setup
npm run e2e:install   # solo la primera vez
npm run e2e
```

`playwright.config.ts` fuerza `DATABASE_URL`/`DIRECT_URL` a la base local (`LOCAL_DATABASE_URL` o `E2E_DATABASE_URL`) y nunca apunta a producción. El test crea su propio usuario y obra de prueba, y los borra al terminar.

Además de `lint`, `test` y `build`, la verificación funcional del modo danza es el **guion manual de 26 pasos** de `specs/002-modo-danza/spec.md` §11, que incluye los recorridos de compatibilidad con la spec 001 y el proyecto estándar, la impresión en claro y la operación solo con teclado a 360 px. Las rutas principales incluyen error boundaries y esqueletos de carga; los diálogos destructivos piden confirmación escrita.

El objetivo de esta versión es dejar una base sólida, profesional y extensible para continuar la implementación por fases con mayor detalle funcional.

## Despliegue y multidispositivo

El repositorio de GitHub contiene el código fuente, pero GitHub no ejecuta por sí solo esta aplicación Next.js. Para abrirla en un navegador sin descargar el proyecto, hay que desplegarla en un servicio de hosting. Vercel puede construirla directamente desde GitHub:

[![Desplegar Regiduría con Vercel](https://vercel.com/button)](https://vercel.com/new)

1. Inicia sesión en Vercel o crea una cuenta.
2. Pulsa **Add New… → Project** y conecta GitHub si te lo solicita.
3. Importa el repositorio original `MiguelSome/regiduria` (no una copia o plantilla) y pulsa **Deploy**. Vercel detectará Next.js y usará los comandos de `package.json`.
4. Configura las variables de entorno (`DATABASE_URL`, `AUTH_SECRET`, `BLOB_READ_WRITE_TOKEN`, `RESEND_API_KEY`, `APP_URL`).
5. Aplica las migraciones contra la base de producción antes de usar la versión nueva:
   ```bash
   DATABASE_URL="<producción>" npx prisma migrate deploy
   ```
6. Cuando termine, abre la URL `.vercel.app` desde cualquier ordenador.

Al conectar el repositorio original, cada commit nuevo en `main` generará una nueva versión de la aplicación. La primera compilación puede tardar unos minutos.

Los datos viven en PostgreSQL: la misma cuenta ve los mismos proyectos, cues y funciones desde cualquier dispositivo. Los PDFs se sirven desde Vercel Blob privado con URLs firmadas temporales.

## Funcionamiento sin conexión

La edición de proyectos, cues y documentos requiere conexión: la base de datos sigue siendo la fuente de verdad. El **modo función** sí se puede operar sin red una vez preparado:

1. En `/modo-funcion`, pulsa **Preparar sin conexión**. Se descargan la obra, sus cues, los tracks de danza, las preferencias y, si marcas la casilla, el PDF del libreto. El panel muestra la fecha y el tamaño de la descarga.
2. Si se corta la red, aparece un aviso y los lanzamientos, el cronómetro, los descansos, las incidencias y el cierre se guardan en **IndexedDB** en ese dispositivo.
3. Al reconectar, una cola idempotente (clave `performanceId`) envía el registro más reciente. Si el servidor ya cerró esa función, se avisa y no se descarta nada automáticamente.
4. La app es una PWA: el service worker (Serwist) guarda el shell y el modo función, de modo que una recarga sin red vuelve a la pantalla de recuperación. Sin preparación previa, offline muestra una pantalla clara en vez de fallar.

La copia offline queda en el navegador del operador: en un equipo compartido, cierra sesión al terminar. En la edición de proyectos, el guardado compara `lastUpdated` con el servidor y, si otra persona ha modificado la obra, avisa y ofrece recargar antes de continuar.
