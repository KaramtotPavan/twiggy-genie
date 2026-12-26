"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Compass,
  Gauge,
  LocateFixed,
  MapPin,
  Navigation,
  Store,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { OrderData } from "./types";

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function cubicPoint(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  t: number
): { x: number; y: number } {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
  };
}

export function LiveRiderMap({
  order,
  sseRoutePct,
}: {
  order: OrderData;
  sseRoutePct?: number;
}) {
  const partner = order.delivery_partner;
  const [zoom, setZoom] = useState<number>(1);
  const [localRouteT, setLocalRouteT] = useState<number>(() => {
    if (order.status === "DELIVERED") return 1;
    if (order.status === "OUT_FOR_DELIVERY") return 0.54;
    if (order.status === "PREPARING") return 0.14;
    if (order.status === "ACCEPTED") return 0.06;
    return 0;
  });

  // Sync smooth client 50 km/h animation with live SSE status / rider ticks
  useEffect(() => {
    if (order.status === "DELIVERED") {
      setLocalRouteT(1);
      return;
    }
    if (order.status === "CANCELLED" || order.status === "PLACED") {
      setLocalRouteT(0);
      return;
    }
    if (order.status === "ACCEPTED") {
      setLocalRouteT(0.06);
      return;
    }
    if (order.status === "PREPARING") {
      setLocalRouteT(0.14);
      return;
    }

    if (typeof sseRoutePct === "number" && sseRoutePct > 0) {
      setLocalRouteT((prev) => Math.max(prev, Math.min(0.96, sseRoutePct / 100)));
    } else {
      setLocalRouteT((prev) => Math.max(prev, 0.36));
    }

    const stepPerSec = Math.max(
      0.015,
      Math.min(0.08, (partner.speed_kmh || 50) / 3600 / Math.max(0.6, partner.total_distance_km || 2))
    );
    const id = setInterval(() => {
      setLocalRouteT((prev) => Math.min(0.96, prev + Math.max(0.025, stepPerSec)));
    }, 1000);
    return () => clearInterval(id);
  }, [order.status, sseRoutePct, partner.speed_kmh, partner.total_distance_km]);

  const geometry = useMemo(() => {
    const rLat = partner.restaurant_lat || 12.9716;
    const rLng = partner.restaurant_lng || 77.5946;
    const uLat = partner.delivery_lat || rLat + 0.018;
    const uLng = partner.delivery_lng || rLng + 0.015;

    const dLat = uLat - rLat;
    const dLng = uLng - rLng;

    // Preserve geographic orientation while guaranteeing visual spacing
    const rawAngle = Math.atan2(-dLat, dLng);
    const dist = Math.hypot(dLng, dLat);
    const angle = dist > 0.0001 ? rawAngle : -Math.PI / 5;

    const cx = 380;
    const cy = 122;
    const rx = 105;
    const ry = 32;

    const p0 = {
      x: Math.max(265, Math.min(495, cx - Math.cos(angle) * rx)),
      y: Math.max(88, Math.min(156, cy - Math.sin(angle) * ry)),
    };
    const p3 = {
      x: Math.max(265, Math.min(495, cx + Math.cos(angle) * rx)),
      y: Math.max(88, Math.min(156, cy + Math.sin(angle) * ry)),
    };

    const nx = -Math.sin(angle);
    const ny = Math.cos(angle);
    const bend = 30;
    const p1 = {
      x: lerp(p0.x, p3.x, 0.34) + nx * bend,
      y: lerp(p0.y, p3.y, 0.34) + ny * bend,
    };
    const p2 = {
      x: lerp(p0.x, p3.x, 0.68) - nx * (bend * 0.72),
      y: lerp(p0.y, p3.y, 0.68) - ny * (bend * 0.72),
    };

    const riderPt = cubicPoint(p0, p1, p2, p3, localRouteT);
    const liveLat = lerp(rLat, uLat, localRouteT);
    const liveLng = lerp(rLng, uLng, localRouteT);
    const remainingKm =
      order.status === "DELIVERED" || order.status === "CANCELLED"
        ? 0
        : Number((partner.total_distance_km * (1 - localRouteT)).toFixed(2));
    const speedKmh =
      order.status === "OUT_FOR_DELIVERY" ? partner.speed_kmh || 50 : 0;
    const liveEtaMin =
      order.status === "DELIVERED" || order.status === "CANCELLED"
        ? 0
        : order.status === "OUT_FOR_DELIVERY"
          ? Math.max(1, Math.ceil((remainingKm / (partner.speed_kmh || 50)) * 60))
          : partner.eta_remaining_min || order.delivery_eta_minutes;

    const samples = 28;
    const traveledPts: string[] = [];
    const maxSample = Math.max(1, Math.round(localRouteT * samples));
    for (let i = 0; i <= maxSample; i++) {
      const pt = cubicPoint(p0, p1, p2, p3, i / samples);
      traveledPts.push(`${pt.x.toFixed(1)},${pt.y.toFixed(1)}`);
    }
    traveledPts.push(`${riderPt.x.toFixed(1)},${riderPt.y.toFixed(1)}`);

    // Place pin labels cleanly on the outer sides facing away from the active route corridor
    const riderLabelAbove = riderPt.y > 105;
    const originLabelAbove = p0.y <= p3.y;
    const destLabelAbove = p3.y < p0.y;

    return {
      p0,
      p1,
      p2,
      p3,
      riderPt,
      traveledPolyline: traveledPts.join(" "),
      liveLat,
      liveLng,
      remainingKm,
      speedKmh,
      liveEtaMin,
      rLat,
      rLng,
      uLat,
      uLng,
      riderLabelAbove,
      originLabelAbove,
      destLabelAbove,
    };
  }, [partner, localRouteT, order.status, order.delivery_eta_minutes]);

  const pathD = `M ${geometry.p0.x} ${geometry.p0.y} C ${geometry.p1.x} ${geometry.p1.y}, ${geometry.p2.x} ${geometry.p2.y}, ${geometry.p3.x} ${geometry.p3.y}`;
  const isDelivered = order.status === "DELIVERED";
  const isCancelled = order.status === "CANCELLED";
  const isMoving = order.status === "OUT_FOR_DELIVERY";
  const firstName = partner.partner_name.split(" ")[0];

  const hudStatus = useMemo(() => {
    if (isDelivered) {
      return {
        badge: "Delivered",
        badgeTone: "bg-teal-600 text-white",
        detail: `${partner.total_distance_km} km route completed`,
      };
    }
    if (isCancelled) {
      return {
        badge: "Cancelled",
        badgeTone: "bg-rose-600 text-white",
        detail: "Order cancelled",
      };
    }
    if (isMoving) {
      return {
        badge: "On the Way",
        badgeTone: "bg-indigo-600 text-white",
        detail: `${geometry.remainingKm} km away · ~${geometry.liveEtaMin}m arrival`,
      };
    }
    if (order.status === "PREPARING") {
      return {
        badge: "Preparing",
        badgeTone: "bg-indigo-600 text-white",
        detail: `Rider waiting at kitchen · ~${geometry.liveEtaMin}m total ETA`,
      };
    }
    if (order.status === "ACCEPTED") {
      return {
        badge: "Accepted",
        badgeTone: "bg-indigo-600 text-white",
        detail: `${partner.total_distance_km} km route · ~${geometry.liveEtaMin}m total ETA`,
      };
    }
    return {
      badge: "Order Sent",
      badgeTone: "bg-slate-700 text-white",
      detail: `Confirming with kitchen · ~${geometry.liveEtaMin}m ETA`,
    };
  }, [
    isDelivered,
    isCancelled,
    isMoving,
    order.status,
    geometry.speedKmh,
    geometry.remainingKm,
    geometry.liveEtaMin,
    partner.total_distance_km,
  ]);

  const restaurantLabelShort =
    order.restaurant_name.length > 20
      ? `${order.restaurant_name.slice(0, 18)}…`
      : order.restaurant_name;

  return (
    <div className="overflow-hidden rounded-2xl border border-indigo-200/80 bg-white shadow-sm">
      {/* Interactive Vector City Route Map */}
      <div className="twiggy-map-canvas relative h-60 w-full overflow-hidden sm:h-72 lg:h-80">
        <svg
          viewBox="0 0 760 240"
          preserveAspectRatio="xMidYMid slice"
          className="h-full w-full transition-transform duration-300"
          style={{ transform: `scale(${zoom})`, transformOrigin: "50% 50%" }}
          role="img"
          aria-label={`Delivery route map from ${order.restaurant_name} to ${order.delivery_address}`}
        >
          <defs>
            <linearGradient id="routeActiveGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#4F46E5" />
              <stop offset="100%" stopColor="#0D9488" />
            </linearGradient>
            <filter id="pinShadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.22" />
            </filter>
          </defs>

          <rect x="0" y="0" width="760" height="240" className="twiggy-map-base" />

          {/* Subtle Urban Water & Parks across full 760x240 sector */}
          <path
            d="M 595 0 Q 630 55 612 115 T 650 240 L 760 240 L 760 0 Z"
            className="twiggy-map-water"
          />
          <rect x="44" y="24" width="112" height="52" rx="10" className="twiggy-map-park" />
          <rect x="396" y="158" width="118" height="54" rx="10" className="twiggy-map-park" />

          {/* Urban City Building Footprints */}
          <rect x="172" y="20" width="78" height="44" rx="6" className="twiggy-map-block" />
          <rect x="266" y="20" width="94" height="44" rx="6" className="twiggy-map-block" />
          <rect x="378" y="18" width="92" height="48" rx="6" className="twiggy-map-block" />
          <rect x="488" y="22" width="88" height="44" rx="6" className="twiggy-map-block" />
          <rect x="40" y="92" width="84" height="52" rx="6" className="twiggy-map-block" />
          <rect x="142" y="92" width="106" height="52" rx="6" className="twiggy-map-block" />
          <rect x="266" y="88" width="98" height="56" rx="6" className="twiggy-map-block" />
          <rect x="382" y="90" width="96" height="52" rx="6" className="twiggy-map-block" />
          <rect x="496" y="92" width="84" height="50" rx="6" className="twiggy-map-block" />
          <rect x="46" y="162" width="98" height="52" rx="6" className="twiggy-map-block" />
          <rect x="164" y="160" width="140" height="54" rx="6" className="twiggy-map-block" />
          <rect x="530" y="160" width="96" height="52" rx="6" className="twiggy-map-block" />
          <rect x="646" y="34" width="92" height="56" rx="6" className="twiggy-map-block" />
          <rect x="652" y="114" width="88" height="62" rx="6" className="twiggy-map-block" />

          {/* Secondary Neighborhood Streets */}
          <g className="twiggy-map-road-minor" strokeWidth="4" fill="none">
            <line x1="0" y1="44" x2="760" y2="44" />
            <line x1="0" y1="118" x2="760" y2="118" />
            <line x1="0" y1="196" x2="760" y2="196" />
            <line x1="94" y1="0" x2="94" y2="240" />
            <line x1="256" y1="0" x2="256" y2="240" />
            <line x1="482" y1="0" x2="482" y2="240" />
            <line x1="628" y1="0" x2="628" y2="240" />
          </g>

          {/* Primary Arterial Avenues + Roundabout */}
          <g className="twiggy-map-road-major" strokeWidth="8.5" fill="none" strokeLinecap="round">
            <path d="M -10 80 Q 290 74 770 84" />
            <path d="M -10 154 Q 350 162 770 148" />
            <path d="M 156 -10 Q 148 120 164 250" />
            <path d="M 374 -10 Q 382 125 366 250" />
            <path d="M 564 -10 Q 572 125 556 250" />
          </g>
          <circle cx="376" cy="80" r="14" className="twiggy-map-base" stroke="#CBD5E1" strokeWidth="4" />

          {/* Quiet District Labels */}
          <text
            x="24"
            y="212"
            fontSize="8"
            letterSpacing="1.2"
            fontWeight="700"
            className="twiggy-map-district-text"
            opacity="0.7"
          >
            {order.delivery_city.toUpperCase()} SECTOR MAP
          </text>

          {/* Remaining Route Corridor (Dashed) */}
          <path
            d={pathD}
            fill="none"
            stroke="#94A3B8"
            strokeWidth="4.5"
            strokeDasharray="6 6"
            strokeLinecap="round"
            opacity="0.7"
          />

          {/* Active Route Casing + Gradient Core */}
          {localRouteT > 0.01 && (
            <>
              <polyline
                points={geometry.traveledPolyline}
                fill="none"
                stroke="#1E1B4B"
                strokeWidth="7.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.22"
              />
              <polyline
                points={geometry.traveledPolyline}
                fill="none"
                stroke="url(#routeActiveGrad)"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}

          {/* Origin: Restaurant Pin */}
          <g transform={`translate(${geometry.p0.x}, ${geometry.p0.y})`} filter="url(#pinShadow)">
            <circle r="12.5" fill="#4F46E5" stroke="#FFFFFF" strokeWidth="2.5" />
            <text x="0" y="3.5" textAnchor="middle" fontSize="9.5" fill="#FFFFFF" fontWeight="800">
              R
            </text>
            <g transform={`translate(0, ${geometry.originLabelAbove ? -26 : 24})`}>
              <rect x="-56" y="-8" width="112" height="17" rx="8.5" fill="#312E81" stroke="#FFFFFF" strokeWidth="1" />
              <text x="0" y="3" textAnchor="middle" fontSize="7.5" fill="#FFFFFF" fontWeight="700">
                {restaurantLabelShort}
              </text>
            </g>
          </g>

          {/* Destination: Customer Dropoff Pin */}
          <g transform={`translate(${geometry.p3.x}, ${geometry.p3.y})`} filter="url(#pinShadow)">
            {isDelivered && (
              <circle r="20" fill="#0D9488" opacity="0.2" />
            )}
            <circle r="12.5" fill="#0D9488" stroke="#FFFFFF" strokeWidth="2.5" />
            <text x="0" y="3.5" textAnchor="middle" fontSize="9.5" fill="#FFFFFF" fontWeight="800">
              {isDelivered ? "✓" : "H"}
            </text>
            <g transform={`translate(0, ${geometry.destLabelAbove ? -26 : 24})`}>
              <rect x="-46" y="-8" width="92" height="17" rx="8.5" fill="#134E4A" stroke="#FFFFFF" strokeWidth="1" />
              <text x="0" y="3" textAnchor="middle" fontSize="7.5" fill="#FFFFFF" fontWeight="700">
                {isDelivered ? `Delivered · ${firstName}` : "Dropoff Point"}
              </text>
            </g>
          </g>

          {/* Moving Delivery Partner Marker (Shown on-route during OUT_FOR_DELIVERY only; zero pickup/dropoff overlap) */}
          {!isCancelled && !isDelivered && isMoving && (
            <g
              transform={`translate(${geometry.riderPt.x}, ${geometry.riderPt.y})`}
              filter="url(#pinShadow)"
              className="transition-all duration-700"
            >
              <circle r="18" fill="#0D9488" opacity="0.25">
                <animate attributeName="r" values="13;22;13" dur="1.5s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.38;0.06;0.38" dur="1.5s" repeatCount="indefinite" />
              </circle>
              <circle r="11.5" fill="#0F172A" stroke="#2DD4BF" strokeWidth="2.5" />
              <circle r="3.5" fill="#2DD4BF" />
              <g
                transform={`translate(${localRouteT < 0.25 ? 46 : localRouteT > 0.72 ? -46 : 0}, ${
                  localRouteT > 0.72
                    ? geometry.destLabelAbove
                      ? 24
                      : -24
                    : geometry.riderLabelAbove
                      ? -22
                      : 22
                })`}
              >
                <rect x="-40" y="-8" width="80" height="16" rx="8" fill="#0F172A" stroke="#2DD4BF" strokeWidth="1" />
                <text x="0" y="2.8" textAnchor="middle" fontSize="7.3" fill="#5EEAD4" fontWeight="800">
                  {firstName} · ~{geometry.liveEtaMin}m away
                </text>
              </g>
            </g>
          )}
        </svg>

        {/* Top-Left Floating Map Telemetry HUD */}
        <div className="pointer-events-none absolute left-3 top-3 flex max-w-[75%] flex-wrap items-center gap-1.5 rounded-full border border-indigo-200 bg-white/95 px-2.5 py-1 text-[11px] shadow-md backdrop-blur">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${hudStatus.badgeTone}`}
          >
            {isDelivered ? (
              <CheckCircle2 className="h-3 w-3" />
            ) : (
              <Gauge className="h-3 w-3" />
            )}
            {hudStatus.badge}
          </span>
          <span className="truncate font-semibold text-slate-700">{hudStatus.detail}</span>
        </div>

        {/* Top-Right City Badge & Zoom Controls */}
        <div className="absolute right-3 top-3 flex items-center gap-1.5">
          <div className="pointer-events-none hidden items-center gap-1 rounded-full border border-indigo-200 bg-white/95 px-2.5 py-1 text-[10px] font-bold text-indigo-900 shadow-md backdrop-blur sm:inline-flex">
            <Compass className="h-3 w-3 text-teal-600" />
            <span>{order.delivery_city}</span>
          </div>
          <div className="flex items-center rounded-full border border-indigo-200 bg-white/95 p-0.5 shadow-md backdrop-blur">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.9, Number((z - 0.15).toFixed(2))))}
              title="Zoom out map"
              aria-label="Zoom out map"
              className="rounded-full p-1 text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              title="Recenter route"
              aria-label="Recenter route"
              className="rounded-full p-1 text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
            >
              <LocateFixed className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.45, Number((z + 0.15).toFixed(2))))}
              title="Zoom in map"
              aria-label="Zoom in map"
              className="rounded-full p-1 text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Clean Route Summary Strip (with exact GPS coordinates cleanly scoped to title tooltip) */}
      <div className="grid grid-cols-1 gap-2 border-t border-indigo-100 bg-white px-3.5 py-2.5 text-[11px] text-slate-600 sm:grid-cols-3">
        <div className="flex min-w-0 items-center gap-1.5" title={`Kitchen GPS: ${geometry.rLat.toFixed(4)}, ${geometry.rLng.toFixed(4)}`}>
          <Store className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
          <span className="truncate">
            <strong className="text-slate-900">Pickup:</strong> {order.restaurant_name}
          </span>
        </div>
        <div
          className="flex min-w-0 items-center gap-1.5 sm:justify-center"
          title={`Live GPS: ${geometry.liveLat.toFixed(4)}, ${geometry.liveLng.toFixed(4)}`}
        >
          <Navigation className="h-3.5 w-3.5 shrink-0 text-teal-600" />
          <span className="truncate">
            <strong className="text-slate-900">Corridor:</strong>{" "}
            {isDelivered
              ? `${partner.total_distance_km} km completed`
              : `${geometry.remainingKm} / ${partner.total_distance_km} km`}
          </span>
        </div>
        <div
          className="flex min-w-0 items-center gap-1.5 sm:justify-end"
          title={`${order.delivery_address} (${geometry.uLat.toFixed(4)}, ${geometry.uLng.toFixed(4)})`}
        >
          <MapPin className="h-3.5 w-3.5 shrink-0 text-teal-600" />
          <span className="truncate">
            <strong className="text-slate-900">Dropoff:</strong> {order.delivery_address}
          </span>
        </div>
      </div>
    </div>
  );
}
