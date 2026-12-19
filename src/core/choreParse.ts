import type { Chore, ChoreFreq, Member } from './model';

/**
 * Entiende una tarea de casa escrita (o dictada) de corrido, en español, inglés o noruego:
 *   «basura cada 2 días Cristian» → 🗑️ Basura · cada 2 días · la hace Cristian
 *   «baño los sábados por turnos» → 🛁 Baño · sábados · por turnos
 * Lo que no se dice se rellena con lo típico de esa tarea (la basura, cada 2 días; el baño, pesada…).
 */
export interface ParsedChore {
  title: string;
  icon: string;
  effort: 1 | 2 | 3;
  freq: ChoreFreq;
  shopping?: boolean;
  owner?: Chore['owner'];
  assigneeId?: string;
  candidates?: string[];
  /** Qué se ha entendido del texto (lo demás viene de lo típico). */
  said: { freq: boolean; who: boolean };
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/å/g, 'a');

/** Tareas típicas: palabras clave → icono, frecuencia y esfuerzo. */
const KINDS: { words: string[]; icon: string; freq: ChoreFreq; effort: 1 | 2 | 3; shopping?: boolean }[] = [
  { words: ['basura', 'reciclaje', 'reciclar', 'trash', 'rubbish', 'garbage', 'bins', 'soppel', 'pant'], icon: '🗑️', freq: { type: 'days', n: 2 }, effort: 1 },
  { words: ['lavavajillas', 'platos', 'fregar los platos', 'loza', 'dishwasher', 'dishes', 'washing up', 'oppvask'], icon: '🍽️', freq: { type: 'days', n: 1 }, effort: 1 },
  { words: ['lavadora', 'colada', 'laundry', 'washing machine', 'klesvask', 'vaskemaskin'], icon: '🧺', freq: { type: 'days', n: 3 }, effort: 1 },
  { words: ['tender', 'doblar', 'planchar', 'ropa', 'fold', 'ironing', 'clothes', 'brette', 'klaer', 'henge opp'], icon: '👕', freq: { type: 'days', n: 3 }, effort: 2 },
  { words: ['compra', 'super', 'mercadona', 'groceries', 'shopping', 'handle', 'handling', 'matbutikk'], icon: '🛒', freq: { type: 'days', n: 7 }, effort: 2, shopping: true },
  { words: ['aspirar', 'aspiradora', 'barrer', 'vacuum', 'hoover', 'sweep', 'stovsug', 'feie'], icon: '🧹', freq: { type: 'days', n: 7 }, effort: 2 },
  { words: ['fregar el suelo', 'fregona', 'suelo', 'mop', 'floor', 'gulv'], icon: '🪣', freq: { type: 'days', n: 7 }, effort: 2 },
  { words: ['bano', 'vater', 'inodoro', 'ducha', 'bathroom', 'toilet', 'shower', 'bad', 'badet', 'badrom'], icon: '🛁', freq: { type: 'days', n: 7 }, effort: 3 },
  { words: ['sabanas', 'cama', 'sheets', 'bed', 'sengetoy', 'seng'], icon: '🛏️', freq: { type: 'days', n: 14 }, effort: 2 },
  { words: ['plantas', 'regar', 'plants', 'water the', 'planter', 'vanne'], icon: '🪴', freq: { type: 'weekdays', days: [1, 4] }, effort: 1 },
  { words: ['nevera', 'frigorifico', 'congelador', 'fridge', 'freezer', 'kjoleskap', 'fryser'], icon: '🧊', freq: { type: 'months', n: 1 }, effort: 3 },
  { words: ['horno', 'oven', 'stekeovn', 'ovn'], icon: '🧽', freq: { type: 'months', n: 1 }, effort: 3 },
  { words: ['cocina', 'encimera', 'kitchen', 'counter', 'kjokken', 'benk'], icon: '🧽', freq: { type: 'days', n: 1 }, effort: 1 },
  { words: ['polvo', 'quitar el polvo', 'dust', 'stov', 'tork'], icon: '🧽', freq: { type: 'days', n: 7 }, effort: 1 },
  { words: ['ventanas', 'cristales', 'windows', 'vinduer', 'vindu'], icon: '🧽', freq: { type: 'months', n: 1 }, effort: 3 },
  { words: ['cocinar', 'comida', 'cena', 'cook', 'dinner', 'lunch', 'lage mat', 'middag'], icon: '🍳', freq: { type: 'days', n: 1 }, effort: 2 },
  { words: ['perro', 'pasear', 'paseo', 'dog', 'walk', 'hund', 'tur', 'lufte'], icon: '🐶', freq: { type: 'days', n: 1 }, effort: 1 },
  { words: ['gato', 'arena', 'cat', 'litter', 'katt', 'kattesand'], icon: '🐱', freq: { type: 'days', n: 2 }, effort: 1 },
  { words: ['coche', 'car', 'bil'], icon: '🚗', freq: { type: 'months', n: 1 }, effort: 2 },
  { words: ['buzon', 'correo', 'cartas', 'mail', 'post', 'postkasse'], icon: '📬', freq: { type: 'days', n: 2 }, effort: 1 },
  { words: ['juguetes', 'ordenar', 'recoger', 'tidy', 'toys', 'rydde', 'leker'], icon: '🧸', freq: { type: 'days', n: 1 }, effort: 1 },
  { words: ['bombilla', 'filtro', 'bulb', 'filter', 'lyspaere'], icon: '💡', freq: { type: 'months', n: 3 }, effort: 1 },
];

