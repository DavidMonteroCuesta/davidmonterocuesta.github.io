# Publicar FORGE 2.1 con Supabase y GitHub Pages

Datos de esta instalación:

- Supabase: `https://naaewdvybsnqqjcevaht.supabase.co`, proyecto FORGE.
- Repositorio: `DavidMonteroCuesta/davidmonterocuesta.github.io`.
- Sitio: `https://davidmonterocuesta.github.io/`.

GitHub Pages sirve el frontend estático desde la raíz. Auth, PostgreSQL, Storage y una Edge Function viven en el proyecto Supabase. Con esta modalidad no hace falta ejecutar FastAPI, Docker ni SQLite para servir el sitio. El código de la instalación anterior sigue incluido.

## 1. Configura Auth en Supabase antes de publicar

1. Abre tu proyecto FORGE en [Supabase Dashboard](https://supabase.com/dashboard/project/naaewdvybsnqqjcevaht).
2. En **Authentication → Sign In / Providers**, habilita Email y desactiva **Allow new users to sign up**. El registro privado usa una función de servidor que valida la invitación y llama a la API administrativa. Mantén la contraseña mínima de 12 caracteres en las cuentas que crees manualmente.
3. En **Authentication → URL Configuration**, configura **Site URL** como `https://davidmonterocuesta.github.io/`. Añade `https://davidmonterocuesta.github.io/?recovery=1` en **Redirect URLs**. Para recuperar cuentas en desarrollo puedes añadir también `http://localhost:5173/?recovery=1`.
4. Usa **Project Settings → API Keys** para identificar la clave **Publishable**. En desarrollo crea `frontend/.env.local` a partir de `frontend/.env.example` y pon la URL y la clave publicable. Git ignora `.env.local`. Las claves Secret o Service Role y la contraseña de PostgreSQL pertenecen a los scripts administrativos, nunca a variables `VITE_*`.

El proveedor de correo predeterminado tiene límites y puede restringir destinatarios a miembros del equipo. Las invitaciones de FORGE y el alta manual pueden funcionar sin correo saliente: el administrador comparte el enlace privado y el invitado escribe un correo que controla. Si un usuario no recibe el enlace de recuperación, comprueba su identidad fuera del sitio, usa **Authentication → Users** o el script administrativo `scripts/supabase/reset_password.py UUID`, y haz que cambie su contraseña al volver a entrar. El script pide la nueva contraseña sin mostrarla y requiere las variables de operador descritas en el apartado de respaldo.

## 2. Aplica las migraciones a la base vacía

En **SQL Editor → New query**, abre y pega cada archivo completo de `supabase/migrations/`, en este orden. Pulsa **Run** y espera a que termine antes de pasar al siguiente.

| Archivo | Contenido |
|---|---|
| `20261206000100_forge_core.sql` | Tablas de perfiles y registros, control de revisiones, validaciones, RLS y permisos. |
| `20261206000200_forge_catalog.sql` | Los 186 ejercicios originales. |
| `20261206000300_forge_social.sql` | Invitaciones privadas, amistades, bloqueos, grupos y notificaciones. |
| `20261206000400_forge_reports.sql` | Consultas de rankings, récords, comparación, logros y actividad. |
| `20261206000500_forge_storage.sql` | Bucket privado, políticas de Storage y restauración personal. |
| `20261206000600_forge_personal_snapshot.sql` | Instantánea personal consistente para exportaciones y copias. |

Ejecuta cada migración una sola vez. Si prefieres la CLI, desde la raíz del código usa `supabase login`, `supabase link --project-ref naaewdvybsnqqjcevaht` y `supabase db push`. Elige **SQL Editor o CLI** para la primera instalación. Si aplicaste archivos manualmente, registra las versiones ya ejecutadas en el historial de migraciones antes de usar `db push` para actualizaciones. No copies `supabase/tests/local-platform.sql` al proyecto real, porque ese archivo prepara exclusivamente el PostgreSQL de pruebas.

Comprueba en SQL Editor:

```sql
select count(*) from public.forge_catalog;
select id, public, file_size_limit
from storage.buckets where id = 'forge-progress';
```

El primer resultado debe ser **186** y el bucket debe indicar **false** en `public` y **2097152** bytes por archivo. El navegador usa enlaces privados firmados de cinco minutos. Las políticas del bucket restringen los archivos al prefijo UUID de su dueño.

## 3. Despliega la función de invitaciones y crea el primer administrador

Instala o ejecuta la CLI oficial de Supabase. Desde la raíz:

```sh
supabase login
supabase link --project-ref naaewdvybsnqqjcevaht
supabase functions deploy forge-register --no-verify-jwt
```

El registro empieza antes de que exista una sesión. La función comprueba el origen de navegador y reserva un uso de la invitación en PostgreSQL antes de crear al usuario. Sus credenciales administrativas vienen del entorno de la función. Si necesitas probar desde otro origen, configura el secreto `FORGE_ORIGINS` con los orígenes HTTPS exactos separados por comas. El dominio definitivo y localhost:5173 están contemplados por defecto.

En **Authentication → Users → Add user → Create new user**, crea tu cuenta de correo con confirmación manual (**Auto Confirm User**, si aparece). Copia su **UUID**. En **SQL Editor → New query**, abre `supabase/admin/bootstrap.sql`, sustituye el UUID de ejemplo y el nombre, y pulsa **Run**. El script solo permite crear el primer miembro administrador. Si vas a importar todos tus usuarios antiguos, puedes dejar que el importador cree sus membresías; las cuentas de correo sí deben existir previamente en Authentication.

En FORGE se inicia sesión con **correo y contraseña**. El nombre visible se configura en Perfil. En **Perfil → Invitaciones de acceso** puedes crear, copiar y revocar enlaces. Las contraseñas y sesiones antiguas de SQLite requieren cuentas nuevas de Supabase. Tus amigos solo necesitan la dirección web y un enlace privado.

## 4. Configura GitHub Pages sin ejecutar cambios en la rama principal desde Codex

1. Descarga y descomprime el ZIP. Clona tu repositorio existente y crea una rama, por ejemplo `forge-2.1`. Copia el contenido de la carpeta `FORGE` a la raíz del repositorio. Revisa las diferencias, incluidos los workflows anteriores, antes de abrir un pull request.
2. En GitHub entra a **Settings → Pages → Build and deployment → Source** y selecciona **GitHub Actions**.
3. En **Settings → Secrets and variables → Actions → Variables**, crea:
   - `VITE_SUPABASE_URL` con `https://naaewdvybsnqqjcevaht.supabase.co`.
   - `VITE_SUPABASE_PUBLISHABLE_KEY` con la clave publicable `sb_publishable_…` que ya tienes.
   - `FORGE_PAGES_ENABLED` con `true` cuando estén preparadas la base, Auth y la función y quieras activar despliegues.
4. Si tienes una web anterior, guarda su revisión de Git antes de hacer el cambio. Cuando apruebes publicar, integra el pull request en `main`. El workflow comprueba PostgreSQL, compila Vite y envía solo `frontend/dist` a GitHub Pages. También admite ejecución manual desde **Actions → Publicar FORGE en GitHub Pages → Run workflow**, seleccionando `main`.
5. Verifica desde la dirección definitiva. Accede con dos cuentas, registra un entrenamiento desde una y compruébalo desde un segundo dispositivo con la misma cuenta. Verifica que la otra cuenta no recibe registros ni fotografías, envía y acepta una amistad, activa y revoca visibilidad de estadísticas y ranking y confirma que la clasificación y la gráfica cambian. Prueba una ruta directa como `/ranking/comparar` y guarda/recarga un entrenamiento durante un corte de red. En Pages el documento `404.html` permite que cargue la SPA al entrar directamente por una ruta interna, aunque la primera respuesta HTTP lleve estado 404.

**PWA**. Desde la dirección HTTPS, en Android elige **Instalar aplicación** en Chrome. En iPhone, usa **Safari → Compartir → Añadir a pantalla de inicio**. Verifica acceso, temporizador y teclado durante un entrenamiento real. El service worker solo cachea recursos públicos del mismo origen. Las fotos y respuestas de Supabase viajan por red. El borrador pendiente se guarda en IndexedDB bajo el UUID de la cuenta.

## 5. Trasladar una instalación anterior de SQLite

1. En la instalación anterior, crea una **copia completa de la instancia** siguiendo `DEPLOYMENT.md`. El importador lee un ZIP con `forge.db` y `photos/`. Si solo tienes una copia personal antigua, comprueba primero que contiene todo lo que necesitas. Mantén una copia independiente y conserva el volumen anterior para revertir.
2. Haz un inventario desde una terminal. Este comando no conecta ni escribe en Supabase:

   ```sh
   python scripts/supabase/migrate_sqlite.py /ruta/traslado.zip
   ```

3. Crea manualmente en **Authentication → Users** una cuenta confirmada por cada ID antiguo. Guarda un archivo `mapa-privado.json` fuera del repositorio con un mapa ID SQLite → UUID Auth. Por ejemplo, `{"1":"UUID-del-administrador","2":"UUID-del-amigo"}`, usando los UUID reales.
4. Usa un entorno virtual con `psycopg[binary]`. Configura `FORGE_DATABASE_URL` con una conexión PostgreSQL de operador de **Connect → Session pooler** o la conexión directa, y las variables de Storage del apartado siguiente. No subas el mapa, la conexión ni las claves al repositorio.
5. Prepara la base destino vacía de registros y relaciones. Repite el inventario con `--mapping /ruta/mapa-privado.json` para comprobar los identificadores. Cuando hayas revisado la copia, ejecuta:

   ```sh
   python scripts/supabase/migrate_sqlite.py /ruta/traslado.zip \
     --mapping /ruta/mapa-privado.json --apply
   ```

   El importador rechaza un destino que ya tenga registros o relaciones. Copia perfiles, entrenamientos, rutinas, ejercicios, preferencias, medidas, fotos y las relaciones presentes en la copia. Conserva los vínculos reasignando IDs. Las sesiones, contraseñas y códigos de invitación antiguos quedan en la instalación anterior. Por defecto conserva la configuración visual y deja desactivada la publicación social hasta revisión. Usa `--retain-sharing` si has revisado los consentimientos y deseas trasladar también las audiencias y preferencias de visibilidad. Tras la copia, compara recuentos, fotos y resultados con el origen antes de cambiar el sitio.

## 6. Copias de seguridad y restauración

**Copia personal:** desde **Configuración → Almacenamiento y copias**, descarga el ZIP 2.1 con registros y archivos de progreso. La restauración pide confirmación y reemplaza únicamente los registros y fotos de la cuenta abierta. El archivo JSON/CSV es para exportación de datos. El formato ZIP de SQLite se traslada mediante el importador del apartado anterior.

**PostgreSQL y Storage por separado:** crea una carpeta local protegida y guarda ambas copias próximas en el tiempo. Durante una copia completa, coordina que los usuarios dejen de realizar cambios para evitar que un borrado de foto ocurra entre la instantánea de PostgreSQL y el backup de Storage.

Para PostgreSQL utiliza **Connect → Session pooler** y un cliente `pg_dump` compatible con la versión del servidor. Configura `FORGE_DATABASE_URL` en una terminal privada. Usa el dump completo gestionado por el procedimiento oficial de Supabase para traslados con Auth; para guardar por separado las tablas propias de FORGE puedes ejecutar:

```sh
mkdir -p migration-backups
pg_dump "$FORGE_DATABASE_URL" --format=custom --schema=forge_private \
  --file=migration-backups/forge-privado.dump
pg_dump "$FORGE_DATABASE_URL" --format=custom --table=public.forge_catalog \
  --table=public.forge_records --table=public.forge_photos \
  --file=migration-backups/forge-publico.dump
```

En Storage, prepara `FORGE_SUPABASE_URL` y `FORGE_SUPABASE_SERVICE_KEY` en una **terminal administrativa privada**. Este script descarga los archivos fuera de Supabase y crea verificaciones SHA-256:

```sh
python scripts/supabase/storage_archive.py backup migration-backups/fotos-AAAA-MM-DD
```

Guarda los dumps y los archivos protegidos fuera del proyecto. Para restaurar una instancia completa, utiliza un proyecto de destino aislado, recrea el esquema con las migraciones y restaura Auth con sus UUID originales siguiendo el procedimiento oficial antes de restaurar las tablas que lo referencian. Usa `pg_restore --data-only --no-owner --no-acl` en una instancia vacía, restaurando miembros antes de registros y fotos. El catálogo del destino ya está precargado y se omite del dump al restaurar (edita la lista de `pg_restore --list` para excluir su entrada `TABLE DATA`). Después ejecuta:

```sh
python scripts/supabase/storage_archive.py restore migration-backups/fotos-AAAA-MM-DD
```

La restauración de Storage comprueba hashes, conserva objetos idénticos y se detiene ante un objeto distinto en la misma ruta. Sus rutas contienen UUID de Auth, por lo que un cambio de UUID requiere un mapeo antes de validar. Prueba recuperación en un destino de ensayo. La guía de migración administrada de Auth y bases está en la documentación oficial. [Supabase: migrar entre proyectos](https://supabase.com/docs/guides/platform/migrating-within-supabase)

## 7. Cuotas, actualizaciones y reversión

- Cambia el código mediante una rama y un pull request. Aplica las migraciones nuevas y compatibles antes de publicar el frontend que las necesita. El workflow se queda desactivado mientras `FORGE_PAGES_ENABLED` sea distinto de `true`.
- Si necesitas revertir el sitio estático, vuelve al commit web anterior mediante un cambio aprobado. Para volver a FORGE 2.0 con SQLite, usa su Dockerfile y su volumen original o una copia previa. Los datos nuevos de Supabase no regresan automáticamente a SQLite. Exporta PostgreSQL y Storage antes de revertir y conserva ambos almacenes hasta conciliar los cambios. Para desarrollo local con FastAPI, compila con `VITE_FORGE_BACKEND=legacy`.
- La aplicación pagina registros, cachea el catálogo durante la sesión, reduce las fotografías a JPEG y aplica límites propios al bucket. El límite de 300 objetos o unos 120 MB por cuenta es un freno preventivo; una restauración grande necesita espacio temporal para las fotos de origen y destino. Habrá que revisar tamaño y egress en el panel si crece el uso. Supabase Free puede pausar proyectos inactivos. Comprueba los límites vigentes y el estado del proyecto antes de comprometer disponibilidad. [Supabase Free](https://supabase.com/pricing)
- GitHub Pages y Supabase se usan sin contratar servicios adicionales. No se ha habilitado un SMTP de pago.
