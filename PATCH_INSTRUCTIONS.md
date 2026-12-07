# FORGE 2.2 · Road to Olympus

Parche para la revisión pública `e2531900cbbbc3f3b7a257f2498f310df05ee9eb` de `DavidMonteroCuesta/davidmonterocuesta.github.io`. Esa revisión ya incluye `CustomSelect`. Copia el contenido de este ZIP en la raíz de tu carpeta `FORGE-Publicacion`.

## Archivos nuevos

| Ruta | Contenido |
| --- | --- |
| `PATCH_INSTRUCTIONS.md` | Instrucciones de instalación, comprobación y recuperación |
| `frontend/public/olympus-badges.svg` | 34 insignias de rango, 56 de título y una de Sin clasificar |
| `frontend/src/olympus/Celebration.tsx` | Celebración agrupada a partir de eventos confirmados, sonido y vibración opcionales |
| `frontend/src/olympus/RankArt.tsx` | Insignias reutilizables para rangos, temporadas y títulos |
| `frontend/src/olympus/RankedPage.tsx` | Rangos personales, grupos musculares, podio, comparador, historial y colección |
| `frontend/src/olympus/model.ts` | Tipos y presentación de los valores calculados en PostgreSQL |
| `frontend/src/olympus/olympus.css` | Diseño adaptable y animaciones de las insignias |
| `frontend/src/olympus/service.ts` | Lectura, caché e invalidación de los resultados competitivos |
| `supabase/migrations/20261207000700_olympus_model.sql` | Tablas privadas, divisiones, reglas por ejercicio, temporadas y títulos |
| `supabase/migrations/20261207000800_olympus_engine.sql` | Normalización, agregados, historial y criterios de títulos |
| `supabase/migrations/20261207000900_olympus_api.sql` | RPC con permisos explícitos, privacidad, actualización transaccional y recompensas |
| `supabase/tests/olympus.sql` | Pruebas SQL con cuentas y sesiones aisladas |

## Archivos que debes sustituir

| Ruta | Cambio |
| --- | --- |
| `.github/workflows/deploy.yml` | Fija Ubuntu 24.04 en los trabajos de Pages |
| `frontend/scripts/verify-pages.mjs` | Amplía la prueba de Pages con la interfaz competitiva en móvil |
| `frontend/src/Community.tsx` | Integra Rangos, Mis títulos y los títulos visibles en comunidad |
| `frontend/src/Library.tsx` | Añade insignias, mejores series compatibles y orden competitivo |
| `frontend/src/Progress.tsx` | Añade historial de puntuación y ascensos por ejercicio |
| `frontend/src/Settings.tsx` | Añade preferencias de celebración |
| `frontend/src/Train.tsx` | Muestra las marcas competitivas previas en los ejercicios |
| `frontend/src/main.tsx` | Actualiza los rangos tras una escritura confirmada e integra la celebración |
| `supabase/tests/run-postgres.sh` | Ejecuta el nuevo conjunto SQL después del original |

**Archivos que debes eliminar:** ninguno. Usa tu `frontend/.env.local` y las variables de GitHub que ya tienes configuradas. La actualización usa las dependencias del archivo de bloqueo existente.

## 1. Preparar la actualización

1. Guarda una copia de tu carpeta `FORGE-Publicacion` o registra su estado actual en un commit local antes de sustituir archivos. Si tu copia contiene cambios posteriores a la revisión indicada arriba, compara los archivos coincidentes en VS Code antes de reemplazarlos.
2. Guarda por separado una copia de los datos de PostgreSQL y los objetos de Supabase Storage con el procedimiento de respaldo de tu instalación. La copia personal desde FORGE también es útil para tus entrenamientos y fotos. Cada cuenta tiene su propia copia personal.
3. Extrae el ZIP sobre la raíz de `FORGE-Publicacion`. Comprueba que `frontend/`, `supabase/` y `.github/` conservan sus rutas.

## 2. Aplicar las tres migraciones en Supabase

En el panel de Supabase abre tu proyecto FORGE y entra en **SQL Editor → New query**. Pega y ejecuta el contenido completo de cada archivo en su propia consulta. Verifica que finaliza correctamente antes de pasar al siguiente.

1. `supabase/migrations/20261207000700_olympus_model.sql`
2. `supabase/migrations/20261207000800_olympus_engine.sql`
3. `supabase/migrations/20261207000900_olympus_api.sql`