/** Lo típico de una tarea por su nombre (o lo normal: cada semana, esfuerzo medio). */
export function guessKind(title: string) {
  const n = ` ${norm(title)} `;
  const hit = KINDS.find((k) => k.words.some((w) => new RegExp(`[^a-z]${w}(?:s|es|er|en|et|a)?[^a-z]`).test(n)));
  return hit ?? { icon: '🧹', freq: { type: 'days', n: 7 } as ChoreFreq, effort: 2 as const, shopping: undefined };
}

// Días de la semana (0 = domingo) en los 3 idiomas, con plurales y abreviaturas.
const DAYS: [RegExp, number][] = [
  [/\b(domingos?|sundays?|sondag(?:er)?)\b/, 0],
  [/\b(lunes|mondays?|mandag(?:er)?)\b/, 1],
  [/\b(martes|tuesdays?|tirsdag(?:er)?)\b/, 2],
  [/\b(miercoles|wednesdays?|onsdag(?:er)?)\b/, 3],
  [/\b(jueves|thursdays?|torsdag(?:er)?)\b/, 4],
  [/\b(viernes|fridays?|fredag(?:er)?)\b/, 5],
  [/\b(sabados?|saturdays?|lordag(?:er)?)\b/, 6],
];
const NUM: Record<string, number> = { un: 1, una: 1, uno: 1, one: 1, en: 1, ett: 1, dos: 2, two: 2, to: 2, tres: 3, three: 3, tre: 3, cuatro: 4, four: 4, fire: 4, cinco: 5, five: 5, fem: 5, seis: 6, six: 6, seks: 6, siete: 7, seven: 7, sju: 7, quince: 15, fifteen: 15, femten: 15 };
const num = (s: string) => (/^\d+$/.test(s) ? Number(s) : NUM[s] ?? NaN);

/** Frases de frecuencia: [patrón sobre texto normalizado, frecuencia]. El orden importa (lo más concreto, antes). */
const FREQS: [RegExp, (m: RegExpMatchArray) => ChoreFreq | null][] = [
  [/\b(?:cada|every|hver)\s+(\d+|\w+)\.?\s+(?:dias?|days?|dag(?:er)?|dogn)\b/, (m) => (num(m[1]) > 0 ? { type: 'days', n: num(m[1]) } : null)],
  [/\b(?:cada|every|hver)\s+(\d+|\w+)\.?\s+(?:semanas?|weeks?|uke(?:r)?)\b/, (m) => (num(m[1]) > 0 ? { type: 'days', n: num(m[1]) * 7 } : null)],
  [/\b(?:cada|every|hver)\s+(\d+|\w+)\.?\s+(?:mes(?:es)?|months?|maned(?:er)?)\b/, (m) => (num(m[1]) > 0 ? { type: 'months', n: num(m[1]) } : null)],
  [/\b(?:cada|every|hver)\s+(?:dos|two|to|2)\s+(?:por|a|times a|ganger i)\s+(?:semana|week|uka)\b/, () => ({ type: 'days', n: 3 })],
  [/\b(\d+|\w+)\s+(?:veces|times|ganger)\s+(?:a la|por|a|per|i)\s+(?:semana|week|uka|uken)\b/, (m) => (num(m[1]) > 0 ? { type: 'days', n: Math.max(1, Math.round(7 / num(m[1]))) } : null)],
  [/\b(?:quincenal|cada quince dias|every other week|fortnightly|biweekly|annenhver uke|hver fjortende dag)\b/, () => ({ type: 'days', n: 14 })],
  [/\b(?:a diario|diario|diariamente|todos los dias|cada dia|every day|daily|each day|hver dag|daglig|alle dager)\b/, () => ({ type: 'days', n: 1 })],
  [/\b(?:cada semana|semanal|semanalmente|una vez a la semana|todas las semanas|every week|weekly|once a week|hver uke|ukentlig|en gang i uka)\b/, () => ({ type: 'days', n: 7 })],
  [/\b(?:cada mes|mensual|mensualmente|una vez al mes|todos los meses|every month|monthly|once a month|hver maned|manedlig|en gang i maneden)\b/, () => ({ type: 'months', n: 1 })],
  [/\b(?:una vez|solo una vez|once|just once|en gang|bare en gang)\b/, () => ({ type: 'once' })],
];
const TURNS = /\b(?:por turnos|a turnos|turnandonos|nos turnamos|en turnos|taking turns|in turns|we take turns|rotating|pa omgang|bytter pa|turnus)\b/;
// Palabras que sobran al quitar la frecuencia y la persona del título.
const FILLER = new Set(['lo', 'le', 'les', 'hace', 'hacen', 'toca', 'para', 'por', 'los', 'las', 'el', 'la', 'de', 'y', 'e', 'a', 'al', 'on', 'and', 'by', 'for', 'does', 'do', 'is', 'pa', 'og', 'av', 'gjor', 'the']);

