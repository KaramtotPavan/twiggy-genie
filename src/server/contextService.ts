export type MealPeriod =
  | "Breakfast"
  | "Lunch"
  | "Evening Snacks"
  | "Dinner"
  | "Late Night";

export interface WeatherContext {
  available: boolean;
  source: "openweathermap" | "open-meteo" | "unavailable";
  condition?: string;
  tempC?: number;
  humidityPct?: number;
  isRainy?: boolean;
  isHot?: boolean;
  recommendationHint?: string;
  reason?: string;
}

export interface AmbientContext {
  city: string;
  localTimeIst: string;
  hourIst: number;
  mealPeriod: MealPeriod;
  mealPeriodTags: string[];
  mealPeriodSummary: string;
  weather: WeatherContext;
}

const WEATHER_CACHE = new Map<
  string,
  { expiresAt: number; data: WeatherContext }
>();

export function getIstClock(now = new Date()): {
  hourIst: number;
  minuteIst: number;
  localTimeIst: string;
} {
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000;
  const istDate = new Date(istMs);
  const hourIst = istDate.getUTCHours();
  const minuteIst = istDate.getUTCMinutes();
  const hh = String(hourIst).padStart(2, "0");
  const mm = String(minuteIst).padStart(2, "0");
  return {
    hourIst,
    minuteIst,
    localTimeIst: `${hh}:${mm} IST`,
  };
}

export function getMealPeriodInfo(hourIst: number): {
  mealPeriod: MealPeriod;
  tags: string[];
  summary: string;
} {
  if (hourIst >= 6 && hourIst < 11) {
    return {
      mealPeriod: "Breakfast",
      tags: ["idli", "dosa", "upma", "paratha", "poha"],
      summary: "Morning breakfast window — ideal for tiffin staples, idli, dosa, upma, or paratha.",
    };
  }
  if (hourIst >= 11 && hourIst < 16) {
    return {
      mealPeriod: "Lunch",
      tags: ["thali", "biryani", "rice", "dal", "khichdi", "curry", "salad"],
      summary: "Midday lunch window — balanced thalis, biryani, bowls, and rice combos.",
    };
  }
  if (hourIst >= 16 && hourIst < 19) {
    return {
      mealPeriod: "Evening Snacks",
      tags: ["chaat", "vada", "puri", "bhel", "pav", "dabeli", "roll", "brownie"],
      summary: "Evening snack window — chaat, pav bhaji, rolls, vada, or light bites.",
    };
  }
  if (hourIst >= 19 && hourIst < 23) {
    return {
      mealPeriod: "Dinner",
      tags: ["paneer", "biryani", "curry", "noodles", "manchurian", "dosa", "khichdi", "thali"],
      summary: "Dinner window — hearty curries, biryani, dosa, or comforting bowls.",
    };
  }
  return {
    mealPeriod: "Late Night",
    tags: ["biryani", "roll", "khichdi", "noodles", "fried rice", "brownie"],
    summary: "Late-night window — quick single bowls, khichdi, rolls, or biryani.",
  };
}

function wmoCodeToCondition(code: number): { condition: string; isRainy: boolean } {
  if (code === 0) return { condition: "Clear sky", isRainy: false };
  if (code <= 3) return { condition: "Partly cloudy", isRainy: false };
  if (code === 45 || code === 48) return { condition: "Foggy", isRainy: false };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) {
    return { condition: "Rainy / Showers", isRainy: true };
  }
  return { condition: "Cloudy", isRainy: false };
}

