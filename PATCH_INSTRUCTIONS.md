# FORGE 3.0 · Beyond Olympus

Parche para **FORGE 2.2 — Road to Olympus**, revisión pública `8ff31ea3398b1a6082092e67ee7e66a983a684b2` de `DavidMonteroCuesta/davidmonterocuesta.github.io`. Copia el contenido del ZIP sobre la raíz de tu carpeta **FORGE-Publicacion**.

## Inventario

### Archivos nuevos

- `frontend/public/beyond-anatomy.svg`
- `frontend/public/beyond-art.svg`
- `frontend/scripts/verify-beyond.mjs`
- `frontend/src/beyond/ActiveDock.tsx`
- `frontend/src/beyond/Cosmetics.tsx`
- `frontend/src/beyond/DashboardModules.tsx`
- `frontend/src/beyond/Duels.tsx`
- `frontend/src/beyond/Missions.tsx`
- `frontend/src/beyond/MuscleMap.tsx`
- `frontend/src/beyond/PlateCalculator.tsx`
- `frontend/src/beyond/Programs.tsx`
- `frontend/src/beyond/RankJourney.tsx`
- `frontend/src/beyond/Recovery.tsx`
- `frontend/src/beyond/Sharing.tsx`
- `frontend/src/beyond/anatomy.tsx`
- `frontend/src/beyond/beyond.css`
- `frontend/src/beyond/decimal.tsx`
- `frontend/src/beyond/plates.ts`
- `frontend/src/beyond/programModel.ts`
- `frontend/src/beyond/shared.tsx`
- `frontend/src/olympus/effects.ts`
- `frontend/src/services/offline.ts`
- `supabase/migrations/20261208001000_beyond_training.sql`
- `supabase/migrations/20261208001100_beyond_competition.sql`
- `supabase/migrations/20261208001200_beyond_missions.sql`
- `supabase/migrations/20261208001300_beyond_sharing.sql`
- `supabase/migrations/20261208001400_beyond_profile.sql`
- `supabase/tests/beyond.sql`

### Archivos modificados que debes sustituir

- `PATCH_INSTRUCTIONS.md`
- `frontend/e2e/forge.spec.ts`
- `frontend/index.html`
- `frontend/scripts/verify-pages.mjs`
- `frontend/src/Community.tsx`
- `frontend/src/Library.tsx`
- `frontend/src/Personal.tsx`
- `frontend/src/Progress.tsx`
- `frontend/src/Routines.tsx`
- `frontend/src/Settings.tsx`
- `frontend/src/Train.tsx`
- `frontend/src/core.tsx`
- `frontend/src/main.tsx`
- `frontend/src/olympus/Celebration.tsx`
- `frontend/src/olympus/RankArt.tsx`
- `frontend/src/olympus/RankedPage.tsx`
- `frontend/src/olympus/service.ts`
- `frontend/src/services/cloudApi.ts`
- `frontend/src/services/portable.ts`
- `frontend/src/workoutQueue.ts`
- `supabase/tests/olympus.sql`
- `supabase/tests/run-postgres.sh`

Los archivos modificados se entregan completos para sustituirlos. **Archivos que debes eliminar:** ninguno. Usa tu `frontend/.env.local` y la configuración de GitHub Pages y Supabase existentes. **Dependencias nuevas:** ninguna.

## 1. Copias de seguridad

1. Guarda una copia de `FORGE-Publicacion` o registra el estado de 2.2 en Git antes de hacer cambios locales. Si modificaste alguno de los archivos del parche desde la revisión indicada, revisa su diff antes de sustituirlo.
2. Guarda por separado una copia de PostgreSQL y una copia de los objetos de Supabase Storage de tu proyecto. La copia personal de FORGE respalda los registros y fotos de su cuenta. Para conservar el estado competitivo, la XP, las personalizaciones y el nuevo bucket de banners se necesitan las copias del proyecto. Mantén las copias y credenciales fuera de GitHub.
3. En **SQL Editor**, comprueba que la instalación es la de FORGE 2.2 con las nueve migraciones ya aplicadas. Las migraciones anteriores se conservan byte por byte y se asume que ya existen las tablas, las funciones y las políticas originales.
4. Extrae el ZIP sobre la raíz de `FORGE-Publicacion`. Revisa que conserven sus rutas `frontend/` y `supabase/`.

