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

Un aviso unos minutos antes de cada bloque (a quien lo hace) y el domingo para organizar la semana. La app calcula los avisos de las próximas 8 días y los guarda en `push_queue`; cada minuto Supabase llama a la función `push`, que envía los que tocan.

1. SQL Editor: ejecuta `supabase/migrations/0006_avisos.sql` (tablas, permisos y el temporizador de cada minuto).
2. Edge Functions → Deploy a new function → Via Editor: llámala `push`, pega `supabase/functions/push/index.ts` y **desactiva «Verify JWT»** (la llama el temporizador, sin sesión).
3. Las claves de los avisos (VAPID) se crean solas la primera vez y se guardan en un almacén privado de Supabase Storage.
4. Cada persona, en su móvil y con su cuenta: Ajustes → «Activar avisos en este móvil». En iPhone, antes hay que añadir la app a la pantalla de inicio.

La función usa `SUPABASE_SERVICE_ROLE_KEY`, que Supabase pone solo dentro de la función: nadie la copia ni la pega.

## Casa (tareas del hogar, puntos y premios)

Pestaña «Casa»: cada tarea dice cada cuánto toca (cada N días, unos días concretos, cada mes o una vez) y quién la hace (siempre la misma persona, por turnos o se elige cada domingo en «Reparto de la semana»). Al hacerla se ganan ⭐ (10, 20 o 30 según el esfuerzo), que suben de nivel y se canjean por premios que pone la familia. Las tareas marcadas como compra llevan su propia lista.

1. SQL Editor: ejecuta `supabase/migrations/0008_casa.sql`. Crea `chores` y `rewards` (de toda la casa). La app también muestra un botón para copiar este código si falta.

La antigua sección Comida se ha quitado (sus tablas se pueden dejar o borrar; la app ya no las usa).


Para añadir una tarea basta con escribirla (o dictarla) de corrido en «Añadir una tarea de casa»: «basura cada 2 días, Cristian», «baño los sábados por turnos». `src/core/choreParse.ts` entiende cada cuánto, quién y por turnos en español, inglés y noruego, y lo que no se dice se rellena con lo típico de esa tarea. Las ideas sugeridas se añaden con un toque.
## Organizar la semana

Una vez a la semana (por defecto el domingo a las 17:00; cada persona lo cambia en Ajustes → Avisos) llega el aviso «🗓️ Toca organizar la semana». Abre un repaso guiado en 3 pasos: cómo fue la semana, el reparto de tareas de casa y los avisos de la agenda (choques, tareas sin asignar, ausencias).

La **Semana tipo** (Más → Semana tipo) guarda lo que se repite cada semana: trabajo, cole, gimnasio, paseos. La puesta en marcha guiada (Ajustes) son 3 pasos a toques: tareas de casa, semana tipo y cuándo organizáis la semana.

## Idiomas

La app está en español, inglés y noruego (bokmål). El idioma se elige al empezar o en Ajustes → Idioma, y se guarda por dispositivo.

- Los textos se escriben en español dentro de `t('…')` (`src/i18n/index.ts`). Las variables van entre llaves: `t('Hace {n} días', { n })`.
- Las traducciones están en `src/i18n/en.ts` y `src/i18n/nb.ts`, con el texto en español como clave.
- `tests/i18n.test.ts` falla si un texto con `t()` no está traducido a los dos idiomas.

## Borrar la cuenta

Ajustes → Cuenta → «Borrar mi cuenta». Necesita ejecutar una vez `supabase/migrations/0009_borrar_cuenta.sql` en el SQL Editor de Supabase. La función `delete_my_account()` solo puede borrar la cuenta de quien la llama, así que la app no necesita ninguna clave secreta.

- Si en la casa quedan otras personas con cuenta, la casa sigue: la ficha de quien se va se queda sin cuenta.
- Si era la última, se borra la casa entera con todos sus datos.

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