Los scripts parten de las seis migraciones originales ya aplicadas desde SQL Editor. Cada archivo se confirma en su propia transacción. Si una ejecución falla, conserva el mensaje y el nombre del archivo. Corrige el error y vuelve a ejecutar ese archivo. Aplica una sola vez cada archivo que haya terminado correctamente.

Ejecuta estas consultas de verificación desde SQL Editor. Espera 186 ejercicios de catálogo, 186 reglas de versión 1, 34 divisiones y 56 títulos.

```sql
select
  (select count(*) from public.forge_catalog) as ejercicios,
  (select count(*) from forge_ranked.exercise_rules where version = 1) as reglas,
  (select count(*) from forge_ranked.divisions) as divisiones,
  (select count(*) from forge_ranked.titles) as titulos;

select id, name, starts, ends, version
from forge_ranked.seasons
where current_date >= starts and current_date < ends;

select tablename, rowsecurity
from pg_tables
where schemaname = 'forge_ranked'
order by tablename;

select p.proname,
  has_function_privilege('authenticated', p.oid, 'execute') as autenticado,
  has_function_privilege('anon', p.oid, 'execute') as anonimo
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname like 'forge_ranked_%'
order by p.proname;

select tgname, tgenabled
from pg_trigger
where tgname in ('forge_ranked_baseline', 'forge_ranked_watch',
                 'forge_ranked_refresh', 'forge_ranked_consent')
order by tgname;
```

Las tablas del esquema privado deben tener `rowsecurity = true`. Para cada RPC competitiva espera `autenticado = true` y `anonimo = false`. Los triggers deben figurar habilitados. La lectura de datos personales se verifica iniciando sesión en FORGE, donde las RPC cuentan con la identidad de la cuenta.

## 3. Probar desde VS Code

Abre una terminal en `FORGE-Publicacion`. Para la compilación, usa la misma versión principal de Node que GitHub Actions, Node 24.

```powershell
cd frontend
npm ci
$env:VITE_FORGE_BACKEND = 'cloud'
npm run build
npm run dev
```

Abre la URL que imprime Vite y entra en **Ranking → Rangos** y **Perfil → Mis títulos**. Con tu configuración actual, las acciones de esa sesión local usan el mismo Supabase que la web publicada. Usa lectura para esta comprobación o un proyecto separado para pruebas de escritura y varias cuentas.

Para reproducir la prueba de Pages después de compilar en modo `cloud`, desde `frontend`:

```powershell
npx playwright install chromium
node scripts/verify-pages.mjs
```

La prueba de integración SQL usa PostgreSQL 16 desechable. Desde la raíz, ejecútala con Docker y un shell compatible, como WSL.

```bash
sh supabase/tests/run-postgres.sh
```

## 4. Publicar manualmente y comprobar en producción

1. Revisa el diff de los archivos del parche. Añádelos a un commit de actualización y súbelo cuando decidas publicar. El workflow existente de Pages sigue usando `FORGE_PAGES_ENABLED`, `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` de GitHub.
2. En **Actions**, abre **Publicar FORGE en GitHub Pages** y comprueba que pasan `verify`, `build` y `deploy`.
3. Abre `https://davidmonterocuesta.github.io/ranking/rangos` desde el teléfono. Si usas la PWA instalada, acepta **Actualizar FORGE** cuando aparezca o reabre la app tras completarse la actualización del service worker.
4. Comprueba el acceso, la biblioteca y los entrenamientos existentes. Abre un ejercicio conocido y revisa su historial y la mejor serie competitiva. Con un entrenamiento real, verifica que los resultados aparecen después de guardar y que el aviso se muestra una sola vez al recargar.
5. Con dos cuentas que ya tengan una amistad o compartan grupo, confirma que **Participación en rankings** controla la clasificación, **Estadísticas y comparador** controla las gráficas y **Récords** controla la marca exacta. La visibilidad de **Logros** controla el título equipado. Comprueba que la retirada del permiso de fuerza relativa excluye al atleta de esa modalidad.
6. Comprueba una sincronización real desde un segundo dispositivo o después de recuperar cobertura. El registro sin conexión conserva el flujo existente de IndexedDB. El ascenso se confirma al llegar correctamente a Supabase.

## 5. Recuperación