Consulta de solo lectura para el recuento de objetos de Storage antes de respaldarlos:

```sql
select b.id as bucket, count(o.id) as archivos
from storage.buckets b
left join storage.objects o on o.bucket_id=b.id
group by b.id
order by b.id;
```

Antes de aplicar el parche, `forge-banners` todavía no figura. PostgreSQL y Storage se respaldan por separado incluso si el bucket actual de fotos está vacío.

## 2. Migraciones para SQL Editor

Abre el proyecto FORGE en Supabase y entra en **SQL Editor → New query**. Pega y ejecuta el contenido completo del primer archivo. Usa una consulta nueva para cada archivo siguiente, en este orden:

| Orden | Archivo | Qué instala |
| --- | --- | --- |
| 1 | `supabase/migrations/20261208001000_beyond_training.sql` | Programas, diario privado, validación y cola persistente de reintento competitivo |
| 2 | `supabase/migrations/20261208001100_beyond_competition.sql` | Duelos privados, reglas, resultados y doce títulos adicionales |
| 3 | `supabase/migrations/20261208001200_beyond_missions.sql` | Misiones, desafíos de grupo, nivel y registro de XP |
| 4 | `supabase/migrations/20261208001300_beyond_sharing.sql` | Envío e importación privada de rutinas y programas |
| 5 | `supabase/migrations/20261208001400_beyond_profile.sql` | Cosméticos, tarjetas de jugador, bucket privado de banners y simulador de rangos |

Cada archivo usa su propia transacción. Si uno falla, guarda el texto del error y detente en ese archivo para investigarlo. Las migraciones ya confirmadas quedan aplicadas. Corrige el problema y reintenta solo la transacción fallida. Este procedimiento usa SQL Editor porque el historial de la CLI puede diferir del estado real de tu base de datos.

```sql
select
  (select count(*) from public.forge_catalog) as ejercicios,
  (select count(*) from forge_ranked.divisions) as divisiones,
  (select count(*) from forge_ranked.titles where id not like 'duel-%') as titulos_22,
  (select count(*) from forge_ranked.titles where id like 'duel-%') as titulos_duelo,
  (select count(*) from forge_beyond.cosmetics where kind='banner') as banners;

select tablename, rowsecurity
from pg_tables
where schemaname='forge_beyond'
order by tablename;

select p.proname,
  has_function_privilege('authenticated', p.oid, 'execute') as autenticado,
  has_function_privilege('anon', p.oid, 'execute') as anonimo
from pg_proc p
join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in
 ('forge_beyond_sync','forge_duels','forge_missions','forge_sharing',
  'forge_cosmetics','forge_beyond_simulate','forge_banner_access')
order by p.proname;

select id, public, file_size_limit, allowed_mime_types
from storage.buckets where id='forge-banners';

select count(*) as pendientes
from forge_beyond.ranked_retry;
```

Espera 186 ejercicios, 34 divisiones, 56 títulos originales, 12 títulos de duelo y 20 banners. Las tablas de `forge_beyond` deben tener RLS activada. Las RPC nuevas deben mostrar ejecución para `authenticated` y denegación para `anon`. El bucket de banners debe ser privado con MIME `image/jpeg` y límite de 750.000 bytes. Una cola vacía justo después de instalar es normal.

## 3. Compilar y probar

Usa **Node 24**, la versión mayor del workflow actual. Desde la raíz de `FORGE-Publicacion`, en la terminal de PowerShell de VS Code:

```powershell
cd frontend
npm ci
$env:VITE_FORGE_BACKEND = 'cloud'
npm run build
npm run dev
```

Abre la URL que imprime Vite. Con tus credenciales locales actuales esa sesión usa tu Supabase real. Usa una cuenta y datos de un proyecto aislado para las pruebas de escritura y de permisos entre cuentas.

Para verificar la compilación como Pages, desde `frontend` y después de compilar en modo `cloud`:

```powershell
npx playwright install chromium
node scripts/verify-pages.mjs
```

La prueba sirve el `dist` local e intercepta las solicitudes del SDK de Supabase. Los cálculos de servidor y los permisos tienen pruebas independientes en PostgreSQL desechable mediante Docker. Desde la raíz, en Linux o WSL:

