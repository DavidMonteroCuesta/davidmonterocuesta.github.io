# Publicar FORGE 2.0 en Internet

La instalación recomendada es **GitHub + un servidor Linux con Docker Compose + un volumen persistente + Caddy**. FORGE sirve frontend y API bajo el mismo dominio. Tus amigos solo necesitan la dirección HTTPS y una invitación.

## 1. Subir el código a GitHub · una vez

1. Descomprime `FORGE-2.0.zip` y abre la carpeta que contiene `docker-compose.yml`.
2. Crea un repositorio **privado** y vacío en GitHub. Evita añadir un README desde GitHub, porque ya viene en el ZIP.
3. En una terminal abierta en la raíz, ejecuta:

   ```sh
   git init -b main
   git add .
   git status --short
   git commit -m "Añade FORGE 2.0"
   git remote add origin https://github.com/TU_USUARIO/TU_REPOSITORIO.git
   git push -u origin main
   ```

Antes de confirmar, comprueba que la lista contiene código y documentación. Las bases de datos, fotos, respaldos, contraseñas y archivos `.env` se guardan fuera del repositorio. Usa el mecanismo de autenticación de GitHub de tu preferencia para el primer push.

## 2. Preparar el servidor · una vez

El alojamiento debe ejecutar contenedores Linux, admitir un volumen local persistente de escritura, mantener una única instancia de FORGE y disponer de HTTPS. Para empezar, un VPS con Ubuntu, IP pública, Docker Engine y Compose es suficiente. Dimensiona el disco según las fotos y el historial de copias.

Accede al servidor por SSH, instala Docker Engine con el complemento Compose y comprueba `docker compose version`. Da a la cuenta de despliegue acceso al repositorio privado mediante una clave de lectura de GitHub u otro mecanismo autorizado. Clona el repositorio en `~/forge`:

```sh
git clone git@github.com:TU_USUARIO/TU_REPOSITORIO.git ~/forge
cd ~/forge
cp .env.example .env
chmod 600 .env
openssl rand -hex 24
```

Edita `.env` y guarda un secreto nuevo en `FORGE_SETUP_CODE`. Para HTTPS usa `FORGE_SECURE_COOKIE=1` y `FORGE_BIND=127.0.0.1`. Mantén `FORGE_PORT=3000` salvo que configures el proxy con otro puerto. El volumen nombrado `forge_data` se monta en `/app/data` con SQLite, fotos y respaldos. Mantén el mismo nombre de proyecto de Compose entre despliegues.

**Si ya utilizabas FORGE en tu PC**, sigue primero el apartado de traslado. Reutiliza el registro de la cuenta antigua cuando traslades la instancia entera.

```sh
docker compose up -d --build --wait
curl -fsS http://127.0.0.1:3000/api/health
docker compose logs --tail=80 forge
```

En una plataforma de contenedores con integración GitHub, conecta el repositorio, selecciona el `Dockerfile` de la raíz, monta un disco persistente en `/app/data`, configura `FORGE_SETUP_CODE` y `FORGE_SECURE_COOKIE=1`, usa una sola réplica y define `/api/health` como comprobación. El contenedor acepta el puerto mediante `PORT`. Verifica primero que tu plan admite un volumen persistente y backups. Los pasos de actualización más abajo corresponden al VPS con Compose.

## 3. Obtener la dirección HTTPS · una vez

En tu proveedor DNS, crea un registro A que apunte `forge.tudominio.es` a la IP del servidor. Abre 80 y 443 en el cortafuegos. Instala Caddy y pon este bloque en su Caddyfile:

```caddyfile
forge.tudominio.es {
    encode zstd gzip
    request_body {
        max_size 110MB
    }
    reverse_proxy 127.0.0.1:3000
}
```

Valida y recarga Caddy:

```sh
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
curl -fsS https://forge.tudominio.es/api/health
```

Una plataforma gestionada también puede proporcionar su propio nombre HTTPS. La URL de vista previa de Codex es temporal. GitHub Pages por sí solo sirve archivos estáticos y no ejecuta la API ni conserva SQLite. La configuración recomendada usa el mismo origen porque las cookies de sesión entre sitios tienen restricciones en navegadores móviles.

## 4. Crear cuentas e instalar la app

