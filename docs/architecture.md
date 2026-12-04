# Arquitectura Nexochek

## Límite entre producto público y privado

- **Público:** `LandingPage`, páginas legales, bienvenida y navegación de marketing. No hay enlace directo al tablero desde la web pública; CTA para instalar la PWA, iniciar sesión o registrarse. El bloque de producto es una ilustración promocional, no permite registrar movimientos ni es el tablero diario.
- **PWA privada:** `manifest.webmanifest` inicia directamente en `/app` con `display: standalone`; `sw.js` precarga el shell y devuelve el punto de entrada SPA para rutas profundas sin conexión. La experiencia de bienvenida guía la instalación en Android/iOS; al abrir `/app` en un navegador móvil se ofrece instalar en pantalla de inicio.
- **Privado:** `/app/*`, validado por `ProtectedRoute`. Solo `AppShell` y sus páginas operativas montan la gestión financiera. En móvil usa navegación inferior; en pantallas grandes usa sidebar. `QuickWindow` es un componente aislado para la ventanilla flotante y la pestaña de borde; funciona en el navegador/PWA. El contrato `quickWindowAdapter` deja una interfaz para un host Android futuro, pero no implementa ni solicita `SYSTEM_ALERT_WINDOW` sin un paquete/plugin nativo revisado.
- **Acceso:** Supabase Auth cuando existen URL y anon key, incluidos correo/teléfono y Google OAuth; de lo contrario el flujo de demostración crea una sesión local temporal. Google OAuth requiere que el operador habilite el proveedor en Supabase y configure los secretos en el panel; nunca se guardan en el cliente. El código de demostración no debe confundirse con autenticación de producción.

## Datos

La app se inicializa con caché local por usuario y mantiene operaciones ligeras para una conexión intermitente. Con Supabase configurado, preferencias y objetivos se guardan en `user_settings` / `goals`, y los movimientos se escriben mediante RPCs validadas (`nexochek_save_movement` / `nexochek_delete_movement`) con lectura propia por RLS. `device_trials` y `nexochek_claim_device_trial` validan una prueba de 30 días por UUID aleatorio guardado por navegador/PWA; no es una huella de hardware y se puede reiniciar al borrar el almacenamiento. El estado de trial/pase se valida en el servidor y las políticas de datos operativos exigen acceso vigente. La migración habilita RLS en todas las tablas públicas del producto, junto a perfiles, canales personalizados, recordatorios, códigos/referidos y planes. No hay clave de servicio en frontend. El detalle de cabeceras, Turnstile, límites y anti-copia está en [`security.md`](security.md).

La tasa de cambio es manual y editable. Los valores iniciales para VES, COP y PEN solo son referencia de arranque; no representan una fuente de mercado.

## Pendientes para un lanzamiento

1. Endurecer la cola offline incremental existente con resolución de conflictos avanzada, sincronización de perfil y carga de logos a un bucket privado de Supabase Storage.
2. Implementar el flujo de referido y entrega de bonificaciones en una función backend verificada; el cliente solo consulta su propio estado.
3. Aplicar la migración en Supabase staging; configurar verificación de correo/teléfono/WhatsApp, recuperación, política de contraseña, Turnstile y límites de Auth; probar RLS/RPC con dos cuentas.
4. Someter privacidad, términos, precios e impuestos a revisión jurídica/contable de los mercados de lanzamiento.
5. Hacer una auditoría externa de seguridad antes de operar con datos financieros reales.
