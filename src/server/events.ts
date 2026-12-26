import { EventEmitter } from "node:events";

export type AppEventType =
  | "CART_UPDATED"
  | "GROUP_JOINED"
  | "GROUP_CONFLICT_DETECTED"
  | "ORDER_STATUS_CHANGED"
  | "RIDER_LOCATION_UPDATED"
  | "GUARDRAIL_TRIGGERED";

export interface AppEventPayload {
  type: AppEventType;
  userId: string;
  timestamp: string;
  data: Record<string, unknown>;
}

class TwiggyEventBus extends EventEmitter {
  emitUserEvent(
    userId: string,
    type: AppEventType,
    data: Record<string, unknown>
  ): void {
    const payload: AppEventPayload = {
      type,
      userId,
      timestamp: new Date().toISOString(),
      data,
    };
    this.emit(`user:${userId}`, payload);
  }

  subscribeUser(
    userId: string,
    listener: (event: AppEventPayload) => void
  ): () => void {
    const channel = `user:${userId}`;
    this.on(channel, listener);
    return () => {
      this.off(channel, listener);
    };
  }
}

export const eventBus = new TwiggyEventBus();
eventBus.setMaxListeners(200);
