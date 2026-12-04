# Nexochek

**Tu centro de control financiero en la calle.**

Aplicación web progresiva para trabajadores independientes en Venezuela, Colombia y Perú. La implementación mantiene dos experiencias explícitamente separadas: una web pública informativa y una app operativa privada.

## Arquitectura de rutas

| Ruta | Experiencia | Propósito |
| --- | --- | --- |
| `/` | Pública | Marca, propuesta de valor, beneficios, funcionamiento, países, planes editables, FAQ y enlaces legales. No contiene el tablero diario ni formularios operativos. |
| `/terminos` | Pública | Borrador inicial de términos de servicio. |
| `/privacidad` | Pública | Borrador inicial de privacidad y tratamiento de datos. |
| `/login` | Acceso | Inicio de sesión con correo o teléfono/WhatsApp. Incluye acceso de demostración local. |
| `/registro` | Acceso | Registro conectado a Supabase Auth (si se configura) o creación de una sesión de demostración en local. |
| `/app` | Privada | Vista **Hoy**: resumen, metas, actividad y registro rápido de movimientos. |
| `/app/week` | Privada | Semana configurable, ganancia por día y resumen por canal. |
| `/app/history` | Privada | Historial filtrable por fecha, tipo y texto. |
| `/app/data` | Privada | Métricas, kilómetros, rendimiento y comparación por canal. |
| `/app/settings` | Privada | Perfil, país/moneda/tasa, metas, modalidad, canales, plan, referidos, respaldo y tema. |

Las rutas operativas están envueltas por `ProtectedRoute`; no se montan en la landing. El acceso de demostración guarda sus datos localmente en el navegador.

## Arquitectura de componentes

```text
src/
├── App.tsx                         # Rutas públicas y guardia del espacio privado
├── main.tsx                        # Providers, router y registro PWA
├── types.ts                        # Modelos de usuario, configuración y movimiento
├── components/
│   ├── AppShell.tsx                # Navegación privada adaptable (sidebar / barra móvil)
│   ├── PublicHeader.tsx            # Navegación exclusiva del sitio público
│   ├── MovementForm.tsx            # Ingresos, propinas, gastos, método, KM y nota
│   ├── MovementList.tsx            # Actividad reutilizable
│   ├── HelpAssistant.tsx           # Ayuda interactiva Q&A contextual
│   ├── ThemeToggle.tsx             # Tema claro / oscuro
│   └── Brand.tsx                   # Isotipo y lockup Nexochek
├── context/
│   ├── AuthContext.tsx             # Supabase Auth o sesión local de demo
│   └── FinanceContext.tsx          # Caché local-first + persistencia Supabase
├── pages/
│   ├── LandingPage.tsx             # Marketing; no contiene tablero operativo
│   ├── AuthPage.tsx                # Inicio de sesión y registro
│   ├── TodayPage.tsx               # Dashboard privado de Hoy
│   ├── WeekPage.tsx                # Semana y canales
│   ├── HistoryPage.tsx             # Historial y filtros
│   ├── AnalyticsPage.tsx           # Data / estadísticas
│   ├── SettingsPage.tsx            # Perfil, región, tasa, plataformas y respaldo
│   └── LegalPage.tsx               # Términos / privacidad
├── data/defaults.ts                # Países, tasas iniciales, demo y planes editables
└── lib/
    ├── analytics.ts                # Periodos y agregaciones
    ├── format.ts                   # Moneda y fechas
    └── supabase.ts                 # Cliente opcional por variables de entorno

supabase/migrations/202612040001_initial_schema.sql
```

## Desarrollo local

```bash
npm install
npm run dev
```

Abrir la URL local que muestra Vite. Sin credenciales de Supabase se pueden probar las pantallas desde **Explorar en modo demo**; el estado se mantiene en `localStorage` por usuario.

### Supabase

1. Crea un proyecto y copia las variables públicas de Project Settings → API.
2. Duplica `.env.example` como `.env.local` y completa:

   ```dotenv
   VITE_SUPABASE_URL=https://TU-PROYECTO.supabase.co
   VITE_SUPABASE_ANON_KEY=TU_ANON_KEY
   ```

3. Aplica `supabase/migrations/202612040001_initial_schema.sql` desde el SQL Editor o mediante Supabase CLI.
4. Configura los métodos de Auth y dominios de redirección en Supabase; habilita confirmación de correo/teléfono, proveedor SMS/WhatsApp, reglas de contraseña y los límites nativos de Auth. Para Cloudflare Turnstile, configura `VITE_TURNSTILE_SITE_KEY` en Vercel y guarda su clave secreta solo en la configuración CAPTCHA de Supabase Auth. La clave `service_role` **nunca** debe exponerse en Vite ni Vercel.
5. Los movimientos y preferencias se guardan en local primero; los movimientos pendientes conservan una cola de sincronización que se reintenta al recuperar conexión. Se sincronizan con `nexochek_save_movement` / `nexochek_delete_movement`, `user_settings` y `goals`. Las tablas personales aplican RLS y validación en PostgreSQL. El catálogo de planes es público de solo lectura y la gestión de licencias/recompensas queda reservada a backend privilegiado.

### Vercel

Importa el repositorio, selecciona el preset **Vite** y configura `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` y, si usarás CAPTCHA, `VITE_TURNSTILE_SITE_KEY` en Project Settings → Environment Variables. `vercel.json` configura el fallback SPA y cabeceras CSP/HSTS/anti-frame; el build se minifica y no publica source maps. La CSP permite los dominios estándar `*.supabase.co` y Cloudflare Turnstile; ajusta el origen si usas un dominio personalizado. El archivo `public/manifest.webmanifest` y `public/sw.js` dejan la base lista para instalarse como PWA; el service worker se registra en builds de producción.

Consulta [docs/security.md](docs/security.md) para RLS/RPC, Turnstile, límites de autenticación y los límites reales de las medidas anti-copia.

### Build y verificación

```bash
npm run typecheck
npm run build
```

## Configuración de producto

- Países y tasas iniciales de referencia: `src/data/defaults.ts`. Los valores son puntos de partida editables, **no cotizaciones en vivo**; la tasa manual se configura en Ajustes.
- Planes y precios referenciales: `src/data/defaults.ts` sirve como fallback local; al configurar Supabase, la landing consulta los planes activos de `public.plan_catalog`. Administra el catálogo con privilegios de backend, nunca con una clave de servicio en el frontend.
- La estimación de ganancia libre es: **ingresos + propinas − gastos − comisiones configuradas − costo por km opcional**. Cada nuevo movimiento conserva la tasa de referencia manual vigente al registrarse, además del monto local.
- Los textos legales son borradores iniciales y deben revisarse jurídicamente antes de un lanzamiento comercial.

## Identidad de marca

Los assets oficiales adjuntos están en `public/assets/`:
- `nexochek-isotipo.png`
- `nexochek-logo.png`
- `nexochek-logo-tagline.png`
- `nexochek-mark-192.png`, `nexochek-mark-512.png` y `nexochek-wordmark.png` (recortes optimizados para interfaz/PWA)

El isotipo optimizado se usa en la marca, pantalla de acceso, favicon/PWA y zona privada; el lockup tipográfico mantiene el contraste azul de **Nexo** y coral de **chek**. Los originales completos se conservan sin alterar.
