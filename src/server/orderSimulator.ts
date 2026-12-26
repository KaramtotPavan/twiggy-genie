import type { OrderStatus } from "@prisma/client";
import { prisma } from "./prisma";
import { eventBus } from "./events";

const STEP_MS = Number(process.env.ORDER_SIM_STEP_MS || 6000);

const LIFECYCLE_NEXT: Partial<Record<OrderStatus, OrderStatus>> = {
  PLACED: "ACCEPTED",
  ACCEPTED: "PREPARING",
  PREPARING: "OUT_FOR_DELIVERY",
  OUT_FOR_DELIVERY: "DELIVERED",
};

const activeTimers = new Map<string, NodeJS.Timeout>();
const activeSubTimers = new Map<string, NodeJS.Timeout[]>();

function clearSubTimers(orderId: string): void {
  const subs = activeSubTimers.get(orderId);
  if (subs) {
    for (const t of subs) clearTimeout(t);
    activeSubTimers.delete(orderId);
  }
}

export function stopOrderSimulation(orderId: string): void {
  const existing = activeTimers.get(orderId);
  if (existing) {
    clearTimeout(existing);
    activeTimers.delete(orderId);
  }
  clearSubTimers(orderId);
}

export function startOrderSimulation(orderId: string, userId: string): void {
  stopOrderSimulation(orderId);
  if (STEP_MS <= 0) return;

  const scheduleRiderSubTicks = (restaurantId: string) => {
    clearSubTimers(orderId);
    const fractions = [0.6, 0.74, 0.88];
    const subTimers: NodeJS.Timeout[] = [];
    fractions.forEach((frac, idx) => {
      const delay = Math.max(350, Math.round((STEP_MS * (idx + 1)) / (fractions.length + 1)));
      const subTimer = setTimeout(() => {
        if (!activeTimers.has(orderId)) return;
        eventBus.emitUserEvent(userId, "RIDER_LOCATION_UPDATED", {
          orderId,
          status: "OUT_FOR_DELIVERY",
          restaurantId,
          progressPct: Math.round(frac * 100),
          speedKmh: 50,
          updatedAt: new Date().toISOString(),
        });
      }, delay);
      subTimer.unref();
      subTimers.push(subTimer);
    });
    activeSubTimers.set(orderId, subTimers);
  };

  const scheduleNext = () => {
    const timer = setTimeout(async () => {
      try {
        const order = await prisma.order.findUnique({
          where: { id: orderId },
          select: { id: true, userId: true, status: true, restaurantId: true },
        });
        if (!order) {
          activeTimers.delete(orderId);
          clearSubTimers(orderId);
          return;
        }
        const nextStatus = LIFECYCLE_NEXT[order.status];
        if (!nextStatus) {
          activeTimers.delete(orderId);
          clearSubTimers(orderId);
          return;
        }
        const updated = await prisma.order.update({
          where: { id: orderId },
          data: { status: nextStatus },
        });

        eventBus.emitUserEvent(userId, "ORDER_STATUS_CHANGED", {
          orderId: updated.id,
          status: updated.status,
          restaurantId: updated.restaurantId,
          updatedAt: updated.updatedAt.toISOString(),
        });

        if (nextStatus === "OUT_FOR_DELIVERY") {
          scheduleRiderSubTicks(updated.restaurantId);
        } else {
          clearSubTimers(orderId);
        }

        if (LIFECYCLE_NEXT[nextStatus]) {
          scheduleNext();
        } else {
          activeTimers.delete(orderId);
        }
      } catch (err) {
        console.error(`[orderSimulator] failed stepping order ${orderId}:`, err);
        activeTimers.delete(orderId);
        clearSubTimers(orderId);
      }
    }, STEP_MS);

    timer.unref();
    activeTimers.set(orderId, timer);
  };

  scheduleNext();
}

export function stopAllOrderSimulations(): void {
  for (const timer of activeTimers.values()) {
    clearTimeout(timer);
  }
  activeTimers.clear();
  for (const subs of activeSubTimers.values()) {
    for (const t of subs) clearTimeout(t);
  }
  activeSubTimers.clear();
}

export async function resumeActiveOrderSimulations(): Promise<number> {
  if (STEP_MS <= 0) return 0;
  const activeOrders = await prisma.order.findMany({
    where: {
      status: {
        in: ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY"],
      },
    },
    select: {
      id: true,
      userId: true,
    },
    orderBy: { placedAt: "desc" },
    take: 50,
  });

  let started = 0;
  for (const order of activeOrders) {
    if (!activeTimers.has(order.id)) {
      startOrderSimulation(order.id, order.userId);
      started += 1;
    }
  }
  return started;
}
