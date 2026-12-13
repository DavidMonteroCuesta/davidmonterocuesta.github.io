# FORGE 4.0 — ASCENSION

Base exacta del parche **FORGE 3.0.1 — Beyond Olympus Refinement**, revisión `c98c8ed71e0ccd6295a505970666db3db58dc00e` de `DavidMonteroCuesta/davidmonterocuesta.github.io`. Extrae el ZIP sobre la raíz de `FORGE-Publicacion`.

## Cambios

- Entrenamientos y rutinas aplican las mismas reglas de tipo e intensidad. Calentamiento y aproximación ocultan y limpian el RIR al elegirlos. «Al fallo» fija RIR 0. En las demás series compatibles, RIR 0 y RIR sin registrar son distintos. Los descensos se registran dentro de la serie, con sus propios valores y confirmación de realización. Para quitar los descensos al cambiar de tipo hay que confirmar. Se admiten hasta 12 por serie. Back-off permite indicar la carga reducida. Al duplicar se copian los objetivos y cada tramo vuelve a quedar pendiente.
- El resumen de sesión distingue series completadas, efectivas, de preparación y al fallo. Cuenta una drop set como una sola serie efectiva y suma únicamente los tramos realizados a su volumen. En programas, la progresión de carga se aplica también a los descensos. Cada tramo conserva sus repeticiones e intensidad.
- **Progreso → Evolución muscular** muestra carga máxima, carga media de trabajo, volumen total, volumen efectivo, 1RM estimado, repeticiones completadas y series efectivas. Agrupa por músculo principal, permite filtrar por fechas y favoritos, y ofrece valores absolutos y porcentuales. La leyenda permite elegir hasta seis líneas por grupo. Las gráficas se pueden plegar, ampliar y consultar por fecha, con acceso a las sesiones.
- **Entrenar**, **Progreso**, **Competir** y **Perfil** muestran un selector de sección en el encabezado. En móvil se abre desde abajo. En escritorio se ancla al selector. Se puede cerrar con Escape, el botón de cerrar, un toque fuera o, en móvil, deslizando hacia abajo desde el asa. **Competir** sigue abriendo Rangos en cloud. La navegación móvil conserva Inicio, Progreso, Entrenar, Competir y Perfil.

## Archivos nuevos

- `frontend/scripts/verify-ascension.mjs`
- `frontend/src/ascension/MuscleEvolution.tsx`
- `frontend/src/ascension/SectionSelector.tsx`
- `frontend/src/ascension/SeriesFields.tsx`
- `frontend/src/ascension/ascension.css`
- `frontend/src/ascension/sections.ts`
- `frontend/src/ascension/series.ts`
- `supabase/tests/ascension.sql`

## Archivos modificados que debes sustituir

- `PATCH_INSTRUCTIONS.md`
- `frontend/e2e/forge.spec.ts`
- `frontend/index.html`
- `frontend/scripts/verify-beyond.mjs`
- `frontend/scripts/verify-pages.mjs`
- `frontend/src/Community.tsx`
- `frontend/src/Routines.tsx`
- `frontend/src/Train.tsx`
- `frontend/src/beyond/programModel.ts`
- `frontend/src/forge2.css`
- `frontend/src/main.tsx`
- `frontend/src/olympus/RankedPage.tsx`
- `frontend/src/olympus/olympus.css`
- `frontend/src/services/cloudApi.ts`
- `supabase/tests/run-postgres.sh`

## Archivos obsoletos que debes eliminar

Ninguno.

## Instalación sobre FORGE 3.0.1 en Windows

1. Cierra las sesiones de entrenamiento en curso o comprueba que indiquen **Guardado**. Guarda una copia de tu carpeta de trabajo o el estado actual en Git. La copia de datos personales se puede descargar desde **Perfil → Configuración**.
2. En la terminal PowerShell de VS Code, sitúate en la raíz de `FORGE-Publicacion` y comprueba la revisión. Si tu copia contiene cambios propios, revisa el diff de los archivos afectados antes de sustituirlos.

   ```powershell
   git rev-parse HEAD
   git status --short
   $forgePatch = Join-Path (Join-Path $env:USERPROFILE 'Downloads') 'FORGE-4.0-ASCENSION-PATCH.zip'
   Expand-Archive -LiteralPath $forgePatch -DestinationPath (Get-Location).Path -Force
   git status --short
   ```

   Ajusta `$forgePatch` si has guardado el ZIP en otra carpeta.

3. **SQL necesario en Supabase: ninguno.** Se mantienen las 14 migraciones instaladas en su orden original. `supabase/tests/ascension.sql` es una prueba de integración para una instancia desechable.
4. Usa Node.js 24 y la configuración cloud que ya tienes en `frontend/.env.local`. Las variables de GitHub Actions y las dependencias permanecen como en 3.0.1. Desde la raíz:

   ```powershell
   Set-Location frontend
   npm ci
   npx playwright install chromium
   $env:VITE_FORGE_BACKEND = 'cloud'
   npm run build
   node scripts/verify-pages.mjs
   $env:VITE_FORGE_BACKEND = 'legacy'
   npm run build
   Remove-Item Env:VITE_FORGE_BACKEND
   Set-Location ..
   ```

   Para ejecutar también Playwright legacy y PostgreSQL desde PowerShell con WSL y Docker habilitados, usa `wsl sh tests/e2e.sh` y `wsl sh supabase/tests/run-postgres.sh` desde la raíz. El entorno Linux debe tener sus propias dependencias Node, Chromium y el entorno Python `.venv` del proyecto. La verificación Pages debe usar el `dist` de una compilación cloud, antes de generar la compilación legacy.

