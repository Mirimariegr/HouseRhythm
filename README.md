# HouseRhythm

La agenda de toda la casa: personas y mascotas, quién acompaña a quién y avisos cuando algo no encaja. Pensada para el móvil y para cabezas con TDAH: primero lo que toca **ahora**, después **lo siguiente**, y nada más.

## Arrancar en local

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # tests del planificador
npm run build    # genera dist/
```

Sin configurar nada, la app funciona en **modo de prueba**: los datos se guardan en el navegador. En la primera pantalla puedes crear una casa vacía o pulsar **«Probar con un ejemplo»**.

## Qué hace

- **Familia**: personas y mascotas con nombre, imagen (emoji o foto), color, «prioritario» y «puede acompañar».
- **Tres tipos de cosas**:
  - **Fijo**: trabajo, citas, clases. Puede repetirse cada semana, tener trayecto de ida y vuelta y cruzar la medianoche.
  - **Rutina**: se repite a la misma hora (paseos, comidas…). Se puede anular, mover o reasignar **solo un día**.
  - **Tarea**: tiene duración pero no hora; la app busca el hueco. Puede partirse en trozos y tener un «primer paso».
- **«Necesita a alguien»**: si una rutina o cita de la mascota lo necesita, la app elige responsable: la persona preferida si está libre; si no, quien acompañaba justo antes; si no, quien tenga menos carga. En la agenda de esa persona aparece marcado: «🐶 Sansa · te toca a ti».
- **Avisos**: rojo si nadie puede estar con la mascota o si dos cosas fijas se solapan; ámbar si una rutina choca.
- **Biblioteca**: actividades predefinidas (turnos, veterinario, paseo, cocinar…) y las que guardéis vosotros.
- **Vistas**: «Ahora» (tarjeta grande con cuenta atrás), agenda por día con filtro por miembro, y cinta del día (05:00–24:00).
- Tema claro y oscuro según el sistema. Instalable en el móvil (PWA).

## Estructura

```
src/core/            lógica pura, sin interfaz ni base de datos
  model.ts           tipos del dominio
  planner/           buildWeek(): el planificador
  library.ts         actividades predefinidas
src/data/            dónde se guardan los datos (navegador o Supabase)
src/ui/              pantallas
src/i18n/            textos de la interfaz (es.ts)
supabase/migrations  esquema de base de datos con RLS
public/examples/     escenario de ejemplo (también lo usan los tests)
tests/               tests del planificador (Vitest)
```

## Conectar Supabase (casa compartida entre móviles)

1. Crea un proyecto en [supabase.com](https://supabase.com).
2. En **SQL Editor**, pega y ejecuta `supabase/migrations/0001_init.sql` después `supabase/migrations/0002_grants.sql` `supabase/migrations/0003_compras.sql` y `supabase/migrations/0004_registro.sql`.
3. En **Authentication → URL Configuration**, añade la URL de la app (por ejemplo `http://localhost:5173` y la de GitHub Pages) a las *Redirect URLs*.
4. Copia `.env.example` a `.env.local` y rellena `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (en **Project Settings → API**).
5. `npm run dev`. Ahora la app pide email (enlace mágico, sin contraseña), crea la casa en Supabase y desde **Ajustes → Crear enlace de invitación** puedes invitar al resto.

Cada casa solo ve sus datos (row level security). Los cambios de uno llegan solos al móvil del otro (Realtime).

## Organizador (Claude)

Un asistente experto en organizar agendas que **solo propone**: añadir, asignar, mover o quitar. Su respuesta está limitada por un esquema JSON y la función no toca la base de datos; la app enseña cada propuesta con su motivo, la persona elige cuáles aplicar y puede deshacerlas.

- Código: `supabase/functions/organizer/index.ts` (Edge Function). La clave de Claude vive solo en Supabase.
- Modelo: `claude-opus-5-5` por defecto, con reintento automático en otro modelo si el primero rechaza la petición (`fallbacks: "default"`). Se puede cambiar con el secreto `CLAUDE_MODEL`.
- Puesta en marcha:
  1. Crea una clave en console.anthropic.com → API Keys.
  2. En Supabase → Edge Functions → Secrets, añade `ANTHROPIC_API_KEY` con esa clave.
  3. En Supabase → Edge Functions → Deploy a new function → Via Editor, llámala `organizer`, pega el contenido de `index.ts` y despliega (deja activado «Verify JWT»). Si cambia el código, vuelve a pegarlo y despliega.

## Avisos en el móvil (Web Push)

Un aviso unos minutos antes de cada bloque (a quien lo hace) y el domingo para organizar la semana. La app calcula los avisos de las próximas 36 horas y los guarda en `push_queue`; cada minuto Supabase llama a la función `push`, que envía los que tocan.

1. SQL Editor: ejecuta `supabase/migrations/0006_avisos.sql` (tablas, permisos y el temporizador de cada minuto).
2. Edge Functions → Deploy a new function → Via Editor: llámala `push`, pega `supabase/functions/push/index.ts` y **desactiva «Verify JWT»** (la llama el temporizador, sin sesión).
3. Las claves de los avisos (VAPID) se crean solas la primera vez y se guardan en un almacén privado de Supabase Storage.
4. Cada persona, en su móvil y con su cuenta: Ajustes → «Activar avisos en este móvil». En iPhone, antes hay que añadir la app a la pantalla de inicio.

La función usa `SUPABASE_SERVICE_ROLE_KEY`, que Supabase pone solo dentro de la función: nadie la copia ni la pega.

## Comida (menú, kcal, peso)

Se enciende en Ajustes → Funciones → «Comida» y sustituye la pestaña Compra (que queda dentro).

1. SQL Editor: ejecuta `supabase/migrations/0007_comida.sql`. Crea `foods`, `recipes` y `meals` (de toda la casa) y `body` (peso, medidas y objetivo: **solo lo ve quien lo apunta**).
2. Alimentos: una base de básicos sin marca, los que creáis vosotros y la búsqueda / escáner de códigos con [Open Food Facts](https://world.openfoodfacts.org) (gratuito, sin clave).

## Publicar en GitHub Pages

El workflow `.github/workflows/deploy.yml` publica al hacer push a `main` (o a mano desde *Actions*). En *Settings → Pages* elige *Source: GitHub Actions*. La versión publicada lee la conexión a Supabase de `.env.production` (la clave *anon/publishable* es pública por diseño; la seguridad la pone RLS). Nunca pongas ahí la clave *service_role* ni la *secret*.

## Reglas del planificador

1. **Fijos** primero (incluidos los semanales, la segunda mitad de los turnos nocturnos del día anterior y los trayectos). Si dos se solapan: conflicto.
2. **Rutinas**: primero las de miembros prioritarios, por hora. Si necesitan a alguien se asigna responsable; si nadie está libre: «Nadie está libre para estar con X».
3. **Tareas flexibles** en el primer hueco (pasos de 5 min, franja por defecto 08:00–21:00). Las que no caben van a «Para recolocar».

## Próximos pasos

- Escribir en lenguaje natural («Cristian turno de tarde el jueves») con Claude y vista previa antes de guardar.
- Avisos en el móvil («en 5 minutos te toca el paseo»).
- Exportar la semana a Google Calendar (.ics).
