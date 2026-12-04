# Arquitectura Nexochek

## Límite entre producto público y privado

- **Público:** `LandingPage`, páginas legales y navegación de marketing. CTA hacia `/login` o `/registro`. El bloque de producto es una ilustración promocional, no permite registrar movimientos ni es el tablero diario.
- **Privado:** `/app/*`, validado por `ProtectedRoute`. Solo `AppShell` y sus páginas operativas montan la gestión financiera. En móvil usa navegación inferior; en pantallas grandes usa sidebar. `AppShell` se comparte entre vistas privadas, nunca en marketing.
- **Acceso:** Supabase Auth cuando existen URL y anon key; de lo contrario el flujo de demostración crea una sesión local temporal. El código de demostración no debe confundirse con autenticación de producción.

## Datos

La app se inicializa con caché local por usuario y mantiene operaciones ligeras para una conexión intermitente. Con Supabase configurado, preferencias y objetivos se guardan en `user_settings` / `goals`, y los movimientos se escriben mediante RPCs validadas (`nexochek_save_movement` / `nexochek_delete_movement`) con lectura propia por RLS. La migración habilita RLS en todas las tablas públicas del producto, junto a perfiles, canales personalizados, recordatorios, códigos/referidos y planes. No hay clave de servicio en frontend. El detalle de cabeceras, Turnstile, límites y anti-copia está en [`security.md`](security.md).

La tasa de cambio es manual y editable. Los valores iniciales para VES, COP y PEN solo son referencia de arranque; no representan una fuente de mercado.

## Pendientes para un lanzamiento

1. Endurecer la cola offline incremental existente con resolución de conflictos avanzada, sincronización de perfil y carga de logos a un bucket privado de Supabase Storage.
2. Implementar el flujo de referido y entrega de bonificaciones en una función backend verificada; el cliente solo consulta su propio estado.
3. Aplicar la migración en Supabase staging; configurar verificación de correo/teléfono/WhatsApp, recuperación, política de contraseña, Turnstile y límites de Auth; probar RLS/RPC con dos cuentas.
4. Someter privacidad, términos, precios e impuestos a revisión jurídica/contable de los mercados de lanzamiento.
5. Hacer una auditoría externa de seguridad antes de operar con datos financieros reales.
