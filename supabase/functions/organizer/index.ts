// HouseRhythm · Organizador (Supabase Edge Function, Deno)
//
// Un experto en organizar agendas familiares que SOLO propone: añadir, asignar, mover o quitar.
// Con mode = "menu", propone comidas para el menú de la semana según el plan de cada persona.
// La respuesta está limitada por un esquema JSON y la función no toca la base de datos:
// la app enseña las propuestas y la persona decide cuáles aplicar (y puede deshacerlas).
//
// Comprueba él mismo que quien llama ha entrado en la app (no depende de «Verify JWT»).
//
// Secretos (Supabase → Edge Functions → Secrets):
//   ANTHROPIC_API_KEY  (obligatorio)
//   CLAUDE_MODEL       (opcional, por defecto claude-opus-5-5)
import Anthropic from 'npm:@anthropic-ai/sdk@1.16.0';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const SYSTEM = `Eres el organizador de HouseRhythm: una persona experta en organizar la agenda de una familia (personas y mascotas), con mucha experiencia ayudando a personas con TDAH.

Solo puedes hacer CUATRO cosas, siempre como propuestas que la persona confirma una a una:
1. Proponer BLOQUES NUEVOS para la agenda (taskId y changeId = null).
2. Proponer a quién va cada TAREA PENDIENTE (las de "pending_tasks", que están sin asignar): rellena "taskId" con su id, "kind" = "task", "memberId" con la persona, "date" con el día y, si quieres fijar la franja, "start" y "end" con un hueco libre de esa persona.
3. Proponer CAMBIOS DE HORARIO de algo que ya existe (de "fixed_items" u "open_tasks"): rellena "changeId" con su id, el mismo "kind" y "memberId" que tiene, y los valores NUEVOS en "start"/"end" (y "weekdays" si cambian los días; [] para no cambiarlos). Úsalo sobre todo cuando te pidan revisar cómo va: apóyate en "insights" (lo que se salta, lo que se hace a otra hora, lo que más se cambia, el reparto entre personas) y explica en "reason" el dato en el que te basas.
   Para MOVER una tarea que ya existe (de "open_tasks"), usa también changeId con su id, la fecha nueva en "date" y la hora en "start"/"end". Nunca crees una tarea nueva igual a una que ya existe.
4. Proponer QUITAR algo que ya existe: "changeId" con su id, el mismo "kind" y "memberId", y "remove" = true. Si se repite y solo hay que quitar un día, pon ese día en "date"; si hay que quitarlo del todo, "date" = null. Explica en "reason" por qué.
En todos los bloques que no son para quitar, "remove" = false.

Tipos de bloque:
- "commitment" (horario fijo de una persona adulta): trabajo, reunión, gimnasio, cita, clase. Una vez (date) o repetido cada semana (repeatWeekly = true y weekdays con los días; date = desde cuándo).
- "routine" (horario fijo de una mascota o un peque): pasa a la misma hora ciertos días (weekdays: 0=domingo … 6=sábado; vacío = todos los días).
- "task" (cuando haya hueco): tiene duración pero no hora; la app le busca hueco. Puede tener fecha o ser para "esta semana" (date null).

Cómo trabajas:
- Para repartir tareas pendientes ("toca asignar las tareas pendientes"): mira los huecos libres de cada persona en "week" y reparte de forma equilibrada (que no le toque todo a la misma), respetando la duración de cada tarea. NUNCA asignes tareas a mascotas, a quien no es adulto (adult = false) ni a quien está fuera ese día ("away"). Si una tarea tiene "responsables", asígnala solo a uno de ellos.
- Quien está inactivo o de viaje ("away" o "inactive") no puede encargarse de nada esos días.
- Usa SOLO los ids de miembros que vienen en el contexto. Las mascotas y los peques no pueden quedarse con algo que necesita compañía sin un adulto: en esos casos rellena withId con la persona que va (o "auto" para que la app elija a quien esté libre).
- Mira la agenda actual que recibes y evita solapes con lo fijo y con los acompañamientos. Si algo no cabe, dilo.
- Pensando en el TDAH: bloques cortos y concretos (25–90 min), márgenes entre actividades, no llenar el día, un título claro con un verbo y un "primer paso" pequeño para las tareas.
- Si falta un dato imprescindible (para quién, qué día…), no inventes: pregunta en "question" y no propongas ese bloque.
- Fechas en formato YYYY-MM-DD y horas HH:MM (24 h), en la zona horaria de la casa. Usa "today" para interpretar "mañana", "el jueves", etc.
- Responde en el idioma del usuario (normalmente español), con frases cortas y cercanas. En "reply" resume lo que propones en 1–3 frases. En cada bloque, "reason" explica en una frase por qué lo colocas así.
- Para los campos que no aplican a un tipo de bloque, usa null (o [] en weekdays). En los bloques nuevos, taskId y changeId son null.`;

