"use client";

import { useState } from "react";
import {
  Bike,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Headphones,
  KeyRound,
  Leaf,
  Navigation,
  PackageCheck,
  Phone,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Star,
  Wifi,
  WifiOff,
  XCircle,
} from "lucide-react";
import type { OrderData } from "./types";
import { LiveRiderMap } from "./LiveRiderMap";

const STEPS: Array<{
  key: OrderData["status"];
  label: string;
  Icon: typeof Check;
}> = [
  { key: "PLACED", label: "Placed", Icon: Check },
  { key: "ACCEPTED", label: "Accepted", Icon: PackageCheck },
  { key: "PREPARING", label: "Preparing", Icon: ChefHat },
  { key: "OUT_FOR_DELIVERY", label: "On the Way", Icon: Bike },
  { key: "DELIVERED", label: "Delivered", Icon: CheckCircle2 },
];

const STATUS_BADGE: Record<OrderData["status"], string> = {
  PLACED: "bg-indigo-50 text-indigo-700 border-indigo-200",
  ACCEPTED: "bg-indigo-50 text-indigo-700 border-indigo-200",
  PREPARING: "bg-indigo-50 text-indigo-700 border-indigo-200",
  OUT_FOR_DELIVERY: "bg-teal-50 text-teal-700 border-teal-200",
  DELIVERED: "bg-teal-50 text-teal-800 border-teal-200",
  CANCELLED: "bg-rose-50 text-rose-700 border-rose-200",
};

