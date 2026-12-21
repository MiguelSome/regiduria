# Constitución de la Aplicación de Regiduría Escénica

> **Nota de estado: este documento describe el estado objetivo / hoja de ruta, con las decisiones ya implementadas marcadas como tales.**
>
> A fecha de hoy:
>
> - **Persistencia**: PostgreSQL + Prisma, con autenticación propia y permisos de acceso por obra. La app es multidispositivo.
> - **PDFs**: Vercel Blob privado con URLs firmadas; en local hay fallback a Postgres.
> - **Pruebas automatizadas**: Vitest cubre la matriz de permisos y el limitador de login; Playwright cubre el flujo offline del modo función y la pantalla sin red.
> - **Offline**: PWA con Serwist (service worker + fallback `/offline`) y **modo función** preparado explícitamente en IndexedDB (`idb`): cues, tracks, preferencias y PDF opcional. Una cola idempotente sincroniza al reconectar; la edición de proyectos y cues sigue siendo online.
> - **Estado remoto/caché**: no hay TanStack Query; el estado de UI se gestiona con Zustand y los datos se leen y escriben contra la API.
> - **shadcn/ui**: no adoptado; los componentes propios viven en `src/components/ui/`.
>
> Las menciones a Supabase, RLS, TanStack Query y shadcn/ui describen el destino previsto, no el código actual.

1. **Stack tecnológico oficial**: Frontend basado en **React (Next.js App Router) + TypeScript + Tailwind CSS + componentes accesibles**; persistencia remota mediante **PostgreSQL + Prisma**. **No** se usa Supabase.
2. **Spec y trazabilidad**: El desarrollo se guía por las especificaciones funcionales y técnicas del proyecto. Cualquier cambio crítico en el modelo de datos (tablas como `Cue`, `ScriptVersion`, `Incident` o `Performance`) debe documentarse y actualizarse manteniendo compatibilidad y auditoría de datos.
3. **Arquitectura modular y separación de capas**: La lógica de dominio (cues, cálculos de tiempos, validaciones y permisos) se aísla de la interfaz de usuario. La matriz de permisos es pura y reutilizable; las comprobaciones de acceso con base de datos viven en el servidor. El estado remoto/caché (TanStack Query) sigue pendiente; el estado local de UI usa Zustand.
4. **Modo Offline-First y PWA**: La aplicación es instalable como PWA y el service worker mantiene el shell disponible. La postura offline se limita al **modo función**, que debe prepararse con red: una copia en IndexedDB permite lanzar cues, usar el cronómetro, registrar incidencias y cerrar la función; la cola se sincroniza al reconectar. La edición de proyectos, cues y documentos requiere conexión.
5. **Fiabilidad en Modo Función**: La prioridad absoluta es la seguridad operativa durante el directo. La interfaz de cabina prioriza el tema oscuro de bajo brillo, visibilidad clara de cues y cronómetro, y la recuperación explícita de funciones abiertas.
6. **Seguridad y permisos granulares**: Control de acceso en servidor con roles por obra: regidor propietario y miembros por departamento (`canEdit`). Las reglas de cues, invitaciones y PDFs se validan en la API, no solo en la interfaz.
7. **Calidad y pruebas automatizadas**: Vitest cubre la matriz de permisos y el rate limit del login; Playwright cubre el flujo offline del modo función. La verificación funcional combina `lint`, `test`, `build`, `e2e` y el guion manual de la spec 002.
8. **Idioma y convenciones**: Textos de interfaz, mensajes de error, reportes y documentación en **español**; código fuente, identificadores, entidades del modelo de datos y comentarios técnicos en **inglés sencillo y consistente**.