```bash
sh supabase/tests/run-postgres.sh
```

## 4. Publicación manual y comprobación

1. Revisa los archivos del parche y crea tu commit. Cuando decidas publicarlo, usa el repositorio y la configuración de GitHub Pages actuales. El workflow conserva Ubuntu 24.04 y las variables de Pages existentes.
2. En **Actions**, verifica que terminan los trabajos `verify`, `build` y `deploy`. En la PWA instalada, acepta **Actualizar FORGE** si aparece. Prueba también una recarga directa en `/ranking/rangos`, una ruta anterior que sigue disponible.
3. Entra con una cuenta existente. Comprueba los entrenamientos anteriores, la biblioteca, los rangos, las fotografías y los ajustes de privacidad. Alterna los dos modos de entrenamiento, registra una serie decimal y comprueba la recuperación al volver a abrir la PWA.
4. Comprueba que reprogramar una sesión mueve su cita en el calendario y que editar el programa conserva la copia en el entrenamiento histórico. Prueba la apertura del mapa y del diario en el teléfono.
5. Con dos amistades reales o cuentas de prueba autorizadas, abre un duelo, consulta un envío privado, importa una copia y revisa la visibilidad de la tarjeta y del banner desde la otra cuenta. El diario debe permanecer privado. Comprueba permisos de fuerza relativa y un ajuste de conexión real entre dispositivos.
6. Comprueba el comportamiento de sonido, vibración y banners en el teléfono que utilices. La ejecución en segundo plano y la reproducción automática dependen del navegador y del sistema.

## 5. Recuperación

La reversión habitual es volver al commit de interfaz de 2.2 y publicar de nuevo esa revisión en Pages. Los datos nuevos permanecen en la base de datos. El código de 2.2 agrupa los tipos de registro que conoce y seguirá accediendo a entrenamientos, rutinas y fotos anteriores.

Si una migración falla desde SQL Editor, revisa el nombre del archivo y el error original. Las migraciones confirmadas permanecen y la migración fallida se revierte al terminar su transacción en error. Conserva las copias de PostgreSQL y Storage para una recuperación del proyecto si fuese necesaria. Restaurar una copia completa sobrescribe cambios posteriores y requiere verificar primero la copia y el alcance en un entorno separado.

La cola `forge_beyond.ranked_retry` conserva el propietario afectado y el código de error. Si muestra pendientes persistentes, consulta los registros de Postgres y el estado de reintento local de la cuenta. Las escrituras de entrenamiento usan la revisión e identificador de operación existentes. Tras un error de red, mantén el borrador local hasta confirmar su versión remota.

## Funcionalidades y decisiones

- **Entrenamiento.** Los dos modos comparten sesión, revisiones y cola de IndexedDB. El modo rápido presenta un ejercicio y rellena campos vacíos de la siguiente serie sin confirmarla. Incluye decimales con coma, acciones de series, deshacer y temporizador con pausa y marcas temporales. Calculadora simétrica de inventario personal, con búsqueda acotada en centésimas de kilogramo.
- **Planificación y recuperación.** Programas con progresión explícita, descansos y reprogramación. El entrenamiento conserva la configuración y rutina usada. El mapa SVG muestra datos del grupo para regiones que comparten registros. El diario es de solo propietario y registra información descriptiva. No causa penalizaciones de rango.
- **Competición.** Se mantienen las fórmulas, divisiones y referencias de 2.2. La simulación es de solo lectura y muestra el efecto muscular cuando hay familias oficiales cubiertas. Las comparaciones de máquinas con referencias provisionales siguen excluidas de las clasificaciones oficiales. Los duelos fijan duración y versión. El cierre se consolida al consultar Duelos o Misiones, con datos de las fechas acordadas en Europe/Madrid. La mejora utiliza una marca inicial definitiva de al menos 50 puntos. Cada cuenta puede sumar como máximo una victoria por rival y mes a la progresión de los títulos por cantidad de victorias.
- **Misiones y XP.** Los premios se registran en PostgreSQL una vez por misión y periodo. Incluyen objetivos privados optativos, retos de grupo y recompensas. Se procesan el periodo en curso y el inmediatamente anterior al consultar. La XP de cuenta es independiente del rango de fuerza. Varias recompensas de misión o cosméticos se muestran juntas. Las celebraciones de ascenso de 2.2 mantienen su flujo.
- **Planes compartidos.** Se envía una copia independiente a una amistad aceptada. Las cargas objetivo se incluyen por elección explícita. Los ejercicios personalizados pueden reutilizarse cuando coinciden nombre y convención, copiarse, sustituirse u omitirse. Los envíos excluyen notas privadas, medidas, fotos y actividad.
- **Perfil y gráficos.** Se añaden banners, marcos, fondos, doce insignias de título, iconos de misión y polígonos SVG anatómicos. La vitrina muestra hasta cinco elementos obtenidos. La imagen de perfil elegida en 2.2 se conserva y el banner propio de 3.0 se sirve mediante URL firmada. El cliente recorta y convierte la imagen a JPEG. Storage limita tamaño, MIME, ruta y acceso.
- **Fiabilidad.** El registro de entrenamiento mantiene el backend existente. Las excepciones ordinarias de cálculo competitivo se guardan en una cola persistente y se reintentan por propietario. Si PostgreSQL interrumpe toda la transacción por un timeout, la cola de IndexedDB permite reintentar el registro original. La copia local de la PWA usa una sesión de Supabase vigente, con el diario y las fotos fuera de esa caché adicional.
- **Carga.** Se cargan por separado los módulos de duelos, programas, mapa y personalización. Las lecturas de duelos y envíos están acotadas. Se conserva la configuración de GitHub Pages, CSS temático y `CustomSelect`.