export function parseChore(text: string, fam: Member[]): ParsedChore {
  const raw = text.trim();
  // Trabajamos sobre una copia normalizada con las mismas posiciones (normalize NFD cambia longitudes, así que vamos por palabras).
  let rest = ` ${raw} `;
  const cut = (re: RegExp) => {
    // Busca en la versión normalizada y quita el mismo tramo de palabras del original.
    const words = rest.split(/(\s+)/);
    const normWords = words.map(norm);
    const joined = normWords.join('');
    const m = joined.match(re);
    if (!m || m.index === undefined) return null;
    let pos = 0, from = -1, to = -1;
    for (let i = 0; i < normWords.length; i++) {
      const end = pos + normWords[i].length;
      if (from < 0 && end > m.index) from = i;
      if (end >= m.index + m[0].length) { to = i; break; }
      pos = end;
    }
    if (from < 0 || to < 0) return null;
    words.splice(from, to - from + 1, ' ');
    rest = words.join('');
    return m;
  };

  let freq: ChoreFreq | null = null;
  for (const [re, f] of FREQS) {
    const m = cut(re);
    if (m) { freq = f(m); if (freq) break; }
  }
  if (!freq) {
    const days: number[] = [];
    for (const [re, d] of DAYS) {
      const m = norm(rest).match(re);
      if (m) { days.push(d); cut(re); }
    }
    if (days.length) freq = { type: 'weekdays', days: [...new Set(days)].sort((a, b) => a - b) };
  }

  const turns = !!cut(TURNS);
  const who: string[] = [];
  for (const m of [...fam].sort((a, b) => b.name.length - a.name.length)) {
    const re = new RegExp(`\\b${norm(m.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
    if (cut(re)) who.push(m.id);
  }

  // Quita conectores sueltos que se quedan al principio o al final («… y», «por …»), pero no los de dentro del nombre.
  const ws = rest.replace(/[,;.:]+/g, ' ').split(/\s+/).filter(Boolean);
  while (ws.length > 1 && FILLER.has(norm(ws[0]))) ws.shift();
  while (ws.length > 1 && FILLER.has(norm(ws[ws.length - 1]))) ws.pop();
  let title = ws.join(' ');
  if (!title) title = raw;
  title = title.charAt(0).toUpperCase() + title.slice(1);

  const kind = guessKind(title);
  const out: ParsedChore = {
    title, icon: kind.icon, effort: kind.effort, freq: freq ?? kind.freq, shopping: kind.shopping || undefined,
    said: { freq: !!freq, who: who.length > 0 || turns },
  };
  who.sort((a, b) => fam.findIndex((m) => m.id === a) - fam.findIndex((m) => m.id === b));
  if (who.length === 1 && !turns) { out.owner = 'fixed'; out.assigneeId = who[0]; }
  else if (who.length > 1 || turns) { out.owner = 'rotate'; out.candidates = who.length > 1 ? who : undefined; out.assigneeId = who[0]; }
  return out;
}
