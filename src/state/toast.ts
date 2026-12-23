export interface Toast {
  id: number;
  text: string;
  ok: boolean;
}
let list: Toast[] = [];
let next = 1;
const listeners = new Set<() => void>();
const emit = (l: Toast[]) => {
  list = l;
  for (const f of listeners) f();
};
export const toasts = {
  get: () => list,
  subscribe: (f: () => void) => {
    listeners.add(f);
    return () => void listeners.delete(f);
  },
};
export function toast(text: string, ok = true) {
  const id = next++;
  emit([...list.slice(-2), { id, text, ok }]);
  setTimeout(() => emit(list.filter((t) => t.id !== id)), ok ? 2600 : 5000);
}