## Alcance y limitaciones

- Duelos y premios se consolidan al consultar. Una cuenta que vuelve después de varios periodos puede recuperar el inmediatamente anterior, según las reglas de la misión. El cierre de un duelo ya consolidado conserva su resultado.
- La resolución del registro anatómico depende del catálogo y del grupo en los datos existentes. Se muestran explícitamente datos de grupo cuando la región carece de un historial separado.
- Las pruebas de navegador cubren las rutas, formularios seleccionados y reconexión con respuestas locales del SDK. El conjunto automatizado aún no recorre todas las combinaciones de fuerza y empate, todos los controles de calendario, cada variante de banner ni todos los estados de permisos de cada dispositivo.
- Queda pendiente ejecutar GitHub Actions sobre el commit publicado y verificar Supabase alojado, Safari/iOS, el almacenamiento real de banners y la comunicación entre dispositivos físicos. El parche se verificó en una copia local de la revisión indicada.
- Storage valida el tipo y el límite de tamaño por metadatos. La conversión de los archivos seleccionados a JPEG y la inspección de dimensiones se realizan en el cliente oficial.

## Resultados de pruebas

| Verificación | Resultado |
| --- | --- |
| TypeScript y Vite | Compilación en modo cloud aprobada con Node 24. Vite generó el fallback de Pages y el service worker. Se mantienen los avisos de directivas de Lucide y del tamaño de otros bloques |
| Medición del JavaScript principal | De 915,63 a 482,75 kB minificados. Con gzip, de 264,09 a 141,78 kB. La medición corresponde al bloque de entrada. Las gráficas se cargan en bloques separados |
| PostgreSQL 16 desechable | Las 14 migraciones aplicadas en orden. Pruebas de permisos y regresión de 2.2 aprobadas. Pruebas nuevas aprobadas para diario, validación de programa, envío e importación privada, aceptación y cierre de duelo por objetivos, XP idempotente, simulador, desbloqueos, banner y reintento tras inducir un fallo competitivo |
| EXPLAIN ANALYZE local | Se observó una lectura por índice de marcas y una lectura secuencial de la tabla de duelos de un solo resultado. Se verificó el plan con datos mínimos, sin extrapolarlo a producción |
| Chromium para Pages | Verificadas rutas directas, controles a 320/360 px, discos exactos y aproximados, creación de un programa, selección anatómica, guardado de sueño decimal, modo rápido/clásico, pausa de descanso y recarga sin conexión seguida de sincronización sin duplicar la sesión. Las RPC de navegador se interceptan en un entorno aislado |
| Regresión de 2.2 | 13 pruebas de Python y 4 pruebas de Chromium aprobadas, incluidas cuenta, entrenamiento, progreso, comunidad y CustomSelect. La prueba de navegación conserva los cinco enlaces y espera el nombre nuevo Competir |