Para volver a la interfaz anterior, revierte el commit del parche en Git y publica de nuevo 2.1 con el mismo procedimiento de Pages. Si todavía estás en tu carpeta local, recupera los archivos sustituidos desde el commit o copia anterior. Los entrenamientos, perfiles y fotografías se mantienen en el proyecto existente durante esa reversión. Deja instaladas las tablas nuevas para conservar el historial ya calculado.

Si un error aparece en SQL Editor, consulta primero el mensaje del script que falló y verifica cuáles terminaron. Si después de instalar los tres scripts una escritura de entrenamiento falla, revisa los registros de Postgres del proyecto antes de reintentar. El registro de entrenamiento y su cálculo competitivo se confirman juntos. Una transacción fallida permite reintentar la escritura sin convertirla en un entrenamiento duplicado.

## Reglas y decisiones de la versión 1

- Las cargas introducidas por los atletas son autorregistradas. PostgreSQL calcula cada puntuación con la referencia de su variante y la curva `min(1000, redondear(900 × (rendimiento/referencia)^0,85))`. Una repetición válida usa el peso registrado. De dos a diez repeticiones se usa Epley. La carga con mancuernas sigue siendo por mancuerna y una serie bilateral por lados necesita ambas marcas. Se ignoran calentamientos y marcas de fuerza externa por encima de tres veces la referencia.
- Las referencias numéricas incluidas son reglas explícitas de gamificación privada. Las variantes de máquina, polea o Smith sin calibración comparable quedan provisionales. La aceptación de una máquina compartida requiere una regla autorizada con su identificador de equipamiento y su referencia. Una futura calibración se debe sembrar mediante una nueva migración y asignar a una temporada futura con la nueva versión de reglas.
- Cada variante oficial necesita marcas compatibles en dos días distintos. La puntuación muscular usa la mejor variante de cada familia para alcanzar al menos dos familias y el 60 % del peso configurado. El rango global promedia nueve grupos de fuerza. Cardio tiene su propio rango. El peso corporal de las sesiones se procesa para fuerza relativa tras activarla en el perfil y las puntuaciones relativas se retiran al desactivarla. En las variantes de autocarga de abdominales, se mide la repetición o el tiempo por separado. La masa corporal es la carga de referencia de la propia variante y se cancela en el cociente, sin estimar qué fracción anatómica se mueve.
- La ventana vigente es de 90 días. El histórico retiene la máxima puntuación válida de las ventanas comprobadas. Las temporadas son trimestrales, con versión fija y una insignia fechada para los atletas con rango muscular o global definitivo al cierre. El histórico previo se calcula al consultar o guardar por primera vez y se evita reproducir una cola de ascensos anteriores a la actualización.
- Las comparativas cargan hasta seis curvas semanales visibles. Los rangos provisionales se muestran en el espacio personal. Los iconos competitivos tienen sus propios colores y los controles usan el tema actual de FORGE.

## Resultados de verificación

| Prueba | Resultado |
| --- | --- |
| TypeScript, Vite y archivos de Pages/PWA | Compilación en modo `cloud` aprobada. Vite informó avisos de tamaño de bloque y directivas de Lucide |
| PostgreSQL 16 local | Las seis migraciones previas y las tres nuevas aplicadas en una instancia desechable. Aprobadas las pruebas de fórmulas, divisiones, variantes, cobertura, global, privacidad, retirada de consentimiento, borradores, títulos, reintentos, corrección por borrado y temporadas cerradas |
| Chromium para Pages | Aprobadas la navegación desde `404.html`, la anchura móvil de 320 px en Rangos, `CustomSelect` con teclado, movimiento reducido, aviso único, podio, gráfica, equipamiento de título, exportación SVG de una tarjeta, catálogo de insignias, manifiesto y acceso al recurso SVG desde caché sin red. Los datos autenticados de la prueba usan respuestas simuladas de Supabase |
| Regresión de la versión anterior | 13 pruebas de Python y 4 pruebas de navegador aprobadas. Incluyen cuenta, entrenamiento, progreso, comunidad y selectores |

Quedan por verificar el workflow en GitHub Actions, la publicación en la URL definitiva, la sincronización entre dispositivos contra Supabase alojado y los efectos opcionales de sonido y vibración en un teléfono físico. Las comprobaciones de publicación y de dos cuentas deben realizarse después de que tú apliques el parche y las migraciones.
