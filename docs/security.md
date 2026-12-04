# Nexochek · seguridad y límites del navegador

Esta implementación es una base segura para desplegar, no una certificación OWASP ni una auditoría externa. La migración de sesiones, prueba compartida y referidos ya se aplicó al proyecto Supabase conectado; todavía hacen falta pruebas de integración en staging y una auditoría externa antes de operar con datos financieros reales.

## Supabase: identidad, RLS y validación

- La app cliente solo acepta `VITE_SUPABASE_URL`, la clave pública anon/publishable y, opcionalmente, `VITE_TURNSTILE_SITE_KEY`. Nunca agregues `SERVICE_ROLE_KEY`, un secreto Turnstile ni claves de IA a variables `VITE_*`.
- La migración habilita RLS en todas las tablas `public` que crea. Las filas personales aplican políticas de propietario/participante; `plan_catalog` solo permite lectura de planes activos. `profiles.plan_status` no es actualizable por el usuario.
- Los movimientos solo se pueden leer directamente por su propietario. Altas, cambios y bajas se tramitan por `nexochek_save_movement` / `nexochek_delete_movement`, que derivan el propietario de `auth.uid()`, validan límites/tipos y no aceptan un `user_id` del cliente.
- Preferencias, metas, canales y recordatorios conservan RLS de propietario y restricciones/checks/triggers en PostgreSQL. Referidos, códigos, catálogo y suscripciones no permiten que un cliente se acredite recompensas o planes.
- `device_trials` y `device_account_links` registran UUIDs first-party aleatorios y relaciones instalación/cuenta privadas. `nexochek_claim_device_trial` serializa reclamos, recorre el grupo conectado de cuentas e instalaciones y conserva en todas la fecha de inicio/vencimiento más antigua; no concede una segunda ventana al cambiar de dispositivo. El cliente no puede consultar ni editar esas tablas. Una instalación nueva se agrega al mismo reloj original de la cuenta y una cuenta nueva en una instalación conocida recibe el vencimiento existente.
- El UUID no es una huella de hardware ni se deriva de IP, GPS, canvas o fuentes. Es un control de abuso casual con el mismo almacenamiento del navegador; formatear, borrar los datos del sitio, usar modo privado o cambiar de navegador puede generar otro UUID. No se anuncia como bloqueo físico infalible; para mayor garantía harían falta señales verificadas y revisión de privacidad (por ejemplo, teléfono, pago o attestation).
- `user_active_sessions` guarda la única sesión Supabase admitida por cuenta. `nexochek_register_active_session` favorece la sesión Auth más reciente, revoca sesiones Auth anteriores y devuelve el estado de reemplazo; cada tabla/RPC operativa también comprueba ese estado, por lo que un access token JWT ya emitido queda bloqueado antes de expirar. El cliente consulta periódicamente y al volver a la pestaña para mostrar el aviso de cierre.
- La prueba o suscripción se valida en PostgreSQL. Un RPC de escritura de movimientos y su trigger verifican entitlement/sesión. `profiles.plan_status = 'active'` por sí solo nunca acredita un Pase Pago; la suscripción debe estar activa y dentro de sus fechas.
- El referido se crea en el trigger de altas Auth. Un trigger de inserción de movimientos registra actividad con hora del servidor y califica/recompensa en PostgreSQL; el navegador no puede insertar actividad ni cambiar estado/premios. Umbral publicado: cinco movimientos nuevos de al menos una unidad local cada uno, tres ingresos que sumen al menos cinco unidades, repartidos en tres fechas UTC y con 48 horas entre primera y última actividad. Se bloquea la recompensa si ambas cuentas comparten una instalación conocida. Las cuentas, dispositivos físicos y actividad no se verifican por attestation; aplicar controles adicionales requiere revisión de privacidad.
- El usuario de frontend nunca recibe una clave de servicio. La compra de planes todavía requiere una Edge Function/API y proveedor de pago configurados; no se confía al navegador.

## Auth, Turnstile y rate limiting

