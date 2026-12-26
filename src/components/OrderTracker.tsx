"use client";

import { useState } from "react";
import {
  Bike,
  CheckCircle,
  ChefHat,
  Clock,
  Headphones,
  KeyRound,
  Leaf,
  MapPin,
  Navigation,
  PackageCheck,
  Phone,
  ShieldCheck,
  Sparkles,
  Star,
  Store,
  Wifi,
  WifiOff,
  XCircle,
} from "lucide-react";
import type { OrderData } from "./types";
import { LiveRiderMap } from "./LiveRiderMap";

const STEPS: Array<{
  key: OrderData["status"];
  label: string;
  Icon: typeof CheckCircle;
}> = [
  { key: "PLACED", label: "Placed", Icon: CheckCircle },
  { key: "ACCEPTED", label: "Accepted", Icon: PackageCheck },
  { key: "PREPARING", label: "Preparing", Icon: ChefHat },
  { key: "OUT_FOR_DELIVERY", label: "On the Way", Icon: Bike },
  { key: "DELIVERED", label: "Delivered", Icon: CheckCircle },
];

export function OrderTracker({
  order,
  onCancel,
  onOpenSupport,
  cancelling,
  liveRoutePct,
  liveConnected = true,
}: {
  order: OrderData;
  onCancel: (orderId: string) => void;
  onOpenSupport?: (orderId: string) => void;
  cancelling: boolean;
  liveRoutePct?: number;
  liveConnected?: boolean;
}) {
  const [callNotice, setCallNotice] = useState<string | null>(null);
  const isCancelled = order.status === "CANCELLED";
  const currentIdx = STEPS.findIndex((s) => s.key === order.status);
  const canCancel =
    order.status === "PLACED" ||
    order.status === "ACCEPTED" ||
    order.status === "PREPARING";
  const partner = order.delivery_partner;
  const pct = partner?.progress_pct ?? 0;
  const etaMins = partner?.eta_remaining_min ?? order.delivery_eta_minutes;

  return (
    <div className="overflow-hidden rounded-2xl border border-indigo-100 bg-white p-4 text-sm shadow-sm">
      {/* Header Row with Hero ETA & Delivery OTP */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {order.items[0]?.image_url && (
            <img
              src={order.items[0].image_url}
              alt={order.items[0].dish_name}
              className="h-14 w-16 shrink-0 rounded-xl border border-indigo-100 object-cover"
            />
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-base font-extrabold text-slate-900">
                {order.restaurant_name}
              </span>
              <span className="text-sm font-bold text-slate-700">
                · ₹{order.total_amount}
              </span>
              <span className="text-xs font-medium text-slate-500">
                (incl. ₹{order.taxes} GST)
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span>Order #{order.order_id.slice(-8)}</span>
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-mono text-[11px] font-bold text-indigo-700">
                {order.status.replace(/_/g, " ")}
              </span>
              {!isCancelled && order.status !== "DELIVERED" && order.delivery_otp && (
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-extrabold text-white">
                  <KeyRound className="h-3 w-3" />
                  OTP {order.delivery_otp}
                </span>
              )}
              {order.safety_report && (
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-bold text-teal-800">
                  <ShieldCheck className="h-3 w-3 text-teal-600" />
                  Safety Verified
                </span>
              )}
              {(order.co2_saved_grams ?? 0) > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-bold text-teal-800">
                  <Leaf className="h-3 w-3 text-teal-600" />
                  {order.co2_saved_grams}g CO₂ saved
                </span>
              )}
              {(order.points_earned ?? 0) > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                  <Sparkles className="h-3 w-3" />
                  +{order.points_earned} pts
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  liveConnected
                    ? "bg-teal-50 text-teal-700"
                    : "bg-rose-50 text-rose-700"
                }`}
              >
                {liveConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                {liveConnected ? "Live Updates" : "Reconnecting"}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isCancelled && order.status !== "DELIVERED" && (
            <div className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-right">
              <div className="flex items-center justify-end gap-1 text-[10px] font-bold uppercase tracking-wider text-teal-700">
                <Clock className="h-3 w-3" />
                Est. Arrival
              </div>
              <div className="text-lg font-extrabold leading-tight text-teal-900">
                {etaMins} mins
              </div>
            </div>
          )}
          {onOpenSupport && (
            <button
              type="button"
              onClick={() => onOpenSupport(order.order_id)}
              className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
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
              className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
            >
              {cancelling ? "Cancelling..." : "Cancel Order"}
            </button>
          )}
        </div>
      </div>

      {!isCancelled && partner?.delay_notice && (
        <div className="mt-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs font-medium text-indigo-900">
          {partner.delay_notice}
        </div>
      )}

      {/* Stage Stepper */}
      {isCancelled ? (
        <div className="mt-3 flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 font-medium text-rose-700">
          <XCircle className="h-4 w-4" />
          <span>Cancelled{order.cancel_reason ? `: ${order.cancel_reason}` : ""}</span>
        </div>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-5 gap-1.5">
            {STEPS.map((step, idx) => {
              const active = idx <= currentIdx;
              const Icon = step.Icon;
              return (
                <div
                  key={step.key}
                  className={`flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-center transition ${
                    active
                      ? "bg-teal-50 text-teal-700"
                      : "bg-slate-100 text-slate-400"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span className="text-[10px] font-bold leading-tight">
                    {step.label}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Live Delivery Partner Location & Route Map */}
          {partner && (
            <div className="mt-3 rounded-2xl border border-indigo-100 bg-gradient-to-br from-[#F5F7FF] to-teal-50/50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-600 text-white shadow-sm">
                    <Bike className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 font-bold text-slate-900">
                      <span>{partner.partner_name}</span>
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-teal-600 px-1.5 py-0.5 text-[10px] text-white">
                        <Star className="h-2.5 w-2.5 fill-white" />
                        {partner.rating}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {partner.vehicle}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 font-semibold text-indigo-700 shadow-sm">
                    <Navigation className="h-3 w-3 text-teal-600" />
                    {order.status === "DELIVERED"
                      ? "Reached doorstep"
                      : `${partner.distance_remaining_km} km away`}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setCallNotice(
                        `Connecting masked relay call to ${partner.partner_name} (${partner.masked_phone})...`
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:border-indigo-400 hover:bg-indigo-50"
                    title="Call Delivery Partner (Masked Number)"
                  >
                    <Phone className="h-3 w-3 text-indigo-600" />
                    {partner.masked_phone}
                  </button>
                </div>
              </div>

              {callNotice && (
                <div className="mt-2 flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-[11px] font-medium text-teal-900">
                  <span>{callNotice}</span>
                  <button
                    type="button"
                    onClick={() => setCallNotice(null)}
                    className="font-bold text-teal-700 hover:underline"
                  >
                    End
                  </button>
                </div>
              )}

              {/* Live 50 km/h City Map from Restaurant to Delivery Address */}
              <LiveRiderMap order={order} sseRoutePct={liveRoutePct} />

              {/* Route Progress Bar with Moving Rider Pin */}
              <div className="mt-3">
                <div className="relative flex items-center justify-between px-1">
                  <div className="absolute left-3 right-3 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-slate-200" />
                  <div
                    className="absolute left-3 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-gradient-to-r from-indigo-600 to-teal-500 transition-all duration-700"
                    style={{ width: `calc(${Math.max(4, pct)}% - 20px)` }}
                  />
                  <div
                    className="z-10 flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-white shadow"
                    title={order.restaurant_name}
                  >
                    <Store className="h-3 w-3" />
                  </div>
                  <div
                    className="z-10 flex h-6 w-6 items-center justify-center rounded-full bg-teal-600 text-white shadow"
                    title={order.delivery_address}
                  >
                    <MapPin className="h-3 w-3" />
                  </div>
                </div>

                <div className="mt-2 grid grid-cols-2 gap-1 text-[10px] sm:grid-cols-4">
                  {partner.checkpoints.map((cp) => (
                    <div
                      key={cp.label}
                      title={cp.label}
                      className={`truncate rounded px-1.5 py-1 text-center font-semibold ${
                        cp.reached
                          ? "bg-teal-100/80 text-teal-800"
                          : "bg-white/70 text-slate-400"
                      }`}
                    >
                      {cp.label}
                    </div>
                  ))}
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-700">
                  <div>
                    <strong>Status Note:</strong> {partner.milestone}
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500">
                    Simulated 50 km/h route preview
                  </span>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