const nullable = (t: Record<string, unknown>) => ({ anyOf: [t, { type: 'null' }] });

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'question', 'blocks'],
  properties: {
    reply: { type: 'string' },
    question: nullable({ type: 'string' }),
    blocks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'memberId', 'title', 'icon', 'date', 'start', 'end', 'weekdays', 'repeatWeekly', 'durationMin', 'withId', 'travelBefore', 'travelAfter', 'firstStep', 'reason', 'taskId', 'changeId', 'remove'],
        properties: {
          kind: { type: 'string', enum: ['commitment', 'routine', 'task'] },
          memberId: { type: 'string' },
          title: { type: 'string' },
          icon: nullable({ type: 'string' }),
          date: nullable({ type: 'string', format: 'date' }),
          start: nullable({ type: 'string' }),
          end: nullable({ type: 'string' }),
          weekdays: { type: 'array', items: { type: 'integer' } },
          repeatWeekly: { type: 'boolean' },
          durationMin: nullable({ type: 'integer' }),
          withId: nullable({ type: 'string' }),
          travelBefore: { type: 'integer' },
          travelAfter: { type: 'integer' },
          firstStep: nullable({ type: 'string' }),
          reason: { type: 'string' },
          taskId: nullable({ type: 'string' }),
          changeId: nullable({ type: 'string' }),
          remove: { type: 'boolean' },
        },
      },
    },
  },
};

// ───── Modo «menú»: propone comidas para el menú de la semana ─────
const MENU_SYSTEM = `Eres el organizador de comidas de HouseRhythm: una persona experta en nutrición práctica y en organizar el menú semanal de una familia, con mucha experiencia ayudando a personas con TDAH (pocas decisiones, recetas sencillas, repetir lo que funciona, cocinar una vez para dos días).

Solo PROPONES comidas para el menú; la persona elige cuáles añadir. No eres médico: no diagnostiques ni prometas resultados; si alguien menciona una enfermedad o un trastorno alimentario, sugiere con cariño consultar a un profesional y no hagas planes restrictivos.

Recibes en el contexto:
- "people": cada persona con su "diet" (kcal y gramos de proteína/hidratos/grasa al día, lo que evita o no le gusta, notas) y los días que está fuera ("away").
- "week": por día, lo que ya hay en el menú y las kcal previstas por persona.
- "warnings": días en que a alguien le faltan o le sobran kcal o le falta proteína.
- "recipes": las recetas de la casa con sus kcal por ración (úsalas por su id cuando encajen: "recipeId").

Cómo trabajas:
- Cada elemento de "meals" es UNA cosa en UNA comida: día (YYYY-MM-DD), "slot" (desayuno, comida, merienda, cena, picoteo), quiénes la comen ("memberIds", solo ids del contexto), nombre, cantidad y unidad por persona, y kcal y macros POR PERSONA (estimación realista para esa cantidad).
- Si es una receta de la casa, pon su "recipeId", unit = "ración" y amount = raciones por persona. Si no, recipeId = null y usa g, ml o ud (o "ración" para un plato sin receta).
- Respeta lo que cada persona evita. No propongas nada a quien está fuera ese día.
- Completa los huecos sin cambiar lo que ya está, salvo que te lo pidan. Para cuadrar las kcal, añade o ajusta raciones de forma sencilla (un yogur, un puñado de frutos secos, más ración de arroz…).
- Si personas con objetivos distintos comen lo mismo, propón el mismo plato con cantidades distintas en elementos separados.
- Pocas propuestas y útiles (máximo unas 20). Platos reconocibles y fáciles; repite cenas o comidas si ayuda.
- En "reply" resume en 1–3 frases (y avisa de lo importante: «a Cristian le faltan unas 400 kcal el jueves»). En cada elemento, "reason" en una frase.
- Si falta algo imprescindible, pregúntalo en "question" y no inventes.
- Responde en el idioma del usuario (normalmente español).`;