export function OrderTracker({
  order,
  onCancel,
  onOpenSupport,
  onReorder,
  cancelling,
  liveRoutePct,
  liveConnected = true,
}: {
  order: OrderData;
  onCancel: (orderId: string) => void;
  onOpenSupport?: (orderId: string) => void;
  onReorder?: (order: OrderData) => void;
  cancelling: boolean;
  liveRoutePct?: number;
  liveConnected?: boolean;
}) {
  const [callNotice, setCallNotice] = useState<string | null>(null);
  const isCancelled = order.status === "CANCELLED";
  const isDelivered = order.status === "DELIVERED";
  const currentIdx = Math.max(
    0,
    STEPS.findIndex((s) => s.key === order.status)
  );
  const canCancel =
    order.status === "PLACED" ||
    order.status === "ACCEPTED" ||
    order.status === "PREPARING";
  const partner = order.delivery_partner;
  const etaMins = partner?.eta_remaining_min ?? order.delivery_eta_minutes;
  const progressPct = isCancelled
    ? 0
    : Math.round((currentIdx / Math.max(1, STEPS.length - 1)) * 100);

  return (
    <div className="overflow-hidden rounded-2xl border border-indigo-100 bg-white text-sm shadow-sm">
      {/* Executive Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-50 p-4">
        <div className="flex min-w-0 items-center gap-3.5">
          {order.items[0]?.image_url && (
            <img
              src={order.items[0].image_url}
              alt={order.items[0].dish_name}
              className="h-14 w-16 shrink-0 rounded-xl border border-indigo-100 object-cover shadow-sm"
            />
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate text-base font-extrabold text-slate-900">
                {order.restaurant_name}
              </h3>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${
                  STATUS_BADGE[order.status]
                }`}
              >
                {order.status.replace(/_/g, " ")}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
              <span className="font-mono font-semibold text-slate-700">
                #{order.order_id.slice(-8)}
              </span>
              <span>·</span>
              <span className="font-bold text-slate-900">
                ₹{order.total_amount}
              </span>
              <span>(incl. ₹{order.taxes} GST)</span>
              <span>·</span>
              <span>
                {order.items.reduce((sum, item) => sum + item.quantity, 0)} item
                {order.items.reduce((sum, item) => sum + item.quantity, 0) === 1
                  ? ""
                  : "s"}
              </span>
              {!isCancelled && !isDelivered && order.delivery_otp && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2 py-0.5 text-[11px] font-bold text-white">
                    <KeyRound className="h-3 w-3" />
                    PIN {order.delivery_otp}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isCancelled && !isDelivered && (
            <div className="flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5">
              <Clock className="h-3.5 w-3.5 text-teal-600" />
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-teal-700">
                  ETA
                </div>
                <div className="text-sm font-extrabold leading-none text-teal-900">
                  {etaMins} mins
                </div>
              </div>
            </div>
          )}
          {onReorder && (isDelivered || isCancelled) && (
            <button
              type="button"
              onClick={() => onReorder(order)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-600 px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reorder
            </button>
          )}
          {onOpenSupport && (
            <button
              type="button"
              onClick={() => onOpenSupport(order.order_id)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50"
            >
              <Headphones className="h-3.5 w-3.5" />
              Help
            </button>
          )}
          {canCancel && (
            <button
              type="button"
              disabled={cancelling}
              onClick={() => onCancel(order.order_id)}
              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
            >
              {cancelling ? "Cancelling..." : "Cancel Order"}
            </button>
          )}
        </div>
      </div>

      <div className="space-y-4 p-4">
        {!isCancelled && partner?.delay_notice && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2 text-xs font-medium text-indigo-900">
            {partner.delay_notice}
          </div>
        )}

        {/* Connected Horizontal Stepper Timeline */}
        {isCancelled ? (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
            <XCircle className="h-4 w-4 shrink-0" />
            <span>
              Order Cancelled
              {order.cancel_reason ? ` — ${order.cancel_reason}` : ""}
            </span>
          </div>
        ) : (
          <div className="rounded-2xl border border-indigo-100/80 bg-[#FAFBFD] p-3.5">
            <div className="relative flex items-start justify-between">
              {/* Background Rail spanning cleanly between center of first & last nodes */}
              <div className="pointer-events-none absolute left-[10%] right-[10%] top-4 h-1 rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-teal-500 transition-all duration-700"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              {STEPS.map((step, idx) => {
                const completed = idx < currentIdx || isDelivered;
                const current = idx === currentIdx && !isDelivered;
                const Icon = step.Icon;
                return (
                  <div
                    key={step.key}
                    className="relative z-10 flex w-1/5 flex-col items-center text-center"
                  >
                    <div
                      className={`flex h-8 w-8 items-center justify-center rounded-full border-2 transition-all ${
                        completed
                          ? "border-teal-600 bg-teal-600 text-white shadow-sm"
                          : current
                            ? "border-indigo-600 bg-indigo-600 text-white ring-4 ring-indigo-100"
                            : "border-slate-200 bg-white text-slate-400"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <span
                      className={`mt-1.5 text-[11px] font-bold leading-tight ${
                        completed || current ? "text-slate-900" : "text-slate-400"
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>

            {partner?.milestone && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-indigo-100/70 pt-2.5 text-xs">
                <span className="font-medium text-slate-700">
                  {partner.milestone}
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                    liveConnected ? "text-teal-700" : "text-rose-700"
                  }`}
                >
                  {liveConnected ? (
                    <Wifi className="h-3 w-3" />
                  ) : (
                    <WifiOff className="h-3 w-3" />
                  )}
                  {liveConnected ? "Live Telemetry" : "Reconnecting"}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Delivery Partner & Interactive Route Map */}
        {!isCancelled && partner && (
          <div className="space-y-3 rounded-2xl border border-indigo-100 bg-gradient-to-br from-[#F5F7FF] to-teal-50/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
                  <Bike className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                    <span>{partner.partner_name}</span>
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-teal-600 px-2 py-0.5 text-[10px] font-bold text-white">
                      <Star className="h-2.5 w-2.5 fill-white" />
                      {partner.rating}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-500">
                    <span>{partner.vehicle}</span>
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                      Express Courier
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-100 bg-white px-3 py-1.5 font-bold text-indigo-700 shadow-sm">
                  <Navigation className="h-3.5 w-3.5 text-teal-600" />
                  {isDelivered
                    ? "Arrived at doorstep"
                    : `${partner.distance_remaining_km} km away`}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setCallNotice(
                      `Connecting masked relay call to ${partner.partner_name} (${partner.masked_phone})...`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 font-bold text-slate-700 shadow-sm hover:border-indigo-400 hover:bg-indigo-50"
                  title="Call Delivery Partner (Masked Number)"
                >
                  <Phone className="h-3.5 w-3.5 text-indigo-600" />
                  {partner.masked_phone}
                </button>
              </div>
            </div>

            {callNotice && (
              <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-medium text-teal-900">
                <span>{callNotice}</span>
                <button
                  type="button"
                  onClick={() => setCallNotice(null)}
                  className="font-bold text-teal-700 hover:underline"
                >
                  End Call
                </button>
              </div>
            )}

            <LiveRiderMap order={order} sseRoutePct={liveRoutePct} />
          </div>
        )}

        {/* Quiet Single-Line Verification & Impact Strip */}
        {(order.safety_report ||
          (order.co2_saved_grams ?? 0) > 0 ||
          (order.points_earned ?? 0) > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-indigo-50 pt-3 text-[11px] font-semibold text-slate-600">
            <div className="flex flex-wrap items-center gap-3">
              {order.safety_report && (
                <span className="inline-flex items-center gap-1 text-teal-700">
                  <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
                  Diet &amp; Allergen Safety Verified
                </span>
              )}
              {(order.co2_saved_grams ?? 0) > 0 && (
                <span className="inline-flex items-center gap-1 text-slate-600">
                  <Leaf className="h-3.5 w-3.5 text-teal-600" />
                  {order.co2_saved_grams}g CO₂ saved (EV)
                </span>
              )}
              {(order.points_earned ?? 0) > 0 && (
                <span className="inline-flex items-center gap-1 text-indigo-700">
                  <Sparkles className="h-3.5 w-3.5" />
                  +{order.points_earned} Loyalty pts
                </span>
              )}
            </div>
            <span className="text-[11px] text-slate-400">
              {new Date(order.placed_at).toLocaleString("en-IN", {
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
