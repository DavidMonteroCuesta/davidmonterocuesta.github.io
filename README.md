# FORGE 4.0 — ASCENSION

Aplicación privada por invitación para registrar entrenamientos de fuerza y cardio, planificar rutinas, seguir el progreso y comparar marcas entre amigos. La interfaz se sirve en español y la configuración inicial utiliza kg, cm y Europe/Madrid.

## GitHub Pages y Supabase

Producción: frontend estático en GitHub Pages y datos en Supabase (14 migraciones en `supabase/migrations/`, que son la fuente de verdad del esquema; las ya aplicadas no se editan, se crea una nueva). Reglas de trabajo y seguridad en `CLAUDE.md`; historial de cambios de la versión en `PATCH_INSTRUCTIONS.md`.

La instalación web se prepara con [SUPABASE_SETUP.md](SUPABASE_SETUP.md).
En desarrollo, crea `frontend/.env.local` a partir de `frontend/.env.example`, configura la URL y clave publicable de Supabase y ejecuta `npm ci` y `npm run dev` en la carpeta `frontend`.
Aplica las migraciones y configura Auth antes de iniciar sesión. La modalidad Docker que se describe más abajo conserva el servidor anterior para uso local o reversión. [DEPLOYMENT.md](DEPLOYMENT.md)

## Instalación con Docker

Requisitos: un servidor Linux, Docker con Compose y espacio persistente. El navegador y la API comparten origen. Un alojamiento estático no puede ejecutar la API ni almacenar el archivo de datos.

```sh
cp .env.example .env
openssl rand -hex 24
```

Guarda el código generado como `FORGE_SETUP_CODE` en `.env`. Protege este archivo mediante permisos de lectura para el propietario. Luego:

```sh
docker compose up --build -d
curl -fsS http://127.0.0.1:3000/api/health
```

Abre `http://localhost:3000`, entra en **Cuenta privada** y configura el usuario con el código. La contraseña debe tener al menos 12 caracteres. Tras crear la cuenta puedes borrar el código de `.env` y recrear el servicio con `docker compose up -d`.

El volumen `forge_data` contiene SQLite, las fotos y las copias. Conserva el volumen al actualizar. Evita `docker compose down -v` salvo que quieras eliminar los datos. Mantén una instancia del servicio por volumen.

## Dominio y HTTPS

1. Configura un registro DNS A o AAAA de tu dominio que apunte al servidor.
2. Mantén `FORGE_BIND=127.0.0.1`, usa `FORGE_SECURE_COOKIE=1` y recrea el servicio.
3. Configura un proxy HTTPS en el servidor. Con Caddy, este ejemplo activa TLS para un dominio válido:

```caddyfile
forge.example.com {
    encode zstd gzip
    request_body {
        max_size 110MB
    }
    reverse_proxy 127.0.0.1:3000
}
```

Abre al exterior 80 y 443. La aplicación permanece accesible solo a través del proxy. El navegador puede ofrecer la instalación PWA al acceder por HTTPS.

## Ejecución local sin Docker

Se necesita Python 3.12 y Node.js 24.

```sh
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements-dev.txt
(cd frontend && npm ci && npm run build)
export FORGE_SETUP_CODE="$(openssl rand -hex 24)"
.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 3000
```

Ejecuta estos comandos desde la raíz. `FORGE_DATA` controla el directorio de datos, que por defecto es `./data`. Mantén el código de alta en tu gestor de secretos mientras configuras la cuenta.

## Uso, copias y traslado

- **Ejercicios** permite buscar en el catálogo, guardar favoritos y crear variantes. **Rutinas** conserva plantillas independientes de los entrenamientos. El registro de series indica cuándo se ha guardado la sesión en el servidor.
- La vista de un ejercicio usa las convenciones de carga guardadas en cada entrenamiento. La carga externa con dos mancuernas multiplica el peso por dos. La asistencia se compara a igual número de repeticiones. Epley y Brzycki producen estimaciones.
- En **Configuración → Almacenamiento y copias**, crea una copia ZIP y descárgala. Contiene una instantánea transaccional de SQLite y las fotografías. El ZIP personal contiene registros y fotos privados. Las cuentas, sus hashes y los datos sociales se incluyen en la copia de instancia para administradores descrita en DEPLOYMENT.md.
- Restaura un ZIP desde este mismo menú. La restauración reemplaza los registros y las fotografías de la cuenta iniciada. Crea antes otra copia si quieres conservar el estado actual. La cuenta y la contraseña de destino se conservan.
- Para trasladar un servidor, puedes configurar una cuenta nueva en el destino y restaurar el ZIP. Para trasladar también las credenciales, detén el servicio y copia todo el volumen `forge_data` al destino mientras está detenido. Conserva permisos y propietario del servicio.
- Actualiza después de realizar una copia. Sustituye el código, conserva `.env` y el volumen y ejecuta `docker compose up -d --build`. Comprueba `/api/health` y vuelve a iniciar sesión si es necesario. Para volver a una versión anterior con otro esquema, utiliza una copia tomada con esa versión en un volumen distinto.
- JSON conserva los objetos exportados y CSV ofrece una fila por registro. Para restaurar fotos y registros usa el ZIP.

## Arquitectura

- React, TypeScript y Vite. Rutas secundarias de carga diferida, gráficas Recharts, Lucide y un sprite SVG deportivo propio.
- FastAPI y SQLAlchemy Core sobre SQLite en modo WAL. La aplicación realiza migraciones SQL versionadas en el arranque con `PRAGMA user_version` y una transacción de escritura. El catálogo base se inicializa de forma idempotente y las ediciones pertenecen a la cuenta.
- Cuentas, sesiones, catálogo, revisiones y fotografías tienen tablas SQLite. Los documentos del dominio guardan los ejercicios y las series dentro de su sesión. Cada sesión conserva la convención de carga y los músculos de cada ejercicio en ese momento.
- La API comprueba la revisión esperada de cada registro. Un conflicto conserva el borrador local para que puedas descargarlo o cargar la versión actual del servidor.
- La contraseña usa Argon2id y las sesiones usan cookies HttpOnly y SameSite. Las fotografías se guardan fuera del árbol público, se validan y se recodifican a JPEG.
- La caché PWA se limita a recursos públicos del frontend. La recuperación de ediciones pendientes durante una sesión usa un borrador local y reintenta al recuperar la conexión.

Consulta `IMPLEMENTATION_STATUS.md` para conocer el alcance comprobado y sus limitaciones.

## Pruebas

```sh
.venv/bin/python -m pytest -q
(cd frontend && npm run build)
(cd frontend && npx playwright install chromium)
tests/e2e.sh
```

Si ya tienes Chromium, ejecuta `FORGE_CHROMIUM=/ruta/a/chromium tests/e2e.sh`. Ambos tipos de pruebas usan bases temporales. En una red corporativa con una CA adicional, pasa el certificado autorizado como secreto de compilación con `docker build --secret id=forge_ca,src=/ruta/CA.pem -t forge .`.

Fotografía del panel de Danielle Cerullo en Unsplash. Barlow Condensed y DM Sans se sirven de forma local bajo sus licencias OFL.
