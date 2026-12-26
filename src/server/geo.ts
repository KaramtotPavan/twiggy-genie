export interface CityInfo {
  canonical: string;
  lat: number;
  lng: number;
  defaultAddress: string;
  aliases: string[];
}

export const CITIES: CityInfo[] = [
  {
    canonical: "Bengaluru",
    lat: 12.96801,
    lng: 77.5871,
    defaultAddress: "100 Feet Road, Indiranagar, Bengaluru 560038",
    aliases: ["bengaluru", "bangalore", "blr"],
  },
  {
    canonical: "Mumbai",
    lat: 19.05897,
    lng: 72.87822,
    defaultAddress: "14th Road, Bandra West, Mumbai 400050",
    aliases: ["mumbai", "bombay", "bom"],
  },
  {
    canonical: "Delhi",
    lat: 28.62248,
    lng: 77.21457,
    defaultAddress: "Block B, Connaught Place, New Delhi 110001",
    aliases: ["delhi", "new delhi", "ncr", "del"],
  },
  {
    canonical: "Hyderabad",
    lat: 17.38923,
    lng: 78.48036,
    defaultAddress: "Road No 12, Banjara Hills, Hyderabad 500034",
    aliases: ["hyderabad", "hyd"],
  },
  {
    canonical: "Chennai",
    lat: 13.06893,
    lng: 80.27467,
    defaultAddress: "Khader Nawaz Khan Road, Nungambakkam, Chennai 600006",
    aliases: ["chennai", "madras", "maa"],
  },
  {
    canonical: "Pune",
    lat: 18.51159,
    lng: 73.87447,
    defaultAddress: "Lane 7, Koregaon Park, Pune 411001",
    aliases: ["pune", "pnq"],
  },
];

export function normalizeCity(input?: string | null): string {
  const cleaned = (input ?? "").trim().toLowerCase();
  if (!cleaned) return "Bengaluru";
  for (const city of CITIES) {
    if (city.aliases.includes(cleaned)) return city.canonical;
  }
  return input!.trim();
}

export function getCityInfo(cityInput?: string | null): CityInfo {
  const canonical = normalizeCity(cityInput);
  return (
    CITIES.find((c) => c.canonical.toLowerCase() === canonical.toLowerCase()) ??
    CITIES[0]
  );
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Computes delivery ETA = dish/restaurant prep_minutes + distance-based urban rider travel.
 */
export const PARTNER_SPEED_KMH = 50;

export function calculateDeliveryEtaMinutes(
  prepMinutes: number,
  userLat: number,
  userLng: number,
  restLat: number,
  restLng: number
): number {
  const distanceKm = haversineKm(userLat, userLng, restLat, restLng);
  const travelMinutes = Math.max(3, Math.ceil((distanceKm / PARTNER_SPEED_KMH) * 60));
  return Math.max(10, Math.round(prepMinutes + travelMinutes));
}
