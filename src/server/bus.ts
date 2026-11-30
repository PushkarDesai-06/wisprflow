export type LiveEvent =
  | { type: "order.updated"; orderId: number; tableId: number | null }
  | { type: "kot.created"; kotIds: number[]; orderId: number; tableId: number | null }
  | { type: "kot.updated"; kotId: number; orderId: number }
  | { type: "menu.updated" }
  | { type: "tables.updated" }
  | { type: "settings.updated" };

type Listener = (event: LiveEvent) => void;

class EventBus {
  private listeners = new Set<Listener>();

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  publish(event: LiveEvent) {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        console.error("[bus] listener failed", error);
      }
    }
  }
}

const globalForBus = globalThis as unknown as { __orderitBus?: EventBus };

export function getBus(): EventBus {
  globalForBus.__orderitBus ??= new EventBus();
  return globalForBus.__orderitBus;
}

export function publish(...events: LiveEvent[]) {
  for (const event of events) getBus().publish(event);
}