1. En Cloudflare crea un sitio Turnstile y configura `VITE_TURNSTILE_SITE_KEY` en el entorno de Vercel. Es una clave pública y puede ir al navegador.
2. Configura el proveedor/canal y la **clave secreta** de Turnstile en la configuración CAPTCHA de Supabase Auth. El formulario envía el token a `signUp`/`signInWithPassword`; si se publica una site key, la verificación es obligatoria en el cliente.
3. Ajusta los límites nativos de Supabase Auth para los endpoints de OTP, correo/teléfono y contraseñas en el panel del proyecto; Turnstile no reemplaza el rate limiting. Configura el mínimo de contraseña en 8 caracteres para alinearlo con el formulario, activa confirmación de cuenta y los proveedores SMS/WhatsApp que realmente vayas a operar.
4. Para Google OAuth, activa Google en **Authentication → Providers**, configura el Client ID/Secret en Supabase (no en variables `VITE_*`) y registra `https://ldxgqzkzylimapbkdnxb.supabase.co/auth/v1/callback` en Google Cloud. Mantén `https://nexochek.vercel.app/**` como redirect permitido. Solo entonces configura `VITE_GOOGLE_OAUTH_ENABLED=true` en Vercel para mostrar el botón; permanece oculto mientras el proveedor no esté listo.
5. El RPC de sesión debe ejecutarse al iniciar; la app no abre las rutas privadas hasta que el servidor marque activa la sesión. Al iniciar otra sesión, se revocan las anteriores y las políticas RLS bloquean inmediatamente sus JWT aún vigentes; el cliente comprueba el estado cada 20 segundos y al recuperar foco. Ajustes conserva una acción de cierre global; la salida normal cierra la sesión local y elimina su marcador de acceso del servidor.

No configures un secreto de Turnstile como `VITE_TURNSTILE_SECRET_KEY`: todo valor con prefijo `VITE_` se publica al navegador.

## Vercel: cabeceras y CSP

`vercel.json` aplica CSP, `X-Frame-Options: DENY`, HSTS, `nosniff`, Referrer-Policy, Permissions-Policy y CORP. HSTS solo protege cuando el sitio ya se sirve por HTTPS. La CSP permite los endpoints estándar `*.supabase.co` y Cloudflare Turnstile; si usas un dominio personalizado de Supabase, añade únicamente ese origen específico. El build no genera source maps públicos y mantiene minificación activa.

La política `geolocation=()` y la ausencia de uso de la API de geolocalización impiden el rastreo GPS en este despliegue. Si el producto incorporara ubicación en el futuro, habría que cambiar esa política y solicitar consentimiento explícito primero.

## Protección de contenido e imágenes

La selección/arrastre casual, el menú contextual y los atajos de copiar/guardar se bloquean únicamente sobre superficies marcadas como `protected-copy`. Los campos de formulario y los datos exportados por el usuario conservan su uso normal. Los assets usan `draggable="false"`; Vercel envía `Cross-Origin-Resource-Policy: same-origin` para desincentivar hotlinking en navegadores.

**Límite importante:** ningún control frontend puede impedir que una persona descargue una imagen que el navegador necesita recibir para mostrarla, ni bloquear capturas, herramientas de desarrollo o clientes HTTP. Estas medidas son disuasorias, no DRM. No se afirma protección absoluta contra copia; no publiques material confidencial como asset estático.

## Verificación antes de producción

- Aplicar y probar la migración en un proyecto Supabase de staging con dos cuentas distintas. Verificar que cada tabla no revela filas ajenas y que un usuario no puede cambiar `plan_status`, insertar movimientos por REST directo ni modificar una fila de otro propietario.
- Probar CAPTCHA, límites de Auth, recuperación/confirmación, SMS/WhatsApp y cierre global con los proveedores habilitados.
- Revisar las cabeceras CSP y los logs del navegador en el dominio real; añadir solo los orígenes estrictamente necesarios.
- Someter RLS, SQL, CSP y flujos de cuenta a revisión de seguridad externa antes de guardar información financiera real.