5. Publica por el procedimiento manual habitual de GitHub Pages. Abre la instalación web y acepta **Actualizar FORGE** si la PWA lo ofrece. En el teléfono, comprueba el panel de secciones, abre **Evolución muscular** con datos reales y confirma que puedes editar un entrenamiento existente y guardar uno nuevo.

## Compatibilidad con los registros anteriores

Los entrenamientos, rutinas y copias personales siguen usando sus documentos JSON. Una serie sin tipo se interpreta como normal y su RIR sigue sin registrar si el dato falta. Los controles aplican las nuevas reglas al cambiar tipo o intensidad y al crear copias. Leer o guardar otro campo de una serie histórica conserva sus datos originales. La etiqueta histórica «Descendente» sigue siendo válida. Las exportaciones personales conservan los campos opcionales, incluido el detalle de los descensos. El intercambio de rutinas y programas entre amigos conserva el formato y los permisos anteriores. El detalle de intensidad y descensos de las plantillas privadas no se transmite en ese formato de intercambio.

Las nuevas estadísticas usan sesiones finalizadas, series marcadas como hechas y el día de inicio en **Europe/Madrid**. Son personales. Las gráficas individuales, los récords anteriores y los criterios de Olympus conservan sus cálculos. Por día, los máximos usan el mejor tramo válido, la media usa las cargas de los tramos de trabajo y el volumen, las repeticiones y las series se suman. Las mancuernas se muestran por unidad en carga y 1RM, con el factor dos aplicado solo al volumen. Las cargas por lado, las convenciones Smith y las variantes de equipamiento se identifican en las líneas. El 1RM usa Epley o Brzycki según tus preferencias y se limita a las modalidades y al intervalo de 1 a 10 repeticiones que ya admite FORGE. El volumen se expresa en kg × repeticiones. Cardio, tiempos y cargas de asistencia quedan fuera de las métricas que requieren cargas externas o repeticiones compatibles. La vista relativa empieza en el primer registro positivo del periodo. Un ejercicio con solo ceros puede aparecer en modo absoluto y su variación se indica como no disponible.

## Resultados de verificación

| Comprobación | Resultado |
| --- | --- |
| TypeScript y Vite | Compilaciones cloud y legacy aprobadas con Node.js 24. Rolldown avisó sobre las directivas «use client» de Lucide. |
| Playwright legacy | 4 pruebas aprobadas. Cuenta, rutinas, entrenamiento, progreso con grupo personalizado, privacidad, amistades, clasificación, comparador y navegación móvil. |
| GitHub Pages y PWA | Chromium, contra un servidor local con fallback `404.html` y respuestas simuladas del SDK de Supabase. Rutas directas, historial, catálogo, invitación, manifiesto, service worker y navegación offline comprobados. |
| Series y trabajo sin conexión | Cambios de tipo, RIR vacío frente a cero, confirmación y cancelación al quitar descensos, duplicación, rutina y programa, persistencia al recargar y sincronización sin duplicar la sesión. La prueba conserva «Guardado localmente · pendiente». |
| Evolución muscular y navegación | Cálculos con 1.600 sesiones sintéticas, casos con cero inicial y fechas en Madrid, métricas y filtros sin peticiones adicionales al API, gráfico a 360 px, apertura de sesión, teclado, recuperación del foco y cierre táctil. |
| PostgreSQL 16 desechable | Las 14 migraciones y las pruebas de aislamiento, Olympus y Beyond pasaron. La prueba nueva confirmó que los entrenamientos antiguos y los descensos coexisten, sobreviven a la copia y restauración personal y mantienen la puntuación competitiva del mismo tramo principal. |
| Backend Python | 13 pruebas aprobadas. Starlette avisó de la futura retirada del uso de `httpx` en su cliente de pruebas. |

Quedan pendientes la comprobación en la URL publicada, la actualización de una PWA ya instalada y el comportamiento en un teléfono físico con Safari o Chrome. Las pruebas cloud usaron respuestas aisladas y la verificación SQL utilizó PostgreSQL local.

## Reversión a FORGE 3.0.1

1. Desde **Configuración**, descarga una copia personal actualizada si ya has usado los descensos.
2. Recupera los archivos modificados desde tu copia previa o desde `c98c8ed71e0ccd6295a505970666db3db58dc00e`. Retira los ocho archivos de la lista de nuevos. Conserva cualquier cambio propio que hayas hecho después.
3. Compila en modo cloud y publica manualmente el frontend anterior. La misma base de datos sirve para ambas versiones. FORGE 3.0.1 muestra las cargas principales. Para consultar el detalle de los descensos guardados, vuelve a utilizar FORGE 4.0 o revisa tu exportación.
