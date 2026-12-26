"use client";

import { useEffect, useMemo, useState } from "react";
import { Compass, Gauge, LocateFixed, ZoomIn, ZoomOut } from "lucide-react";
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
    if (order.status === "OUT_FOR_DELIVERY") return 0.52;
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

    // OUT_FOR_DELIVERY: smoothly advance toward 0.96 based on distance/speed (50 km/h)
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

    // Ensure clear visual separation regardless of small raw degree delta
    const rawAngle = Math.atan2(-dLat, dLng);
    const dist = Math.hypot(dLng, dLat);
    const angle = dist > 0.0001 ? rawAngle : -Math.PI / 5;

    const cx = 240;
    const cy = 112;
    const radius = 126;

    const p0 = {
      x: Math.max(82, Math.min(398, cx - Math.cos(angle) * (radius * 0.85))),
      y: Math.max(58, Math.min(158, cy - Math.sin(angle) * (radius * 0.38))),
    };
    const p3 = {
      x: Math.max(82, Math.min(398, cx + Math.cos(angle) * (radius * 0.85))),
      y: Math.max(58, Math.min(158, cy + Math.sin(angle) * (radius * 0.38))),
    };

    // Orthogonal curve offset so road bends realistically through city streets
    const nx = -Math.sin(angle);
    const ny = Math.cos(angle);
    const bend = 26;
    const p1 = {
      x: lerp(p0.x, p3.x, 0.32) + nx * bend,
      y: lerp(p0.y, p3.y, 0.32) + ny * bend,
    };
    const p2 = {
      x: lerp(p0.x, p3.x, 0.68) - nx * (bend * 0.7),
      y: lerp(p0.y, p3.y, 0.68) - ny * (bend * 0.7),
    };

    const riderPt = cubicPoint(p0, p1, p2, p3, localRouteT);
    const liveLat = lerp(rLat, uLat, localRouteT);
    const liveLng = lerp(rLng, uLng, localRouteT);
    const remainingKm =
      order.status === "DELIVERED" || order.status === "CANCELLED"
        ? 0
        : Number((partner.total_distance_km * (1 - localRouteT)).toFixed(2));
    const speedKmh =
      order.status === "DELIVERED" || order.status === "CANCELLED" || order.status === "PLACED"
        ? 0
        : partner.speed_kmh || 50;
    const liveEtaMin =
      order.status === "DELIVERED" || order.status === "CANCELLED"
        ? 0
        : Math.max(1, Math.ceil((remainingKm / (partner.speed_kmh || 50)) * 60));

    // Build traveled path polyline points for gradient stroke
    const samples = 24;
    const traveledPts: string[] = [];
    const maxSample = Math.max(1, Math.round(localRouteT * samples));
    for (let i = 0; i <= maxSample; i++) {
      const pt = cubicPoint(p0, p1, p2, p3, (i / samples));
      traveledPts.push(`${pt.x.toFixed(1)},${pt.y.toFixed(1)}`);
    }
    traveledPts.push(`${riderPt.x.toFixed(1)},${riderPt.y.toFixed(1)}`);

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
    };
  }, [partner, localRouteT, order.status]);

  const pathD = `M ${geometry.p0.x} ${geometry.p0.y} C ${geometry.p1.x} ${geometry.p1.y}, ${geometry.p2.x} ${geometry.p2.y}, ${geometry.p3.x} ${geometry.p3.y}`;

  return (
    <div className="mt-3 overflow-hidden rounded-2xl border border-indigo-200 bg-[#F8FAFF] shadow-inner">
      {/* Top Map Controls & Speed HUD */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 bg-white px-3 py-2 text-[11px]">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 font-bold text-white">
            <Gauge className="h-3 w-3" />
            {geometry.speedKmh > 0 ? `${geometry.speedKmh} km/h LIVE` : `${partner.speed_kmh} km/h READY`}
          </span>
          <span className="font-semibold text-slate-700">
            {order.status === "DELIVERED"
              ? "Delivered at doorstep"
              : `${geometry.remainingKm} km / ${partner.total_distance_km} km · ~${geometry.liveEtaMin}m ride`}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.9, Number((z - 0.15).toFixed(2))))}
            title="Zoom out map"
            className="rounded-lg border border-indigo-200 bg-indigo-50 p-1 text-indigo-700 hover:bg-indigo-100"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            title="Recenter route"
            className="rounded-lg border border-indigo-200 bg-indigo-50 p-1 text-indigo-700 hover:bg-indigo-100"
          >
            <LocateFixed className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.45, Number((z + 0.15).toFixed(2))))}
            title="Zoom in map"
            className="rounded-lg border border-indigo-200 bg-indigo-50 p-1 text-indigo-700 hover:bg-indigo-100"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive SVG City Map */}
      <div className="relative h-52 w-full overflow-hidden bg-[#EEF2FF]">
        <svg
          viewBox="0 0 480 220"
          className="h-full w-full transition-transform duration-300"
          style={{ transform: `scale(${zoom})`, transformOrigin: "50% 50%" }}
          role="img"
          aria-label={`Live delivery route map from ${order.restaurant_name} to ${order.delivery_address} at 50 km/h`}
        >
          <defs>
            <linearGradient id="routeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#4F46E5" />
              <stop offset="100%" stopColor="#0D9488" />
            </linearGradient>
          </defs>

          {/* City Park & Sector Blocks */}
          <rect x="0" y="0" width="480" height="220" fill="#EEF2FF" />
          <rect x="26" y="18" width="90" height="44" rx="8" fill="#E0E7FF" />
          <rect x="136" y="22" width="110" height="38" rx="8" fill="#D1FAE5" opacity="0.65" />
          <rect x="268" y="16" width="175" height="46" rx="8" fill="#E0E7FF" />
          <rect x="34" y="82" width="120" height="58" rx="8" fill="#E0E7FF" />
          <rect x="176" y="78" width="132" height="62" rx="8" fill="#E0E7FF" />
          <rect x="328" y="84" width="116" height="56" rx="8" fill="#D1FAE5" opacity="0.55" />
          <rect x="36" y="158" width="145" height="44" rx="8" fill="#E0E7FF" />
          <rect x="205" y="158" width="120" height="44" rx="8" fill="#E0E7FF" />
          <rect x="346" y="158" width="98" height="44" rx="8" fill="#E0E7FF" />

          {/* Road Grid Arterials */}
          <g stroke="#FFFFFF" strokeWidth="6" opacity="0.85">
            <line x1="0" y1="70" x2="480" y2="70" />
            <line x1="0" y1="148" x2="480" y2="148" />
            <line x1="126" y1="0" x2="126" y2="220" />
            <line x1="258" y1="0" x2="258" y2="220" />
            <line x1="395" y1="0" x2="395" y2="220" />
          </g>

          {/* Road Labels placed neatly in corners */}
          <text x="14" y="16" fontSize="7.5" fill="#6366F1" fontWeight="700" opacity="0.72">
            {order.delivery_city.toUpperCase()} CENTRAL CORRIDOR
          </text>
          <text x="14" y="210" fontSize="7.5" fill="#0F766E" fontWeight="700" opacity="0.72">
            TWIGGY EXPRESS LANE · 50 KM/H SPEED
          </text>

          {/* Unvisited Route Preview (Dashed) */}
          <path
            d={pathD}
            fill="none"
            stroke="#94A3B8"
            strokeWidth="5"
            strokeDasharray="6 6"
            strokeLinecap="round"
          />

          {/* Traveled Active Route */}
          <polyline
            points={geometry.traveledPolyline}
            fill="none"
            stroke="url(#routeGrad)"
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Restaurant Origin Pin (Pill cleanly above when rider is near origin) */}
          <g transform={`translate(${geometry.p0.x}, ${geometry.p0.y})`}>
            <circle r="13" fill="#4F46E5" stroke="#FFFFFF" strokeWidth="2.5" />
            <text
              x="0"
              y="3.5"
              textAnchor="middle"
              fontSize="10"
              fill="#FFFFFF"
              fontWeight="800"
            >
              R
            </text>
            <rect
              x="-48"
              y={localRouteT < 0.25 ? "18" : "16"}
              width="96"
              height="16"
              rx="6"
              fill="#312E81"
              opacity="0.95"
            />
            <text
              x="0"
              y={localRouteT < 0.25 ? "29" : "27"}
              textAnchor="middle"
              fontSize="7.5"
              fill="#FFFFFF"
              fontWeight="700"
            >
              {order.restaurant_name.slice(0, 16)}
            </text>
          </g>

          {/* Delivery Destination Pin */}
          <g transform={`translate(${geometry.p3.x}, ${geometry.p3.y})`}>
            <circle r="13" fill="#0D9488" stroke="#FFFFFF" strokeWidth="2.5" />
            <text
              x="0"
              y="3.5"
              textAnchor="middle"
              fontSize="10"
              fill="#FFFFFF"
              fontWeight="800"
            >
              H
            </text>
            <rect x="-42" y="16" width="84" height="16" rx="6" fill="#134E4A" opacity="0.92" />
            <text
              x="0"
              y="27"
              textAnchor="middle"
              fontSize="7.5"
              fill="#FFFFFF"
              fontWeight="700"
            >
              Delivery Address
            </text>
          </g>

          {/* Animated Moving Delivery Partner Marker */}
          {order.status !== "CANCELLED" && (
            <g
              transform={`translate(${geometry.riderPt.x}, ${geometry.riderPt.y})`}
              className="transition-all duration-700"
            >
              {order.status === "OUT_FOR_DELIVERY" && (
                <circle r="19" fill="#0D9488" opacity="0.24">
                  <animate
                    attributeName="r"
                    values="14;23;14"
                    dur="1.4s"
                    repeatCount="indefinite"
                  />
                  <animate
                    attributeName="opacity"
                    values="0.35;0.08;0.35"
                    dur="1.4s"
                    repeatCount="indefinite"
                  />
                </circle>
              )}
              <circle r="13" fill="#0F172A" stroke="#2DD4BF" strokeWidth="3" />
              <text x="0" y="3.5" textAnchor="middle" fontSize="11" fill="#FFFFFF" fontWeight="900">
                ⚡
              </text>
              <rect
                x={localRouteT < 0.25 ? "14" : "-36"}
                y={localRouteT < 0.25 ? "-26" : "-30"}
                width="76"
                height="16"
                rx="7"
                fill="#0F172A"
              />
              <text
                x={localRouteT < 0.25 ? "52" : "0"}
                y={localRouteT < 0.25 ? "-15.5" : "-19.5"}
                textAnchor="middle"
                fontSize="7.5"
                fill="#5EEAD4"
                fontWeight="800"
              >
                {partner.partner_name.split(" ")[0]} · 50 km/h
              </text>
            </g>
          )}
        </svg>

        {/* Floating Compass Badge */}
        <div className="pointer-events-none absolute right-2 top-2 inline-flex items-center gap-1 rounded-lg bg-white/90 px-2 py-1 text-[10px] font-bold text-indigo-900 shadow-sm">
          <Compass className="h-3 w-3 text-teal-600" />
          <span>{order.delivery_city}</span>
        </div>
      </div>

      {/* Live Lat/Lng Coordinate Bar */}
      <div className="grid grid-cols-1 gap-1 border-t border-indigo-100 bg-white px-3 py-1.5 text-[10px] text-slate-600 sm:grid-cols-3">
        <div>
          <strong className="text-indigo-700">Kitchen:</strong>{" "}
          {geometry.rLat.toFixed(4)}, {geometry.rLng.toFixed(4)}
        </div>
        <div className="sm:text-center">
          <strong className="text-slate-900">Rider GPS:</strong>{" "}
          {geometry.liveLat.toFixed(4)}, {geometry.liveLng.toFixed(4)}
        </div>
        <div className="sm:text-right">
          <strong className="text-teal-700">Dropoff:</strong>{" "}
          {geometry.uLat.toFixed(4)}, {geometry.uLng.toFixed(4)}
        </div>
      </div>
    </div>
  );
}
