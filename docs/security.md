# Nexochek · seguridad y límites del navegador

Esta implementación es una base segura para desplegar, no una certificación OWASP ni una auditoría externa. La seguridad de producción requiere configurar los proveedores Supabase/Vercel y aplicar la migración al proyecto real.

## Supabase: identidad, RLS y validación

- La app cliente solo acepta `VITE_SUPABASE_URL`, la clave pública anon/publishable y, opcionalmente, `VITE_TURNSTILE_SITE_KEY`. Nunca agregues `SERVICE_ROLE_KEY`, un secreto Turnstile ni claves de IA a variables `VITE_*`.
- La migración habilita RLS en todas las tablas `public` que crea. Las filas personales aplican políticas de propietario/participante; `plan_catalog` solo permite lectura de planes activos. `profiles.plan_status` no es actualizable por el usuario.
- Los movimientos solo se pueden leer directamente por su propietario. Altas, cambios y bajas se tramitan por `nexochek_save_movement` / `nexochek_delete_movement`, que derivan el propietario de `auth.uid()`, validan límites/tipos y no aceptan un `user_id` del cliente.
- Preferencias, metas, canales y recordatorios conservan RLS de propietario y restricciones/checks/triggers en PostgreSQL. Referidos, códigos, catálogo y suscripciones no permiten que un cliente se acredite recompensas o planes.
- El usuario de frontend nunca recibe una clave de servicio. Los pagos, calificación de referidos y recompensas requieren una Edge Function/API de backend verificada; no se confían al navegador.

## Auth, Turnstile y rate limiting

1. En Cloudflare crea un sitio Turnstile y configura `VITE_TURNSTILE_SITE_KEY` en el entorno de Vercel. Es una clave pública y puede ir al navegador.
2. Configura el proveedor/canal y la **clave secreta** de Turnstile en la configuración CAPTCHA de Supabase Auth. El formulario envía el token a `signUp`/`signInWithPassword`; si se publica una site key, la verificación es obligatoria en el cliente.
3. Ajusta los límites nativos de Supabase Auth para los endpoints de OTP, correo/teléfono y contraseñas en el panel del proyecto; Turnstile no reemplaza el rate limiting. Configura el mínimo de contraseña en 8 caracteres para alinearlo con el formulario, activa confirmación de cuenta y los proveedores SMS/WhatsApp que realmente vayas a operar.
4. Supabase maneja persistencia/renovación de sesión. Ajustes incluye una acción de cierre global para invalidar sesiones activas; la salida normal cierra solo la sesión del dispositivo actual.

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