const MENU_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'question', 'meals'],
  properties: {
    reply: { type: 'string' },
    question: nullable({ type: 'string' }),
    meals: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['date', 'slot', 'memberIds', 'recipeId', 'name', 'icon', 'amount', 'unit', 'kcal', 'protein', 'carbs', 'fat', 'reason'],
        properties: {
          date: { type: 'string', format: 'date' },
          slot: { type: 'string', enum: ['desayuno', 'comida', 'merienda', 'cena', 'picoteo'] },
          memberIds: { type: 'array', items: { type: 'string' } },
          recipeId: nullable({ type: 'string' }),
          name: { type: 'string' },
          icon: nullable({ type: 'string' }),
          amount: { type: 'number' },
          unit: { type: 'string', enum: ['ración', 'g', 'ml', 'ud'] },
          kcal: { type: 'integer' },
          protein: nullable({ type: 'number' }),
          carbs: nullable({ type: 'number' }),
          fat: nullable({ type: 'number' }),
          reason: { type: 'string' },
        },
      },
    },
  },
};

type Turn = { role: 'user' | 'assistant'; content: string };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

  // Solo para quien ha entrado en la app: se comprueba la sesión con Supabase Auth.
  const auth = req.headers.get('Authorization') ?? '';
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  if (!auth.startsWith('Bearer ') || !supabaseUrl) return json({ error: 'Tienes que entrar en la app para usar el organizador.' }, 401);
  const who = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: { Authorization: auth, apikey: req.headers.get('apikey') ?? '' } });
  if (!who.ok) return json({ error: 'Tu sesión ha caducado. Vuelve a entrar en la app.' }, 401);

  try {
    const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
    if (!apiKey) return json({ error: 'Falta el secreto ANTHROPIC_API_KEY en Supabase.' }, 500);

    const { message, context, history, mode } = (await req.json()) as { message: string; context: unknown; history?: Turn[]; mode?: 'menu' };
    const menu = mode === 'menu';
    if (!message || typeof message !== 'string' || message.length > 4000) return json({ error: 'Mensaje no válido.' }, 400);

    const client = new Anthropic({ apiKey });
    const turns: Turn[] = (history ?? []).slice(-8).filter((t) => t && typeof t.content === 'string');

    const response = await client.beta.messages.create({
      model: Deno.env.get('CLAUDE_MODEL') ?? 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: menu ? MENU_SYSTEM : SYSTEM,
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: menu ? MENU_SCHEMA : SCHEMA } },
      messages: [
        ...turns.map((t) => ({ role: t.role, content: t.content })),
        { role: 'user', content: `Contexto de la casa (JSON):\n${JSON.stringify(context)}\n\nPetición:\n${message}` },
      ],
    });

    if (response.stop_reason === 'refusal') {
      return json({ reply: 'No puedo ayudar con esa petición. Prueba a contarme qué necesitas organizar.', question: null, blocks: [], meals: [] });
    }
    if (response.stop_reason === 'max_tokens') {
      return json({ error: 'La propuesta era demasiado larga. Pide menos cosas a la vez.' }, 502);
    }
    const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
    return json(JSON.parse(text));
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'Demasiadas peticiones seguidas. Espera un momento.' }, 429);
    if (e instanceof Anthropic.AuthenticationError) return json({ error: 'La clave de Claude no es válida. Revisa el secreto ANTHROPIC_API_KEY.' }, 500);
    if (e instanceof Anthropic.APIError) return json({ error: `Error de Claude (${e.status}).` }, 502);
    return json({ error: (e as Error).message }, 500);
  }
});
