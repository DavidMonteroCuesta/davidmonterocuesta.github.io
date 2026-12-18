# Estado de implementación — FORGE 2.1

> Documento histórico de la migración a Supabase (FORGE 2.1). Desde entonces el esquema ha crecido de 6 a 14 migraciones (olympus, beyond, ascension) y la versión actual es FORGE 4.0. Para el estado vigente consulta `README.md`, `CLAUDE.md` y `supabase/migrations/`.

## Auditoría previa de FORGE 2.0

El proyecto existente conserva React, TypeScript, Vite, FastAPI, SQLite y Docker. Antes de cambiar el acceso a datos se inspeccionaron los formularios, rutas, modelos, tablas, dependencias, migraciones y pruebas. Pasaron 13 pruebas de API/analítica y tres flujos en Chromium del sistema anterior. La migración no cambia la base SQLite del usuario. La configuración de reversión fuerza el transporte FastAPI y conserva las instrucciones Docker.

| Función previamente operativa | Adaptación 2.1 |
|---|---|
| Los 186 ejercicios exactos, variantes, favoritos y SVG | Catálogo sembrado por identificador estable, variantes privadas en registros PostgreSQL y el mismo sprite SVG. |
| Inicio móvil, personalización, cinco accesos, temas y agenda anual | Se mantienen los componentes, estilos, agenda, vistas de estado y navegación. |
| Entrenamientos, rutinas, temporizador, estadísticas y objetivos | Documentos versionados validados por RPC; la vista analítica personal usa sus propios datos. Los récords personales los calcula PostgreSQL con las preferencias del usuario. |
| Perfiles, solicitudes, bloqueos y grupos | Tablas relacionales de PostgreSQL, acceso RPC comprobado por usuario, membresía, bloqueos y audiencia. |
| Rankings, comparador, logros, XP, actividad y avisos internos existentes | Recalculados en PostgreSQL a partir de series válidas y consentimientos vigentes. Igualdad de variante y modalidad, máquinas por identificador acordado, umbral de sesiones y exclusión de calentamientos. Los clientes carecen de permisos para establecer puntuaciones. |
| Fotografías de progreso | Bucket privado, compresión JPEG, miniaturas, páginas de comparación, URLs firmadas y limpieza de huérfanos antiguos por cuenta. |
| Copias personales y traslado | Nueva copia ZIP portable, importación confirmada por cuenta, exportación JSON y CSV; herramientas separadas de copia SQLite, PostgreSQL y Storage. |
| Borrador, reintentos y PWA | IndexedDB con UUID del dueño en Supabase, operaciones idempotentes, manifest, caché pública del mismo origen y build Pages. |

## Entrega técnica

- `frontend/src/services/` contiene el transporte oficial Supabase, recuperación de sesiones, compresión de fotos y formato portable. El transporte anterior queda disponible para datos y pruebas existentes. `frontend/.env.local` se configuró en el entorno de trabajo y está excluido de Git y del ZIP. El ejemplo describe las dos variables públicas.
- `supabase/migrations/` contiene seis migraciones SQL, RLS, permisos explícitos, catálogo y funciones RPC. `supabase/functions/forge-register/` es la función de registro con reserva de invitación y alta de Auth. La clave administrativa está en el entorno de Supabase, nunca en Vite.
- `.github/workflows/deploy.yml` despliega solo `frontend/dist`, con verificación PostgreSQL, pruebas web y publicación condicionada a autorización de despliegue. El workflow previo para SSH queda como ejemplo bajo `scripts/legacy/`.
- `scripts/supabase/` contiene el respaldo y la restauración de objetos, el importador SQLite y la opción administrativa para recuperación de contraseña. `SUPABASE_SETUP.md` indica el orden exacto de configuración y la estrategia de reversión. `supabase/admin/bootstrap.sql` es el alta del primer miembro administrador con un usuario Auth existente.

## Verificación

- Compilación TypeScript/Vite para Pages y para el modo anterior.
- PostgreSQL 16 desechable con los roles y el contrato mínimo de Auth y Storage reproducidos: seis migraciones aplicadas, catálogo de 186, RLS y grants, aislamiento de dos cuentas, protección de prefijos de fotos, reintentos idempotentes, invitación de uso único, cálculo de récords, mancuernas, comparador, restauración personal y revocación del consentimiento. La prueba no equivale a ejecutar Supabase Auth ni Storage reales.
- Chromium con servidor estático emulando Pages: ruta directa con `404.html`, navegación móvil, formulario de invitación, petición de catálogo del SDK con respuesta de prueba y carga de la carcasa PWA sin conexión.
- 13 pruebas de regresión de API/analítica y tres flujos Chromium del backend anterior, incluidos dos navegadores autenticados, los seis anchos móviles y la recuperación de ediciones tras corte de red.
- Consulta HTTP de solo lectura al sitio definitivo y al proyecto Supabase. GitHub Pages resultó accesible, sirviendo el contenido anterior. La API Supabase respondió `PGRST205` para el catálogo, aún sin las migraciones. No se modificó el proyecto ni se publicó en GitHub.

## Límites y pasos pendientes

- Aplicar las migraciones, desactivar altas públicas en Auth, desplegar la Edge Function, configurar el primer administrador y autorizar GitHub Pages. Después hacen falta pruebas de Auth, invitaciones, fotografías con URLs firmadas, operaciones entre dispositivos, exportación/restauración y datos compartidos desde la URL pública. El importador verificó un inventario local sin enviar datos; una migración real requiere la instalación del usuario y su mapa de cuentas.
- Los flujos que ya quedaban pendientes en 2.0 siguen fuera de esta migración: historial de posiciones y avisos de cambio, determinadas insignias de objetivos y clasificación, radar del perfil y desglose anatómico cuantitativo de zonas. La lógica de comparación conserva los límites de compatibilidad para modalidades unilaterales, asistidas y lastradas.
- La recuperación por correo depende de la configuración de Auth y las cuotas de envío. La guía incluye un camino manual. Las pruebas en móvil fueron emuladas. Quedan pendientes instalación y verificación física de Android e iPhone y uso de la PWA con el navegador en segundo plano.
- El cliente pagina la lectura inicial, pero el historial para gráficas personales se termina cargando en memoria. No se han medido comunidades grandes ni el consumo bajo carga real. La copia personal incluye registros y fotos; para cuentas, relaciones y perfiles usa PostgreSQL y Storage por separado. La restauración de fotos necesita capacidad temporal de staging.