export async function fetchLiveWeatherContext(
  city: string,
  lat: number,
  lng: number
): Promise<WeatherContext> {
  const apiKey = (process.env.WEATHER_API_KEY || "").trim();
  const liveEnabled =
    process.env.ENABLE_LIVE_WEATHER === "true" || Boolean(apiKey);

  if (!liveEnabled || process.env.NODE_ENV === "test") {
    return {
      available: false,
      source: "unavailable",
      reason:
        "Live weather lookup disabled or unconfigured (set ENABLE_LIVE_WEATHER=true or WEATHER_API_KEY).",
    };
  }

  const cacheKey = `${city.toLowerCase()}:${lat.toFixed(2)},${lng.toFixed(2)}`;
  const cached = WEATHER_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    if (apiKey) {
      const url = `https://api.openweathermap.org/data/2.5/weather?lat=${encodeURIComponent(
        String(lat)
      )}&lon=${encodeURIComponent(String(lng))}&units=metric&appid=${encodeURIComponent(
        apiKey
      )}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
      if (res.ok) {
        const data = (await res.json()) as {
          main?: { temp?: number; humidity?: number };
          weather?: Array<{ main?: string; description?: string }>;
        };
        const tempC = typeof data.main?.temp === "number" ? Math.round(data.main.temp) : undefined;
        const cond = data.weather?.[0]?.description || data.weather?.[0]?.main || "Clear";
        const isRainy = /rain|drizzle|thunder|storm|shower/i.test(cond);
        const isHot = typeof tempC === "number" && tempC >= 32;
        const weatherCtx: WeatherContext = {
          available: true,
          source: "openweathermap",
          condition: cond,
          tempC,
          humidityPct: data.main?.humidity,
          isRainy,
          isHot,
          recommendationHint: isRainy
            ? "Warm comfort dishes, soups, hot bhajiya/sambar, or steamed meals pair great with rain."
            : isHot
              ? "Light, less oily, or refreshing dishes (curd rice, salads, idli, lassi/rasmalai) feel great in warm weather."
              : "Pleasant weather — open for both hot spicy specials and light bowls.",
        };
        WEATHER_CACHE.set(cacheKey, {
          expiresAt: Date.now() + 15 * 60 * 1000,
          data: weatherCtx,
        });
        return weatherCtx;
      }
    }

    const meteoUrl = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
      String(lat)
    )}&longitude=${encodeURIComponent(String(lng))}&current=temperature_2m,relative_humidity_2m,weather_code`;
    const res = await fetch(meteoUrl, { signal: AbortSignal.timeout(2500) });
    if (res.ok) {
      const data = (await res.json()) as {
        current?: {
          temperature_2m?: number;
          relative_humidity_2m?: number;
          weather_code?: number;
        };
      };
      const tempC =
        typeof data.current?.temperature_2m === "number"
          ? Math.round(data.current.temperature_2m)
          : undefined;
      const mapped = wmoCodeToCondition(Number(data.current?.weather_code ?? 0));
      const isHot = typeof tempC === "number" && tempC >= 32;
      const weatherCtx: WeatherContext = {
        available: true,
        source: "open-meteo",
        condition: mapped.condition,
        tempC,
        humidityPct: data.current?.relative_humidity_2m,
        isRainy: mapped.isRainy,
        isHot,
        recommendationHint: mapped.isRainy
          ? "Rainy outside — hot comforting dishes like masala chai pairings, sambar, khichdi, or spicy curries shine."
          : isHot
            ? "Warm day — lighter, lower-oil meals or cooling options work nicely."
            : "Pleasant temperature across all cuisines.",
      };
      WEATHER_CACHE.set(cacheKey, {
        expiresAt: Date.now() + 15 * 60 * 1000,
        data: weatherCtx,
      });
      return weatherCtx;
    }
  } catch {
    // Graceful degradation when network / external API is unreachable
  }

  return {
    available: false,
    source: "unavailable",
    reason: "External weather service did not respond in time; degraded cleanly without fabricating data.",
  };
}

export async function buildAmbientContext(
  city: string,
  lat: number,
  lng: number,
  now = new Date()
): Promise<AmbientContext> {
  const clock = getIstClock(now);
  const slot = getMealPeriodInfo(clock.hourIst);
  const weather = await fetchLiveWeatherContext(city, lat, lng);
  return {
    city,
    localTimeIst: clock.localTimeIst,
    hourIst: clock.hourIst,
    mealPeriod: slot.mealPeriod,
    mealPeriodTags: slot.tags,
    mealPeriodSummary: slot.summary,
    weather,
  };
}
