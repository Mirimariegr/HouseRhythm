import type { CollectionName, HouseData, Household } from '../core/model';
import type { AnyItem, Repo } from './repo';

const KEY = 'houserhythm:data:v1';

function read(): HouseData | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as HouseData) : null;
  } catch {
    return null;
  }
}

function write(d: HouseData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch (e) {
    console.warn('No se ha podido guardar en este navegador', e);
  }
}

/** Datos en el navegador. Sirve para probar sin cuenta ni servidor. */
export function localRepo(): Repo {
  const mutate = (fn: (d: HouseData) => void) => {
    const d = read();
    if (!d) return;
    fn(d);
    write(d);
  };
  return {
    kind: 'local',
    async load() {
      return read();
    },
    async saveHousehold(h: Household) {
      const d = read();
      if (d) write({ ...d, household: h });
      else write({ household: h, members: [], templates: [], routines: [], exceptions: [], commitments: [], tasks: [] });
    },
    async upsert(coll: CollectionName, item: AnyItem) {
      mutate((d) => {
        const list = d[coll] as unknown as AnyItem[];
        const i = list.findIndex((x) => x.id === item.id);
        if (i >= 0) list[i] = item;
        else list.push(item);
      });
    },
    async remove(coll: CollectionName, id: string) {
      mutate((d) => {
        (d[coll] as unknown as AnyItem[]) = (d[coll] as unknown as AnyItem[]).filter((x) => x.id !== id);
      });
    },
    async replaceAll(data: HouseData) {
      write(data);
    },
    subscribe(onChange) {
      const h = (e: StorageEvent) => e.key === KEY && onChange();
      window.addEventListener('storage', h);
      return () => window.removeEventListener('storage', h);
    },
  };
}

export function clearLocal() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nada */
  }
}