1. Abre la dirección HTTPS, pulsa el avatar o **Cuenta privada** y configura la primera cuenta con `FORGE_SETUP_CODE` y una contraseña de 12 caracteres o más. Si has restaurado la instalación completa, inicia sesión con la cuenta antigua.
2. En **Perfil → Invitaciones de acceso**, elige caducidad y usos y genera un enlace. Cópialo cuando aparezca y compártelo con la persona invitada. El código de administración es independiente y se puede retirar de `.env` tras completar el alta.
3. Cada invitado abre el enlace desde el navegador y elige su usuario y contraseña. Para encontrarse, activad el descubrimiento en **Editar perfil y privacidad**. En el mismo menú podéis autorizar estadísticas y clasificaciones para los amigos o grupos elegidos.
4. **Android**. Abre la dirección en Chrome y elige **Instalar aplicación** o **Añadir a pantalla de inicio**. También puede aparecer el botón en los ajustes de FORGE.
5. **iPhone**. Abre la dirección en Safari, pulsa **Compartir → Añadir a pantalla de inicio** y confirma. Las opciones dependen de la versión de iOS y del navegador.

## 5. Actualizar con GitHub

La acción `Verificar FORGE` ejecuta las pruebas, compila el frontend y construye y comprueba el contenedor. Para un despliegue manual, consulta el SHA completo del commit aprobado y, desde el servidor, ejecuta:

```sh
cd ~/forge
sh scripts/update.sh SHA_DEL_COMMIT_VERIFICADO
```

El script admite avances del historial sin sobrescribir cambios locales. Construye la imagen, detiene el servicio, crea una copia completa en el volumen y levanta la nueva versión esperando su *health check*. Durante esos pasos hay una interrupción breve. Si falla el arranque, consulta los logs y usa la copia previa en un volumen nuevo. Conserva una imagen o revisión compatible con ese respaldo para volver a la versión anterior.

El flujo automático viene desactivado. Para activarlo, en GitHub crea un entorno `production`, configura `FORGE_SSH_KEY` y `FORGE_KNOWN_HOSTS` con la clave autorizada y la huella de servidor verificada, y las variables `FORGE_SSH_HOST` y `FORGE_SSH_USER`. Esa cuenta debe poder acceder a `~/forge`, leer el repositorio y operar Compose. Después establece `FORGE_DEPLOY_ENABLED=true` como **variable del repositorio**. Un push verificado en `main` invocará el mismo script en el VPS. Puedes requerir aprobación en el entorno de GitHub antes de conectar la clave. En un proveedor gestionado utiliza sus reglas de despliegue tras CI y respaldo del disco, en lugar de activar este flujo SSH.

## 6. Copias y traslado

**Por cuenta**. Configuración → Almacenamiento y copias genera un ZIP de tus registros y fotos. Restaurarlo reemplaza los registros y fotos de la cuenta que esté abierta. Una copia personal de FORGE 1.0 se puede importar con este método. Las relaciones sociales y el perfil público forman parte de la copia completa del servidor.

**Instancia completa**. Hazla desde el servidor con el servicio detenido. El ZIP incluye cuentas, hashes, comunidad, registros y fotos. Guarda una copia privada cifrada fuera del servidor y no la subas a GitHub.

```sh
docker compose stop forge
docker compose run --rm --no-deps forge python -m backend.instance_backup backup /app/data/traslado.zip
docker compose cp forge:/app/data/traslado.zip ./traslado.zip
docker compose start forge
```

Para trasladar una versión local antigua, usa primero el código y Dockerfile de FORGE 2.0 para construir la imagen con `docker compose build forge`. Conserva el nombre del proyecto y volumen originales. Detén la instalación antigua y usa el comando anterior de copia desde la nueva imagen para leer SQLite sin migrar el original.

En destino recupera en un volumen nuevo y vacío. Construye la imagen, detén cualquier instancia que vaya a usar ese puerto y ejecuta estos comandos desde el destino. El archivo `traslado.zip` va junto a `docker-compose.yml` de forma temporal:

```sh
docker compose --project-name forge-restaurado build forge
docker compose --project-name forge-restaurado run --rm --no-deps \
  -v "$PWD/traslado.zip:/tmp/traslado.zip:ro" forge \
  python -m backend.instance_backup restore /tmp/traslado.zip
docker compose --project-name forge-restaurado up -d --wait
```

En PowerShell sustituye `"$PWD/traslado.zip:/tmp/traslado.zip:ro"` por `"${PWD}/traslado.zip:/tmp/traslado.zip:ro"` y ejecuta el comando en una línea. Al arrancar, las migraciones convierten la cuenta antigua en administradora y conservan sus identificadores. Comprueba el acceso, las sesiones de entrenamiento y las fotos antes de retirar la instalación anterior. Utiliza el mismo nombre `forge-restaurado` en futuras operaciones sobre el volumen recuperado.
