# FORGE 3.0.1 — Beyond Olympus

Parche para la revisión pública `e4e9b13961f7b063a7e139518b45bcd53694c706` de `DavidMonteroCuesta/davidmonterocuesta.github.io`, con FORGE 3.0 instalado. Aplícalo sobre la raíz de tu carpeta `FORGE-Publicacion`.

## Cambios

- Se retiró la pantalla independiente del mapa muscular y sus accesos de Inicio y Progreso. La antigua URL `/mapa-muscular` abre `/progreso`. El selector anatómico del diario sigue disponible para registrar molestias. Se conservan las estadísticas musculares, los filtros y los rangos.
- **Entrenar** recupera el contraste de la mancuerna original de FORGE 2.2. La navegación móvil conserva las cinco posiciones y el estilo del botón central.
- El perfil recupera su presentación original. Conserva la foto de perfil, la biografía, los logros, los títulos y las estadísticas autorizadas. El perfil propio consulta el nivel y la XP de misiones a través de la RPC de Misiones. Los perfiles ajenos muestran los niveles y logros que expone el perfil original según los permisos existentes. Se retiraron los fondos, marcos, banners, vitrina y editor de cosméticos de la interfaz. La antigua URL `/personalizacion` abre `/perfil`.
- El acceso a **Competir** abre los rangos de Olympus desde el menú móvil y el lateral. `/ranking` puede mostrar Rangos sin redirección. Las rutas directas a las otras pestañas, Duelos y Misiones siguen disponibles.

## Archivos nuevos

Ninguno. El ZIP incluye los archivos modificados completos y esta guía.

## Archivos modificados que debes sustituir

- `PATCH_INSTRUCTIONS.md`
- `frontend/index.html`
- `frontend/public/beyond-art.svg`
- `frontend/scripts/verify-beyond.mjs`
- `frontend/src/Community.tsx`
- `frontend/src/beyond/DashboardModules.tsx`
- `frontend/src/beyond/Missions.tsx`
- `frontend/src/beyond/anatomy.tsx`
- `frontend/src/beyond/beyond.css`
- `frontend/src/beyond/shared.tsx`
- `frontend/src/forge2.css`
- `frontend/src/main.tsx`
- `frontend/src/services/cloudApi.ts`

## Archivos que debes eliminar

- `frontend/src/beyond/Cosmetics.tsx`
- `frontend/src/beyond/MuscleMap.tsx`

El archivo `frontend/public/beyond-anatomy.svg` se conserva en tu instalación. Lo usa el diario de recuperación.

## Instalación sobre FORGE 3.0

1. Guarda en Git o en una copia el estado actual de `FORGE-Publicacion`.
2. Extrae el ZIP sobre la raíz de `FORGE-Publicacion` y sustituye los archivos anteriores. Elimina en VS Code los dos archivos de la lista de bajas.
3. **SQL necesario: ninguno.** Conserva las 14 migraciones instaladas. Las tablas, RPC, políticas, objetos de Storage, datos de perfil y recompensas históricas permanecen en Supabase.
4. Usa la configuración existente de `frontend/.env.local` y Node 24. Desde PowerShell en VS Code:

   ```powershell
   cd frontend
   npm ci
   $env:VITE_FORGE_BACKEND = 'cloud'
   npm run build
   ```

5. Revisa el diff y publica por tu procedimiento habitual de GitHub Pages cuando termines. Al abrir la PWA de nuevo, acepta **Actualizar FORGE** si aparece. Comprueba en tu teléfono **Entrenar**, **Competir**, **Perfil** y **Recuperación** antes de dar el cambio por cerrado.

Para revertir el parche, recupera los archivos de la versión 3.0, incluidos los dos eliminados, y vuelve a publicar esa revisión. La reversión es de frontend y usa la misma base de datos.

## Pruebas y verificaciones pendientes

| Comprobación | Resultado |
| --- | --- |
| TypeScript y Vite | Compilaciones cloud y legacy completadas. Vite informó avisos de tamaño de bloque y directivas de Lucide |
| Backend Python | Compilación de módulos correcta y 13 pruebas aprobadas |
| Playwright legacy | 4 pruebas aprobadas. Cubren cuenta, entrenamiento, progreso, comunidad, navegación móvil y selectores |
| GitHub Pages y PWA | Verificación local aprobada en Chromium. Se probaron el fallback 404, el manifiesto, el service worker, las dos entradas de Competir, las URL retiradas y las rutas directas a las otras pestañas |
| Descarga de datos y sincronización sin conexión | El navegador confirmó «Guardado localmente · pendiente», conservó el cambio tras recargar sin conexión y lo sincronizó en la misma sesión al volver en línea. El escenario usa respuestas aisladas del SDK de Supabase |
| Perfil y diario | Se verificaron la foto de perfil, los perfiles propio y ajeno, la XP, los títulos, las misiones y el registro de molestias desde la vista posterior del diario. El navegador no hizo peticiones a cosméticos |
| PostgreSQL local | Se aplicaron las 14 migraciones existentes en una instancia desechable y pasaron las pruebas del repositorio |
| Docker | La reconstrucción y el intento de prueba de humo quedaron bloqueados por falta de espacio en el almacenamiento local de Docker |

La verificación del despliegue queda pendiente de tu publicación manual. Comprueba también la actualización del service worker en tu PWA instalada y el icono en tu dispositivo físico.
