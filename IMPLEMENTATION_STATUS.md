# Estado de implementación — FORGE 2.0

## Cambios sobre FORGE 1.0

| Área | Entrega |
|---|---|
| Interfaz | Inicio con próxima sesión, semana interactiva, métricas reales, favoritos y actividad. Navegación móvil de cinco pestañas y barra de escritorio plegable. Ajustes de tema con siete paletas y alto contraste. |
| Entrenamiento | Serie con una pulsación, teclado numérico, total en curso, grupos plegables, reutilización de cargas, ajustes de 2,5 kg, descanso circular y temporizador con ajustes de tiempo. |
| Consulta | Biblioteca original de 186 ejercicios y variantes privadas con última carga y mejor marca. Calendario mensual, semanal, agenda, colores de rutina y mapa anual. Se conservan las gráficas, el mapa muscular, las medidas, las fotos y los objetivos. |
| Cuentas | Migración SQL de la cuenta antigua a administradora. Aislamiento por propietario, invitaciones revocables con usos y caducidad, amistades, bloqueos y grupos privados. |
| Privacidad | Visibilidad privada por defecto para rutinas, récords, estadísticas, entrenamientos, logros, actividad y ranking. Audiencias de amigos, grupos seleccionados y usuarios autorizados. Fotos corporales, medidas y notas permanecen en la cuenta. |
| Clasificaciones | Métricas de carga, repeticiones, 1RM, constancia, volumen por ejercicio y cardio. Comparador absoluto y porcentual con sesiones reales, podio, posición propia y desempate determinista. |
| Comunidad | Perfiles, imágenes de perfil y portada, logros, XP, rangos, actividad privada, reacciones, notificaciones de amistades, invitaciones de grupo, logros y felicitaciones. |
| Datos | Borrador de entrenamiento persistente en IndexedDB, operación identificada y ligada a la cuenta, reintento y conflicto explícito. Copias personales aisladas y copia completa mediante CLI. |
| Producción | Docker, Compose, volumen persistente, puerto configurable, comprobación de salud, procedimientos de actualización y restauración, CI y despliegue SSH opcional. |

## Criterios de competición y experiencia

- Los resultados se calculan al consultar. Editar o eliminar una sesión o retirar el consentimiento afecta a la siguiente consulta. Las consultas conjuntas usan días de Europe/Madrid y una fórmula Epley compartida para series compatibles de 1 a 10 repeticiones. Se excluyen calentamiento, aproximación y sesiones abiertas.
- Una variante propia necesita una equivalencia explícita y una modalidad, lateralidad y equipo compatibles. Para máquinas, Smith y poleas se requiere una referencia acordada, guardada en la configuración del ejercicio antes de registrarlo. La carga de mancuernas se interpreta por mancuerna. Las modalidades de fuerza unilateral, asistida y lastrada quedan fuera del ranking de carga hasta contar con clasificaciones específicas. En fuerza relativa, el permiso es separado y la puntuación se redondea a una décima.
- Se omiten quienes carecen de registros compatibles. Los empates comparten posición. Para el orden visual entre empates se usa la fecha de la marca y después el identificador de cuenta. La mejora porcentual y en carga usa la primera y última marca comparable y requiere actividad en tres días.
- La experiencia se deriva de los datos. Se conceden 40 XP por día con sesión completa de al menos un minuto y 5 XP por récord, con un máximo de 100 récords puntuables. Cada 200 XP aumenta el nivel. Los rangos se agrupan en tramos de cuatro niveles y llegan hasta FORGE LEGEND. Las notificaciones de insignias se deduplican por cuenta e insignia. Las marcas son autorregistradas.

## Verificación realizada

- Antes de editar se ejecutaron las pruebas originales y se guardó una copia de la base Cloud versión 3. También se hizo una copia completa con el servicio detenido antes de aplicar la migración.
- Pasaron 13 pruebas de API, migraciones y analítica. Incluyen el catálogo de 186 ejercicios, conservación de filas y sesión antigua, invitación válida y agotada, aislamiento de registros y fotos, restauración por cuenta, revocación del consentimiento, variante incompatible, calentamiento, grupos, bloqueo y repetición idempotente.
- Pasaron tres pruebas de Playwright en Chromium. Cubren entrenamiento y recuperación tras desconexión, medidas y fotos, invitación seguida de amistad, ranking y comparador entre dos sesiones de navegador, retirada de permiso, y navegación a 320, 360, 375, 390, 412 y 430 px.
- La imagen de producción se construyó y arrancó como usuario sin privilegios. La prueba de humo recreó un contenedor sobre el mismo volumen y comprobó cuenta, catálogo, frontend y salud. Se restauró una copia completa en un directorio temporal y se verificó la integridad tras migrarla.
- Se revisaron las capturas del inicio en Chromium a 390 y 1440 px. La emulación no sustituye pruebas con Android, iPhone, Safari o Firefox físicos. Docker, el navegador y las pruebas usaron datos temporales.

## Pendientes y límites

- No se almacenan posiciones históricas de ranking ni se notifican cambios de posición. Las insignias incluyen hitos de sesiones, récords y mejora porcentual. Quedan pendientes las insignias por objetivos, planificación constante, liderato y umbrales de fuerza, así como avisos automáticos de récords, objetivos y cambios de ranking.
- El feed incluye entrenamientos, récords, logros e incorporaciones a grupos visibles. Quedan pendientes los eventos explícitos de objetivos alcanzados y mejoras, y la gráfica de radar del perfil. El inicio enlaza a los rankings desde Comunidad y muestra actividad compartida, sin tarjeta de posición automática.
- El mapa muscular mantiene el cálculo por grupo de la versión anterior. Varias zonas anatómicas comparten agregados. La API de estado sirve el historial personal como un conjunto, aunque varias pantallas lo presentan por lotes. La carga concurrente con comunidades grandes sigue sin medirse.
- La cola IndexedDB permite registrar una sesión abierta durante una interrupción. Iniciar sesión o recuperar datos privados tras un arranque en frío requiere red. El reintento al reconectar depende de que FORGE esté abierto. El almacenamiento local depende del navegador y puede desaparecer si se borran sus datos.
- La instalación PWA, rotación, teclado y áreas seguras se han desarrollado para navegadores modernos. El sonido y la vibración dependen del sistema y la actividad de la pestaña. No se ofrece push ni se garantiza una alarma en segundo plano.
- La revisión de seguridad consistió en pruebas de aislamiento, autenticación e invitaciones. Quedan pendientes una auditoría independiente y pruebas de carga sostenida. GitHub Actions y la automatización SSH se entregan configurables, sin un repositorio remoto ni VPS conectado en esta sesión.

El procedimiento de GitHub, HTTPS, invitaciones y traslado desde la versión local está en `DEPLOYMENT.md`.
