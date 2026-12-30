export interface Store<T> {
  get(): T;
  set(next: T): void;
  subscribe(listener: () => void): () => void;
}
// A value that lives outside the page's components. It is replaced, never changed in place.
export function store<T>(value: T): Store<T> {
  const listeners = new Set<() => void>();
  return {
    get: ()=>value,
    set(next){ value = next; for(const listener of listeners) listener(); },
    subscribe(listener){ listeners.add(listener); return ()=>{ listeners.delete(listener); }; },
  };
}
