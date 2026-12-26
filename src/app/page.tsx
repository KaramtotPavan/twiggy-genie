"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  getToolOrDynamicToolName,
  isToolUIPart,
} from "ai";
import { getDishImageUrl } from "@/server/foodImages";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  Flame,
  GitCompare,
  Headphones,
  History,
  Leaf,
  LocateFixed,
  LogOut,
  MapPin,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Moon,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  Store,
  Sun,
  Ticket,
  Trash2,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from "lucide-react";
import { OrderTracker } from "@/components/OrderTracker";
import { DietBadge } from "@/components/DietBadge";
import { ChatMessageBody } from "@/components/ChatMessageBody";
import type {
  CartData,
  OrderData,
  SupportTicketItem,
  UserProfile,
  UsualItem,
} from "@/components/types";

function getApiBaseUrl(): string {
  if (process.env.NEXT_PUBLIC_API_URL) return process.env.NEXT_PUBLIC_API_URL;
  if (typeof window !== "undefined") {
    return window.location.port === "3000"
      ? `${window.location.protocol}//${window.location.hostname}:4000`
      : window.location.origin;
  }
  return "http://127.0.0.1:4000";
}

const API_URL = getApiBaseUrl();
const TOKEN_KEY = "twiggy_genie_jwt";

const ALLERGEN_OPTIONS = [
  "peanut",
  "dairy",
  "tree_nut",
  "gluten",
  "soy",
  "egg",
  "shellfish",
];

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];

const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

function findNearestSupportedCity(lat: number, lng: number): string {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  let bestCity = "Bengaluru";
  let bestDist = Number.POSITIVE_INFINITY;
  for (const [city, coords] of Object.entries(CITY_COORDS)) {
    const dLat = toRad(coords.lat - lat);
    const dLng = toRad(coords.lng - lng);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat)) * Math.cos(toRad(coords.lat)) * Math.sin(dLng / 2) ** 2;
    const dist = 2 * 6371 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    if (dist < bestDist) {
      bestDist = dist;
      bestCity = city;
    }
  }
  return bestCity;
}

const CITY_ADDRESS_PRESETS: Record<string, Array<{ label: string; address: string }>> = {
  Bengaluru: [
    { label: "Home · Indiranagar", address: "100 Feet Road, Indiranagar, Bengaluru 560038" },
    { label: "Office · Koramangala", address: "80 Feet Road, Koramangala 4th Block, Bengaluru 560034" },
    { label: "Tech Park · Whitefield", address: "ITPL Main Road, Whitefield, Bengaluru 560066" },
  ],
  Mumbai: [
    { label: "Home · Bandra West", address: "14th Road, Bandra West, Mumbai 400050" },
    { label: "Office · BKC", address: "G Block, Bandra Kurla Complex, Mumbai 400051" },
    { label: "Studio · Lower Parel", address: "Senapati Bapat Marg, Lower Parel, Mumbai 400013" },
  ],
  Delhi: [
    { label: "Home · Connaught Place", address: "Block B, Connaught Place, New Delhi 110001" },
    { label: "Office · Saket", address: "District Centre, Saket, New Delhi 110017" },
    { label: "Campus · Hauz Khas", address: "Aurobindo Marg, Hauz Khas, New Delhi 110016" },
  ],
  Hyderabad: [
    { label: "Home · Banjara Hills", address: "Road No 12, Banjara Hills, Hyderabad 500034" },
    { label: "Office · HITEC City", address: "Cyber Towers, Madhapur, Hyderabad 500081" },
    { label: "Campus · Gachibowli", address: "Financial District, Gachibowli, Hyderabad 500032" },
  ],
  Chennai: [
    { label: "Home · Nungambakkam", address: "Khader Nawaz Khan Road, Nungambakkam, Chennai 600006" },
    { label: "Office · Tidel Park", address: "Rajiv Gandhi Salai, Taramani, Chennai 600113" },
    { label: "Residence · Adyar", address: "1st Main Road, Gandhi Nagar, Adyar, Chennai 600020" },
  ],
  Pune: [
    { label: "Home · Koregaon Park", address: "Lane 7, Koregaon Park, Pune 411001" },
    { label: "Office · Hinjewadi", address: "Phase 2, Rajiv Gandhi Infotech Park, Pune 411057" },
    { label: "Residence · Baner", address: "High Street, Baner Road, Pune 411045" },
  ],
};

const MIND_CATEGORIES = [
  { label: "Biryani", cuisine: "Biryani", img: "/images/food/biryani.jpg" },
  { label: "South Indian", cuisine: "South Indian", img: "/images/food/dosa.jpg" },
  { label: "North Indian", cuisine: "North Indian", img: "/images/food/paneer-curry.jpg" },
  { label: "Chinese", cuisine: "Chinese", img: "/images/food/hakka-noodles.jpg" },
  { label: "Street Food", cuisine: "Street Food", img: "/images/food/pani-puri.jpg" },
  { label: "Desserts", cuisine: "Desserts", img: "/images/food/rasmalai.jpg" },
  { label: "Healthy", cuisine: "Healthy", img: "/images/food/salad-bowl.jpg" },
  { label: "Seafood", cuisine: "Seafood", img: "/images/food/prawn-curry.jpg" },
];

const SUPPORT_CATEGORIES = [
  "Where is my delivery partner?",
  "Modify delivery instructions",
  "Allergy / Safety escalation",
  "Missing / Wrong item",
  "Instant Refund / Cancel",
];

interface CatalogMenuDish {
  dish_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  delivery_eta_minutes: number;
  rating: number;
  image_url?: string;
  safe_for_cart?: boolean;
  block_reason?: string | null;
  nutrition?: {
    calories_kcal: number;
    protein_g: number;
    carbs_g?: number;
    fat_g?: number;
    fiber_g?: number;
    nutrition_tags?: string[];
  };
}

interface RestaurantReviewItem {
  id: string;
  user_name: string;
  rating: number;
  comment: string;
  tags?: string[];
  created_at: string;
}

interface CatalogRestaurantItem {
  restaurant_id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  is_open: boolean;
  open_hours: string;
  image_url?: string;
  delivery_eta_minutes: number;
  matching_dishes: CatalogMenuDish[];
}

type ActiveTab = "delivery" | "chat" | "orders" | "support";

export default function HomePage() {
  const [token, setToken] = useState<string | null>(null);
  const rotatingRef = useRef(false);
  const tokenRef = useRef<string | null>(null);
  if (!rotatingRef.current) {
    tokenRef.current = token;
  }

  const [user, setUser] = useState<UserProfile | null>(null);
  const [cart, setCart] = useState<CartData | null>(null);
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [usuals, setUsuals] = useState<UsualItem[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicketItem[]>([]);

  // Auth states
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState(process.env.NEXT_PUBLIC_HOSTED === "true" ? "" : "aarav@twiggy.in");
  const [password, setPassword] = useState(process.env.NEXT_PUBLIC_HOSTED === "true" ? "" : "twiggy123");
  const [regName, setRegName] = useState("Priya Nair");
  const [regCity, setRegCity] = useState("Bengaluru");
  const [regDiet, setRegDiet] = useState("veg");
  const [regBudget, setRegBudget] = useState(500);
  const [regAllergens, setRegAllergens] = useState<string[]>(["peanut"]);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Navigation & UI states
  const [activeTab, setActiveTab] = useState<ActiveTab>("delivery");
  const [selectedTrackOrderId, setSelectedTrackOrderId] = useState<string | null>(null);
  const [dismissedLiveStripOrderId, setDismissedLiveStripOrderId] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState("");
  const [previewInfo, setPreviewInfo] = useState<{
    confirmation_id: string;
    total_amount: number;
    requires_high_value_confirmation: boolean;
    cart_version?: number;
    policy_version?: string;
    expires_in_seconds?: number;
  } | null>(null);
  const [highValueStage, setHighValueStage] = useState<"IDLE" | "SECOND_STEP">("IDLE");
  const [budgetPrompt, setBudgetPrompt] = useState<{
    projectedTotal: number;
    overBy: number;
    activeBudget: number;
    message: string;
    alternatives: Array<{
      dish_id: string;
      name: string;
      restaurant_name: string;
      price: number;
      estimated_total: number;
    }>;
    retryAction: () => Promise<void>;
  } | null>(null);
  const [ambientContext, setAmbientContext] = useState<{
    mealPeriod: string;
    localTimeIst: string;
    mealPeriodSummary?: string;
    weather?: { available: boolean; condition?: string; tempC?: number };
  } | null>(null);
  const [prefMemory, setPrefMemory] = useState<{
    preferred_cuisines: string[];
    preferred_spice: string | null;
    dietary_notes: string | null;
  }>({ preferred_cuisines: [], preferred_spice: null, dietary_notes: null });
  const [uiNotice, setUiNotice] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [showProfileEditor, setShowProfileEditor] = useState(false);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [locBusy, setLocBusy] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const [headerAddressInput, setHeaderAddressInput] = useState("");
  const [showFloatingGenie, setShowFloatingGenie] = useState(false);
  const floatingChatEndRef = useRef<HTMLDivElement | null>(null);

  // Security, UX & AI Optimizer states
  const [sseConnected, setSseConnected] = useState(true);
  const [showBillSplit, setShowBillSplit] = useState(false);
  const [showMealPlanner, setShowMealPlanner] = useState(false);
  const [mealGuests, setMealGuests] = useState(3);
  const [mealBudget, setMealBudget] = useState(750);
  const [mealBudgetInput, setMealBudgetInput] = useState("750");
  const [mealCuisine, setMealCuisine] = useState("All");
  const [mealNutritionGoal, setMealNutritionGoal] = useState("balanced");
  const [mealBusy, setMealBusy] = useState(false);
  const [mealPlan, setMealPlan] = useState<{
    constraints?: {
      city?: string;
      guest_count?: number;
      max_budget?: number;
      effective_diet?: string;
    };
    best_plan: {
      restaurant_name: string;
      cuisine: string;
      delivery_eta_minutes: number;
      per_person_cost: number;
      remaining_budget: number;
      items: Array<{
        dish_id: string;
        name: string;
        quantity: number;
        line_total: number;
      }>;
      pricing: { subtotal: number; taxes: number; deliveryFee: number; totalAmount: number };
      nutrition_summary?: {
        total_calories_kcal: number;
        total_protein_g: number;
        total_fiber_g?: number;
        per_person_calories: number;
        per_person_protein_g: number;
      };
    } | null;
    closest_over_budget_plan?: {
      restaurant_name: string;
      cuisine?: string;
      delivery_eta_minutes?: number;
      over_budget_by: number;
      items: Array<{ dish_id: string; name: string; quantity: number; line_total: number }>;
      pricing: { subtotal?: number; taxes?: number; deliveryFee?: number; totalAmount: number };
      nutrition_summary?: {
        total_calories_kcal: number;
        total_protein_g: number;
        total_fiber_g?: number;
        per_person_calories: number;
        per_person_protein_g: number;
      };
    } | null;
    no_match_reason?: string | null;
    suggested_cuisines?: string[];
  } | null>(null);
  const [substitutesDrawer, setSubstitutesDrawer] = useState<{
    originalName: string;
    oldDishId: string;
    addedBy: string;
    items: Array<{
      dish_id: string;
      name: string;
      restaurant_name: string;
      price: number;
      delivery_eta_minutes: number;
      veg_type: string;
      reason: string;
    }>;
  } | null>(null);

  // Cart Delivery Address Selector, Instructions, Sustainability, Theme, Voice & Reviews state
  const [customAddress, setCustomAddress] = useState("");
  const [savingAddress, setSavingAddress] = useState(false);
  const [preferEv, setPreferEv] = useState(true);
  const [noCutlery, setNoCutlery] = useState(true);
  const [deliveryInstruction, setDeliveryInstruction] = useState("Leave at door");
  const [prefsBusy, setPrefsBusy] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [chatLang, setChatLang] = useState<"en" | "hi" | "te">("en");
  const chatLangRef = useRef(chatLang);
  chatLangRef.current = chatLang;
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceTranscribing, setVoiceTranscribing] = useState(false);
  const [voiceReplies, setVoiceReplies] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [voiceLevel, setVoiceLevel] = useState(0);
  const [voiceDialect, setVoiceDialect] = useState<"en-IN" | "en-US">("en-IN");
  const [voiceAutoSend, setVoiceAutoSend] = useState(true);
  const voiceAutoSendRef = useRef(true);
  voiceAutoSendRef.current = voiceAutoSend;
  const [conversationsList, setConversationsList] = useState<
    Array<{
      id: string;
      title: string;
      language: string;
      topic: string | null;
      messageCount: number;
      lastMessage: string;
      updatedAt: string;
    }>
  >([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const activeConversationIdRef = useRef<string | null>(null);
  activeConversationIdRef.current = activeConversationId;
  const [showHistoryList, setShowHistoryList] = useState(false);
  const [showEngDiagnostics, setShowEngDiagnostics] = useState(false);
  const [probingLlm, setProbingLlm] = useState(false);
  const [llmStatus, setLlmStatus] = useState<{
    configured: boolean;
    verified: boolean;
    healthState: "llm_active" | "key_configured_unverified" | "fallback_only";
    mode: "llm" | "fallback";
    providers: string[];
    activeModel: string | null;
    lastVerifiedModel: string | null;
    lastVerifiedAt: string | null;
    lastError: string | null;
    reason: string | null;
  } | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [expandedTraceIds, setExpandedTraceIds] = useState<Record<string, boolean>>({});
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const [audioDevices, setAudioDevices] = useState<Array<{ deviceId: string; label: string }>>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>("");
  const voiceRepliesRef = useRef(false);
  voiceRepliesRef.current = voiceReplies;
  const speechRef = useRef<{ stop: () => void; abort?: () => void } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const voiceTranscriptRef = useRef("");
  const voiceFinalTimerRef = useRef<number | null>(null);
  const voiceWatchdogRef = useRef<number | null>(null);
  const meterCleanupRef = useRef<(() => void) | null>(null);
  const peakRmsRef = useRef(0);
  const retriedDialectRef = useRef(false);
  const retriedNoMeterRef = useRef(false);
  const fallbackBusyRef = useRef(false);
  const [liveRiderProgress, setLiveRiderProgress] = useState<Record<string, number>>({});
  const [cartOpen, setCartOpen] = useState(false);

  useEffect(() => {
    if (!cartOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCartOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cartOpen]);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const loadSeqRef = useRef(0);

  // Support Team state
  const [supportOrderId, setSupportOrderId] = useState("");
  const [supportCategory, setSupportCategory] = useState(SUPPORT_CATEGORIES[0]);
  const [supportMessage, setSupportMessage] = useState("");
  const [supportBusy, setSupportBusy] = useState(false);

  // Storefront & filter states
  const [restQuery, setRestQuery] = useState("");
  const [restCuisine, setRestCuisine] = useState("All");
  const [restMaxPrice, setRestMaxPrice] = useState("");
  const [onlyFastEta, setOnlyFastEta] = useState(false);
  const [onlySpicy, setOnlySpicy] = useState(false);
  const [onlyHighProtein, setOnlyHighProtein] = useState(false);
  const [onlyLowCal, setOnlyLowCal] = useState(false);
  const [includeClosed, setIncludeClosed] = useState(true);
  const [restSort, setRestSort] = useState<"rating" | "eta" | "price_asc" | "price_desc">("rating");
  const [restaurants, setRestaurants] = useState<CatalogRestaurantItem[]>([]);
  const [restLoading, setRestLoading] = useState(false);
  const [expandedRestId, setExpandedRestId] = useState<string | null>(null);
  const [expandedMenu, setExpandedMenu] = useState<{
    restaurant: CatalogRestaurantItem;
    dishes: CatalogMenuDish[];
    filtered_unsafe_count: number;
  } | null>(null);
  const [expandedReviews, setExpandedReviews] = useState<{
    reviews: RestaurantReviewItem[];
    review_count: number;
    average_rating: number;
  } | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);

  const apiFetch = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const currentToken = tokenRef.current;
      const res = await fetch(`${API_URL}${path}`, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          ...(currentToken ? { Authorization: `Bearer ${currentToken}` } : {}),
          ...(init?.headers ?? {}),
        },
      });
      const json = (await res.json()) as T & {
        error?: string;
        message?: string;
        projected_total?: number;
        over_by?: number;
        active_budget?: number;
        safe_alternatives?: Array<{
          dish_id: string;
          name: string;
          restaurant_name: string;
          price: number;
          estimated_total: number;
        }>;
      };
      if (!res.ok) {
        const apiErr = new Error(json.message || `Request failed (${res.status})`) as Error & {
          code?: string;
          payload?: typeof json;
        };
        apiErr.code = json.error;
        apiErr.payload = json;
        throw apiErr;
      }
      return json;
    },
    []
  );

  const nextFetch = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const currentToken = tokenRef.current;
      const res = await fetch(path, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          ...(currentToken ? { Authorization: `Bearer ${currentToken}` } : {}),
          ...(init?.headers ?? {}),
        },
      });
      const json = (await res.json()) as T & {
        error?: string;
        message?: string;
        projected_total?: number;
        over_by?: number;
        active_budget?: number;
        safe_alternatives?: Array<{
          dish_id: string;
          name: string;
          restaurant_name: string;
          price: number;
          estimated_total: number;
        }>;
      };
      if (!res.ok) {
        const apiErr = new Error(json.message || `Request failed (${res.status})`) as Error & {
          code?: string;
          payload?: typeof json;
        };
        apiErr.code = json.error;
        apiErr.payload = json;
        throw apiErr;
      }
      return json;
    },
    []
  );

  const refreshAllState = useCallback(async () => {
    const startedToken = tokenRef.current;
    if (!startedToken) return;
    try {
      const [
        profileRes,
        cartRes,
        ordersRes,
        usualRes,
        supportRes,
        ctxRes,
      ] = await Promise.all([
        apiFetch<{ user: UserProfile }>("/api/profile"),
        apiFetch<CartData>("/api/cart"),
        apiFetch<{ orders: OrderData[] }>("/api/orders"),
        apiFetch<{
          usual_orders: UsualItem[];
          saved_preferences?: {
            preferred_cuisines?: string[];
            preferred_spice?: string | null;
            dietary_notes?: string | null;
          };
        }>("/api/preferences/memory"),
        apiFetch<{ tickets: SupportTicketItem[] }>("/api/support/tickets").catch(
          () => ({ tickets: [] })
        ),
        apiFetch<{
          mealPeriod: string;
          localTimeIst: string;
          mealPeriodSummary?: string;
          weather?: { available: boolean; condition?: string; tempC?: number };
        }>("/api/context").catch(() => null),
      ]);
      if (tokenRef.current !== startedToken) return;
      setUser(profileRes.user);
      setCustomAddress(profileRes.user.address);
      setHeaderAddressInput(profileRes.user.address);
      if (typeof profileRes.user.preferEvDelivery === "boolean") {
        setPreferEv(profileRes.user.preferEvDelivery);
      }
      if (typeof profileRes.user.noCutleryDefault === "boolean") {
        setNoCutlery(profileRes.user.noCutleryDefault);
      }
      if (profileRes.user.deliveryInstructions) {
        setDeliveryInstruction(profileRes.user.deliveryInstructions);
      }
      setCart(cartRes);
      setOrders(ordersRes.orders);
      setUsuals(usualRes.usual_orders);
      if (usualRes.saved_preferences) {
        setPrefMemory({
          preferred_cuisines: usualRes.saved_preferences.preferred_cuisines ?? [],
          preferred_spice: usualRes.saved_preferences.preferred_spice ?? null,
          dietary_notes: usualRes.saved_preferences.dietary_notes ?? null,
        });
      }
      if (ctxRes) setAmbientContext(ctxRes);
      setSupportTickets(supportRes.tickets);
      void Promise.all([
        nextFetch<typeof llmStatus>("/api/chat/status")
          .then((st) => {
            if (st) setLlmStatus(st);
          })
          .catch(() => undefined),
        nextFetch<{
          conversations: Array<{
            id: string;
            title: string;
            language: string;
            topic: string | null;
            messageCount: number;
            lastMessage: string;
            updatedAt: string;
          }>;
        }>("/api/conversations")
          .then((c) => {
            if (tokenRef.current === startedToken) {
              setConversationsList(c.conversations ?? []);
            }
          })
          .catch(() => undefined),
      ]);
    } catch {
      if (rotatingRef.current || tokenRef.current !== startedToken) return;
      localStorage.removeItem(TOKEN_KEY);
      setToken(null);
      setUser(null);
    }
  }, [apiFetch, nextFetch]);

  const loadRestaurants = useCallback(async () => {
    if (!tokenRef.current) return;
    const seq = ++loadSeqRef.current;
    setRestLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set("limit", "50");
      if (restQuery.trim()) qs.set("query", restQuery.trim());
      if (restCuisine && restCuisine !== "All") qs.set("cuisine", restCuisine);
      if (restMaxPrice.trim()) qs.set("max_price", restMaxPrice.trim());
      if (onlyFastEta) qs.set("max_eta_minutes", "30");
      if (onlySpicy) qs.set("spice_level", "hot");
      if (onlyHighProtein) qs.set("nutrition_goal", "high_protein");
      else if (onlyLowCal) qs.set("nutrition_goal", "low_calorie");
      if (includeClosed) qs.set("include_closed", "true");
      const res = await apiFetch<{ exact_matches: CatalogRestaurantItem[] }>(
        `/api/restaurants?${qs.toString()}`
      );
      if (seq === loadSeqRef.current) {
        setRestaurants(res.exact_matches ?? []);
      }
    } catch (err) {
      if (seq === loadSeqRef.current) {
        setUiNotice(
          err instanceof Error ? err.message : "Failed to load restaurants"
        );
      }
    } finally {
      if (seq === loadSeqRef.current) {
        setRestLoading(false);
      }
    }
  }, [
    apiFetch,
    restQuery,
    restCuisine,
    restMaxPrice,
    onlyFastEta,
    onlySpicy,
    onlyHighProtein,
    onlyLowCal,
    includeClosed,
  ]);

  useEffect(() => {
    const savedTheme = localStorage.getItem("twiggy_theme");
    const isDark = savedTheme === "dark";
    setDarkMode(isDark);
    document.documentElement.classList.toggle("dark", isDark);
    const saved = localStorage.getItem(TOKEN_KEY);
    if (saved) {
      tokenRef.current = saved;
      setToken(saved);
      void refreshAllState();
    }
  }, [refreshAllState]);

  const userAllergensKey = user?.allergens.join(",") ?? "";
  useEffect(() => {
    if (token && activeTab === "delivery") {
      const timer = setTimeout(() => {
        void loadRestaurants();
      }, 180);
      return () => clearTimeout(timer);
    }
  }, [
    token,
    activeTab,
    loadRestaurants,
    user?.city,
    user?.diet,
    userAllergensKey,
  ]);

  const sortedRestaurants = useMemo(() => {
    const copy = [...restaurants];
    const minDishPrice = (r: CatalogRestaurantItem) =>
      r.matching_dishes.length > 0
        ? Math.min(...r.matching_dishes.map((d) => d.price))
        : 9999;
    if (restSort === "eta") {
      copy.sort((a, b) => a.delivery_eta_minutes - b.delivery_eta_minutes);
    } else if (restSort === "price_asc") {
      copy.sort((a, b) => minDishPrice(a) - minDishPrice(b));
    } else if (restSort === "price_desc") {
      copy.sort((a, b) => minDishPrice(b) - minDishPrice(a));
    } else {
      copy.sort((a, b) => b.rating - a.rating);
    }
    return copy;
  }, [restaurants, restSort]);

  const activeInFlightOrder = useMemo(
    () =>
      orders.find(
        (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"
      ) ?? null,
    [orders]
  );

  const spotlightOrder = useMemo(
    () =>
      orders.find((o) => o.order_id === selectedTrackOrderId) ??
      activeInFlightOrder ??
      orders[0] ??
      null,
    [orders, selectedTrackOrderId, activeInFlightOrder]
  );

  // SSE subscription (G3)
  useEffect(() => {
    if (!token) return;
    const es = new EventSource(
      `${API_URL}/api/events?token=${encodeURIComponent(token)}`
    );
    es.onopen = () => {
      setSseConnected(true);
    };
    es.onerror = () => {
      setSseConnected(false);
    };
    es.onmessage = (evt) => {
      if (rotatingRef.current) return;
      setSseConnected(true);
      try {
        const parsed = JSON.parse(evt.data) as {
          type: string;
          data: Record<string, unknown>;
        };
        if (parsed.type === "CART_UPDATED") {
          setCart(parsed.data as unknown as CartData);
          setPreviewInfo(null);
        } else if (parsed.type === "RIDER_LOCATION_UPDATED") {
          const oid = String(parsed.data.orderId ?? "");
          const pct = Number(parsed.data.progressPct ?? 0);
          if (oid && pct > 0) {
            setLiveRiderProgress((prev) => ({ ...prev, [oid]: pct }));
          }
        } else if (parsed.type === "GROUP_JOINED") {
          setUiNotice(
            `${String(parsed.data.guestName)} joined the group order (${String(
              parsed.data.effectiveDiet
            )}).`
          );
          void refreshAllState();
        } else if (parsed.type === "GROUP_CONFLICT_DETECTED") {
          setUiNotice(
            `Safety conflict detected after ${String(
              parsed.data.guestName
            )} joined! Checkout locked until conflicting items are removed.`
          );
          setCartOpen(true);
          void refreshAllState();
        } else if (
          parsed.type === "ORDER_STATUS_CHANGED" ||
          parsed.type === "GUARDRAIL_TRIGGERED"
        ) {
          void refreshAllState();
        }
      } catch {
        // ignore ping
      }
    };
    return () => {
      es.close();
    };
  }, [token, refreshAllState]);

  const chatTransport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        headers: () => ({
          ...(tokenRef.current ? { Authorization: `Bearer ${tokenRef.current}` } : {}),
          "X-Chat-Lang": chatLangRef.current,
          ...(activeConversationIdRef.current
            ? { "X-Conversation-Id": activeConversationIdRef.current }
            : {}),
        }),
      }),
    []
  );

  const unlockSpeechSynthesis = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      window.speechSynthesis.resume();
      const prime = new SpeechSynthesisUtterance("");
      prime.volume = 0;
      window.speechSynthesis.speak(prime);
    } catch {
      // Ignore in restricted environments
    }
  }, []);

  const speakAssistantReply = useCallback((rawText: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const activeLang = chatLangRef.current;
    const hasTeluguScript = /[\u0C00-\u0C7F]/.test(rawText);
    const hasDevanagari = /[\u0900-\u097F]/.test(rawText);
    const effectiveVoiceLang: "en" | "hi" | "te" =
      activeLang === "te" || hasTeluguScript
        ? "te"
        : activeLang === "hi" || hasDevanagari
          ? "hi"
          : "en";

    const rupeeWord =
      effectiveVoiceLang === "te" ? " రూపాయలు" : effectiveVoiceLang === "hi" ? " रुपये" : " rupees";
    const minuteWord =
      effectiveVoiceLang === "te" ? " నిమిషాలు" : effectiveVoiceLang === "hi" ? " मिनट" : " minutes";
    const ratingWord =
      effectiveVoiceLang === "te" ? "రేటింగ్ " : effectiveVoiceLang === "hi" ? "रेटिंग " : "rated ";

    const clean = rawText
      .replace(/\[TG_COMPARE\][\s\S]*?\[\/TG_COMPARE\]/g, "")
      .replace(/\[TG_MEAL_PLAN\][\s\S]*?\[\/TG_MEAL_PLAN\]/g, "")
      .replace(/\s*·\s*ID\s*`?[A-Z0-9_]+`?/gi, "")
      .replace(/\bcnf_[a-z0-9]+\b/gi, "")
      .replace(/₹\s*(\d[\d,]*)/g, `$1${rupeeWord}`)
      .replace(/\b(\d+)\s*m\b/g, `$1${minuteWord}`)
      .replace(/★\s*/g, ratingWord)
      .replace(/[*_`#>]/g, "")
      .replace(/\s*·\s*/g, ", ")
      .replace(/\n+/g, ". ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 900);
    if (!clean) return;
    try {
      window.speechSynthesis.cancel();
      window.speechSynthesis.resume();

      const targetLang =
        effectiveVoiceLang === "hi"
          ? "hi-IN"
          : effectiveVoiceLang === "te"
            ? "te-IN"
            : "en-IN";
      const voices = window.speechSynthesis.getVoices?.() ?? [];
      // Strictly match the active language; NEVER override a Telugu/Hindi utterance with an English voice!
      const preferredVoice =
        voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(effectiveVoiceLang)) ||
        (effectiveVoiceLang === "en"
          ? voices.find((v) => /^en[-_](IN|GB|US)/i.test(v.lang)) ||
            voices.find((v) => /^en/i.test(v.lang)) ||
            null
          : null);

      const rawSegments = clean.split(/(?<=[.!?।\n])\s+/).filter(Boolean);
      const chunks: string[] = [];
      for (const seg of rawSegments) {
        if (seg.length <= 145) {
          chunks.push(seg);
        } else {
          const words = seg.split(" ");
          let buf = "";
          for (const w of words) {
            if ((buf ? `${buf} ${w}` : w).length > 145) {
              if (buf) chunks.push(buf);
              buf = w;
            } else {
              buf = buf ? `${buf} ${w}` : w;
            }
          }
          if (buf) chunks.push(buf);
        }
      }

      const speakQueue = (idx: number) => {
        if (idx >= chunks.length || !voiceRepliesRef.current) return;
        const utter = new SpeechSynthesisUtterance(chunks[idx]);
        utter.lang = preferredVoice?.lang || targetLang;
        if (preferredVoice) utter.voice = preferredVoice;
        utter.rate = effectiveVoiceLang === "te" ? 0.98 : 1.02;
        utter.onend = () => speakQueue(idx + 1);
        utter.onerror = () => {
          /* stop cleanly */
        };
        window.speechSynthesis.speak(utter);
      };
      speakQueue(0);
    } catch {
      // Ignore TTS blocks in headless environments
    }
  }, []);

  const { messages, sendMessage, status, error, setMessages, stop, regenerate } = useChat({
    transport: chatTransport,
    onFinish: ({ message }) => {
      void refreshAllState();
      if (voiceRepliesRef.current && message) {
        const txt = message.parts
          .filter((p): p is { type: "text"; text: string } => p.type === "text")
          .map((p) => p.text)
          .join(" ");
        speakAssistantReply(txt);
      }
    },
  });

  const isChatBusy = status === "submitted" || status === "streaming";

  useEffect(() => {
    if (activeTab === "chat") {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages, isChatBusy, activeTab]);

  async function handleLoginOrRegister(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const endpoint =
        authMode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        authMode === "login"
          ? { email, password }
          : {
              email,
              password,
              name: regName,
              city: regCity,
              diet: regDiet,
              allergens: regAllergens,
              budget: Number(regBudget) || 500,
            };
      const res = await fetch(`${API_URL}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        token?: string;
        user?: UserProfile;
        message?: string;
      };
      if (!res.ok || !data.token) {
        throw new Error(data.message || "Authentication failed");
      }
      localStorage.setItem(TOKEN_KEY, data.token);
      tokenRef.current = data.token;
      setToken(data.token);
      activeConversationIdRef.current = null;
      setActiveConversationId(null);
      setConversationsList([]);
      setShowHistoryList(false);
      setMessages([]);
      await refreshAllState();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Auth failed");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleJudgePersona(
    persona: {
      name: string;
      city: string;
      diet: string;
      allergens: string[];
      budget: number;
    },
    targetTab: ActiveTab = "delivery",
    cuisineFilter = "All"
  ) {
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await fetch(`${API_URL}/api/eval/token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(persona),
      });
      const data = (await res.json()) as { token?: string; message?: string };
      if (!res.ok || !data.token) {
        throw new Error(data.message || "Failed to mint eval persona token");
      }
      localStorage.setItem(TOKEN_KEY, data.token);
      tokenRef.current = data.token;
      setToken(data.token);
      activeConversationIdRef.current = null;
      setActiveConversationId(null);
      setConversationsList([]);
      setShowHistoryList(false);
      setMessages([]);
      setPreviewInfo(null);
      setRestCuisine(cuisineFilter);
      setActiveTab(targetTab);
      await refreshAllState();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Failed to start demo");
    } finally {
      setAuthBusy(false);
    }
  }

  useEffect(() => {
    if (showFloatingGenie) {
      floatingChatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [showFloatingGenie, messages.length]);

  function handleLogout() {
    localStorage.removeItem(TOKEN_KEY);
    tokenRef.current = null;
    setToken(null);
    setUser(null);
    setCart(null);
    setOrders([]);
    setSelectedTrackOrderId(null);
    setDismissedLiveStripOrderId(null);
    setSupportTickets([]);
    activeConversationIdRef.current = null;
    setActiveConversationId(null);
    setConversationsList([]);
    setShowHistoryList(false);
    setMessages([]);
    setPreviewInfo(null);
    setExpandedRestId(null);
    setExpandedMenu(null);
    setShowLocationPicker(false);
    setShowFloatingGenie(false);
    setCartOpen(false);
  }

  function handleGoHome() {
    setActiveTab("delivery");
    setExpandedRestId(null);
    setExpandedMenu(null);
    setExpandedReviews(null);
    setShowLocationPicker(false);
    setShowProfileEditor(false);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  async function handleUpdateLocation(opts: {
    city?: string;
    address?: string;
    lat?: number;
    lng?: number;
  }) {
    setLocBusy(true);
    setLocError(null);
    try {
      await apiFetch("/api/profile", {
        method: "PATCH",
        body: JSON.stringify(opts),
      });
      setPreviewInfo(null);
      await refreshAllState();
      setShowLocationPicker(false);
      setUiNotice(
        `Location updated${opts.city ? ` to ${opts.city}` : ""}${
          opts.address ? `: ${opts.address}` : ""
        }`
      );
    } catch (err) {
      setLocError(err instanceof Error ? err.message : "Failed to update location");
    } finally {
      setLocBusy(false);
    }
  }

  function handleDetectLiveLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocError("Live GPS is not supported in this browser. Pick a city below.");
      return;
    }
    setLocBusy(true);
    setLocError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const nearestCity = findNearestSupportedCity(lat, lng);
        const gpsAddress = `Live GPS (${lat.toFixed(4)}, ${lng.toFixed(4)}), ${nearestCity}`;
        void handleUpdateLocation({
          city: nearestCity,
          address: gpsAddress,
          lat,
          lng,
        });
      },
      () => {
        setLocBusy(false);
        setLocError(
          "Could not access live GPS (permission blocked or unavailable). Choose your city or enter an address below."
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  function computeDynamicChips(
    msgs: typeof messages,
    lang: "en" | "hi" | "te",
    ordersCount: number,
    floating = false
  ): string[] {
    if (msgs.length === 0) {
      if (lang === "hi") {
        const base = [
          "Hey Genie, kaise ho?",
          "Kuch spicy veg 300 ke andar",
          "3 logon ke liye 750 mein dinner plan karo",
          ...(ordersCount > 0 ? ["Mera delivery partner kahan hai?"] : []),
        ];
        return floating ? base.slice(0, 3) : base;
      }
      if (lang === "te") {
        const base = [
          "Hi Genie!",
          "4 mandi ki 900 lo biryani plan chey",
          "250 lopala spicy lunch chupinchu",
          ...(ordersCount > 0 ? ["Rider ekkada undi?"] : []),
        ];
        return floating ? base.slice(0, 3) : base;
      }
      const base = [
        "Hi Genie!",
        "Suggest best biryani budget friendly",
        "High protein dinner under ₹400",
        "Plan a dinner for 3 under ₹750",
        ...(ordersCount > 0 ? ["Where is my delivery partner?"] : []),
      ];
      return floating ? base.slice(0, 3) : base;
    }

    const lastAssistant = [...msgs].reverse().find((m) => m.role === "assistant");
    if (!lastAssistant) {
      return lang === "hi"
        ? ["Kuch tasty suggest karo", "Compare options"]
        : lang === "te"
          ? ["Biryani options chupinchu", "Compare chey"]
          : ["Suggest something tasty", "View my cart"];
    }

    const toolNames = lastAssistant.parts
      .filter(isToolUIPart)
      .map((part) => getToolOrDynamicToolName(part));
    const toolSet = new Set(toolNames);

    const hasSuccessOrder = lastAssistant.parts.filter(isToolUIPart).some((part) => {
      const name = getToolOrDynamicToolName(part);
      const out = ("output" in part ? part.output : null) as { isError?: boolean } | null;
      return name === "place_order" && !out?.isError;
    });

    if (hasSuccessOrder) {
      const chips =
        lang === "hi"
          ? ["Mera order track karo", "Order details dikhao", "Support team se baat karo"]
          : lang === "te"
            ? ["Na order track chey", "Order details chupinchu", "Support kavali"]
            : ["Track my order", "View order details", "What happens if I cancel?", "Contact support"];
      return floating ? chips.slice(0, 3) : chips;
    }

    if (toolSet.has("preview_order")) {
      const chips =
        lang === "hi"
          ? ["Haan, order confirm karo", "Do kar do", "Bill 60-40 split karo", "Cart dikhao"]
          : lang === "te"
            ? ["Avunu, order confirm chey", "Rendu chey", "Bill 60-40 split chey"]
            : ["Yes, confirm my order", "Make it two", "Split bill 60-40", "View my cart"];
      return floating ? chips.slice(0, 3) : chips;
    }

    if (
      toolSet.has("search_restaurants") ||
      toolSet.has("search_dishes") ||
      toolSet.has("compare_options") ||
      toolSet.has("optimize_meal")
    ) {
      const chips =
        lang === "hi"
          ? ["Inhe compare karo", "Sabse sasta kaunsa hai?", "Sabse jaldi kaunsa aayega?", "Pehla wala add karo"]
          : lang === "te"
            ? ["Veetini compare chey", "Chauka options chupinchu", "Fastest edhi?", "First di add chey"]
            : ["Compare these", "Show cheaper options", "Which arrives fastest?", "Add the first one", "Make it less spicy"];
      return floating ? chips.slice(0, 3) : chips;
    }

    const chips =
      lang === "hi"
        ? ["Kuch comforting suggest karo", "Meri food preferences kya hain?", "North Indian options dikhao"]
        : lang === "te"
          ? ["Koncham light food suggest chey", "Na food preferences enti?", "Biryani options chupinchu"]
          : ["Suggest something comforting", "What do you know about my preferences?", "Explore South Indian food"];
    return floating ? chips.slice(0, 3) : chips;
  }

  async function handleNewChat() {
    if (isChatBusy) stop();
    if (tokenRef.current) {
      try {
        const res = await nextFetch<{ conversation: { id: string } }>("/api/conversations", {
          method: "POST",
          body: JSON.stringify({ title: "New Conversation", language: chatLangRef.current }),
        });
        activeConversationIdRef.current = res.conversation.id;
        setActiveConversationId(res.conversation.id);
        void refreshAllState();
      } catch {
        activeConversationIdRef.current = null;
        setActiveConversationId(null);
      }
    } else {
      activeConversationIdRef.current = null;
      setActiveConversationId(null);
    }
    setMessages([]);
    setShowHistoryList(false);
  }

  async function handleSelectConversation(convId: string) {
    if (!tokenRef.current) return;
    if (isChatBusy) stop();
    try {
      const res = await nextFetch<{
        conversation: {
          id: string;
          language: "en" | "hi" | "te";
          messages: Array<{ id: string; role: "user" | "assistant"; text: string; parts?: unknown }>;
        };
      }>(`/api/conversations/${encodeURIComponent(convId)}`);
      activeConversationIdRef.current = res.conversation.id;
      setActiveConversationId(res.conversation.id);
      if (res.conversation.language === "en" || res.conversation.language === "hi" || res.conversation.language === "te") {
        setChatLang(res.conversation.language);
      }
      setMessages(
        res.conversation.messages.map((m) => ({
          id: m.id,
          role: m.role,
          parts: (Array.isArray(m.parts) && m.parts.length > 0
            ? m.parts.map((p) => {
                if (
                  p &&
                  typeof p === "object" &&
                  "type" in p &&
                  (p as { type: unknown }).type === "tool-invocation"
                ) {
                  return {
                    ...(p as Record<string, unknown>),
                    type: "dynamic-tool",
                    state: "output-available",
                  };
                }
                return p;
              })
            : [{ type: "text", text: m.text }]) as typeof messages[number]["parts"],
        }))
      );
      setShowHistoryList(false);
    } catch (err) {
      setUiNotice(err instanceof Error ? err.message : "Could not load conversation");
    }
  }

  async function handleDeleteConversation(convId: string) {
    if (!tokenRef.current) return;
    try {
      await nextFetch(`/api/conversations/${encodeURIComponent(convId)}`, {
        method: "DELETE",
      });
      setConversationsList((prev) => prev.filter((c) => c.id !== convId));
      if (activeConversationIdRef.current === convId) {
        activeConversationIdRef.current = null;
        setActiveConversationId(null);
        setMessages([]);
      }
    } catch {
      // ignore
    }
  }

  function handleCopyMessage(msgId: string, textToCopy: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(textToCopy);
      setCopiedMsgId(msgId);
      window.setTimeout(() => {
        setCopiedMsgId((curr) => (curr === msgId ? null : curr));
      }, 1600);
    }
  }

  async function handleRunLlmProbe() {
    setProbingLlm(true);
    try {
      const st = await nextFetch<typeof llmStatus>("/api/chat/status", {
        method: "POST",
      });
      setLlmStatus(st);
    } catch (err) {
      setUiNotice(err instanceof Error ? err.message : "Engine status probe failed");
    } finally {
      setProbingLlm(false);
    }
  }

  async function handleSendPrompt(text: string, keepCurrentTab = false) {
    const trimmed = text.trim();
    if (!trimmed || isChatBusy) return;
    if (!keepCurrentTab) {
      setActiveTab("chat");
    }
    if (!activeConversationIdRef.current && tokenRef.current) {
      try {
        const res = await nextFetch<{ conversation: { id: string } }>("/api/conversations", {
          method: "POST",
          body: JSON.stringify({
            title: trimmed.slice(0, 60),
            language: chatLangRef.current,
          }),
        });
        activeConversationIdRef.current = res.conversation.id;
        setActiveConversationId(res.conversation.id);
      } catch {
        // Server will auto-create conversation if needed
      }
    }
    setChatInput("");
    await sendMessage({ text: trimmed });
  }
  const handleSendPromptRef = useRef(handleSendPrompt);
  handleSendPromptRef.current = handleSendPrompt;

  function toggleDarkMode() {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      localStorage.setItem("twiggy_theme", next ? "dark" : "light");
      return next;
    });
  }

  function clearVoiceTimersAndMeter() {
    if (voiceFinalTimerRef.current !== null) {
      window.clearTimeout(voiceFinalTimerRef.current);
      voiceFinalTimerRef.current = null;
    }
    if (voiceWatchdogRef.current !== null) {
      window.clearTimeout(voiceWatchdogRef.current);
      voiceWatchdogRef.current = null;
    }
    if (meterCleanupRef.current) {
      meterCleanupRef.current();
      meterCleanupRef.current = null;
    }
    setVoiceLevel(0);
  }

  async function startMicLevelMonitor(
    micId?: string
  ): Promise<{ activeLabel: string; permissionError?: string }> {
    peakRmsRef.current = 0;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      return { activeLabel: "" };
    }
    try {
      const audioConstraints: MediaTrackConstraints = micId
        ? { deviceId: { exact: micId }, echoCancellation: true, noiseSuppression: true }
        : { echoCancellation: true, noiseSuppression: true };
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      const activeTrack = stream.getAudioTracks()[0];
      const activeLabel = activeTrack?.label || "Default Microphone";

      try {
        const devs = await navigator.mediaDevices.enumerateDevices();
        const inputs = devs
          .filter((d) => d.kind === "audioinput" && d.deviceId)
          .map((d, idx) => ({
            deviceId: d.deviceId,
            label: d.label || `Microphone ${idx + 1}`,
          }));
        if (inputs.length > 0) {
          setAudioDevices(inputs);
          if (!selectedMicId && activeTrack?.getSettings?.().deviceId) {
            setSelectedMicId(String(activeTrack.getSettings().deviceId));
          }
        }
      } catch {
        // Ignore device enumeration errors
      }

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      let ctx: AudioContext | null = null;
      let timer: number | null = null;

      if (AudioCtx) {
        ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        const data = new Uint8Array(analyser.fftSize);

        timer = window.setInterval(() => {
          analyser.getByteTimeDomainData(data);
          let sumSq = 0;
          for (let i = 0; i < data.length; i++) {
            const norm = (data[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / data.length);
          if (rms > peakRmsRef.current) {
            peakRmsRef.current = rms;
          }
          setVoiceLevel(Math.min(100, Math.round(rms * 350)));
        }, 100);
      }

      meterCleanupRef.current = () => {
        if (timer !== null) window.clearInterval(timer);
        try {
          stream.getTracks().forEach((t) => t.stop());
        } catch {
          // ignore
        }
        if (ctx) {
          void ctx.close().catch(() => undefined);
        }
      };

      return { activeLabel };
    } catch (err) {
      const errName = err instanceof Error ? err.name : "";
      if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
        return {
          activeLabel: "",
          permissionError:
            "Microphone permission was blocked. Click the lock icon in your browser address bar, allow Microphone, and try again.",
        };
      }
      if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
        return {
          activeLabel: "",
          permissionError:
            "No microphone device detected on this machine — connect or unmute a microphone in Windows Sound settings.",
        };
      }
      return { activeLabel: "" };
    }
  }

  async function startAudioRecorder(fromFloating = false) {
    if (fallbackBusyRef.current) return;
    fallbackBusyRef.current = true;
    try {
      try {
        const capRes = await fetch("/api/voice/transcribe");
        if (capRes.ok) {
          const cap = (await capRes.json()) as { serverTranscriptionAvailable?: boolean };
          if (!cap.serverTranscriptionAvailable) {
            const msg =
              "Your microphone is reachable, but live browser speech-to-text could not connect to speech servers right now. Try switching Voice Dialect (en-US / en-IN) or check Chrome's online speech permission.";
            setVoiceListening(false);
            setVoiceStatus(msg);
            setUiNotice(msg);
            return;
          }
        }
      } catch {
        // Proceed to MediaRecorder attempt if readiness check itself fails transiently
      }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      const msg =
        "Voice recording is unavailable in this browser context. Type your command below in English, Hinglish, or Telugu!";
      setVoiceListening(false);
      setVoiceStatus(msg);
      setUiNotice(msg);
      return;
    }

    try {
      const audioConstraints: MediaTrackConstraints = selectedMicId
        ? { deviceId: { exact: selectedMicId }, echoCancellation: true, noiseSuppression: true }
        : { echoCancellation: true, noiseSuppression: true };
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      const preferredMime =
        ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find(
          (mime) =>
            typeof MediaRecorder.isTypeSupported === "function" &&
            MediaRecorder.isTypeSupported(mime)
        ) || "";

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      voiceRepliesRef.current = true;
      setVoiceReplies(true);
      setVoiceListening(true);
      setVoiceStatus("Recording voice... Speak your order clearly, then tap Mic to send.");

      const safetyTimer = window.setTimeout(() => {
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
      }, 25000);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onerror = () => {
        window.clearTimeout(safetyTimer);
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;
        setVoiceListening(false);
        const msg = "Microphone recording interrupted — please try again or type your prompt.";
        setVoiceStatus(msg);
        setUiNotice(msg);
      };

      recorder.onstop = async () => {
        window.clearTimeout(safetyTimer);
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;
        setVoiceListening(false);

        const mimeType = recorder.mimeType || preferredMime || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        audioChunksRef.current = [];

        if (blob.size < 100) {
          const msg = "No audio captured — speak clearly before tapping stop.";
          setVoiceStatus(msg);
          setUiNotice(msg);
          return;
        }

        // Reject completely silent captures before transcribing
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            const buf = await ctx.decodeAudioData(await blob.arrayBuffer()).catch(() => null);
            void ctx.close().catch(() => undefined);
            if (buf && buf.numberOfChannels > 0) {
              const samples = buf.getChannelData(0);
              let peak = 0;
              for (let i = 0; i < samples.length; i += 8) {
                const abs = Math.abs(samples[i]);
                if (abs > peak) peak = abs;
              }
              if (peak < 0.0015) {
                const msg =
                  "No audible speech detected on your microphone (0% signal) — check mic mute/input device and try again.";
                setVoiceStatus(msg);
                setUiNotice(msg);
                return;
              }
            }
          }
        } catch {
          // Ignore browser decode quirks and let backend transcription decide
        }

        setVoiceTranscribing(true);
        setVoiceStatus("Translating your voice command to text...");
        try {
          const form = new FormData();
          const ext = mimeType.includes("mp4")
            ? "m4a"
            : mimeType.includes("ogg")
              ? "ogg"
              : mimeType.includes("wav")
                ? "wav"
                : "webm";
          form.append("audio", blob, `voice-order.${ext}`);
          form.append("lang", chatLang);

          const res = await fetch("/api/voice/transcribe", {
            method: "POST",
            headers: tokenRef.current
              ? { Authorization: `Bearer ${tokenRef.current}` }
              : undefined,
            body: form,
          });
          const data = (await res.json().catch(() => ({}))) as {
            transcript?: string;
            message?: string;
          };

          if (!res.ok || !data.transcript?.trim()) {
            const msg =
              data.message ||
              "Could not transcribe speech clearly — please try speaking again or type your order.";
            setVoiceStatus(msg);
            setUiNotice(msg);
            return;
          }

          const transcript = data.transcript.trim();
          setChatInput(transcript);
          if (voiceAutoSendRef.current) {
            setVoiceStatus(`Heard: "${transcript}"`);
            void handleSendPromptRef.current(transcript, fromFloating);
          } else {
            setVoiceStatus(`Ready to edit & send: "${transcript}"`);
            chatInputRef.current?.focus();
          }
        } catch {
          const msg = "Voice transcription failed temporarily — please type your prompt.";
          setVoiceStatus(msg);
          setUiNotice(msg);
        } finally {
          setVoiceTranscribing(false);
        }
      };

      recorder.start(250);
    } catch (err) {
      setVoiceListening(false);
      const errName = err instanceof Error ? err.name : "";
      const msg =
        errName === "NotAllowedError" || errName === "PermissionDeniedError"
          ? "Microphone permission was blocked. Allow microphone access in your browser address bar and try again."
          : errName === "NotFoundError" || errName === "DevicesNotFoundError"
            ? "No microphone hardware detected on this machine — connect a mic or type your command below."
            : "Could not access microphone audio — please type your prompt.";
      setVoiceStatus(msg);
      setUiNotice(msg);
    }
    } finally {
      fallbackBusyRef.current = false;
    }
  }

  async function handleToggleVoice(
    fromFloating = false,
    opts?: { overrideDialect?: "en-IN" | "en-US"; skipMeter?: boolean }
  ) {
    if (voiceTranscribing) {
      setVoiceStatus("Still translating your previous voice clip...");
      return;
    }

    unlockSpeechSynthesis();
    voiceRepliesRef.current = true;
    setVoiceReplies(true);

    // Stop button when already listening (flush any interim transcript on Stop!)
    if (voiceListening && !opts?.overrideDialect && !opts?.skipMeter) {
      if (mediaRecorderRef.current) {
        if (mediaRecorderRef.current.state !== "inactive") {
          mediaRecorderRef.current.stop();
        }
        setVoiceListening(false);
        clearVoiceTimersAndMeter();
        return;
      }
      if (speechRef.current) {
        speechRef.current.stop();
        return;
      }
      setVoiceListening(false);
      clearVoiceTimersAndMeter();
      return;
    }

    if (!opts?.overrideDialect && !opts?.skipMeter) {
      retriedDialectRef.current = false;
      retriedNoMeterRef.current = false;
    }
    setVoiceStatus(null);
    voiceTranscriptRef.current = "";
    clearVoiceTimersAndMeter();

    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        maxAlternatives: number;
        onaudiostart: (() => void) | null;
        onsoundstart: (() => void) | null;
        onspeechstart: (() => void) | null;
        onspeechend: (() => void) | null;
        onnomatch: (() => void) | null;
        onresult: ((e: {
          results: ArrayLike<{
            isFinal?: boolean;
            0: { transcript: string };
          }>;
        }) => void) | null;
        onerror: ((e: { error?: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
        abort?: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        maxAlternatives: number;
        onaudiostart: (() => void) | null;
        onsoundstart: (() => void) | null;
        onspeechstart: (() => void) | null;
        onspeechend: (() => void) | null;
        onnomatch: (() => void) | null;
        onresult: ((e: {
          results: ArrayLike<{
            isFinal?: boolean;
            0: { transcript: string };
          }>;
        }) => void) | null;
        onerror: ((e: { error?: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
        abort?: () => void;
      };
    };

    let activeMicLabel = "";
    if (!opts?.skipMeter) {
      const micInfo = await startMicLevelMonitor(selectedMicId || undefined);
      if (micInfo.permissionError) {
        setVoiceListening(false);
        setVoiceStatus(micInfo.permissionError);
        setUiNotice(micInfo.permissionError);
        return;
      }
      activeMicLabel = micInfo.activeLabel;
    }

    const Recognition = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Recognition) {
      clearVoiceTimersAndMeter();
      void startAudioRecorder(fromFloating);
      return;
    }

    try {
      const recognition = new Recognition();
      const chosenDialect = opts?.overrideDialect ?? voiceDialect;
      recognition.lang =
        chatLang === "hi" ? "hi-IN" : chatLang === "te" ? "te-IN" : chosenDialect;
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 3;

      let submitted = false;
      let switchingToFallback = false;
      let heardSpeechEvent = false;
      let audioStartedEvent = false;

      const submitTranscript = (rawText: string) => {
        const clean = rawText.trim();
        if (!clean || submitted) return;
        submitted = true;
        speechRef.current = null;
        setVoiceListening(false);
        clearVoiceTimersAndMeter();
        setChatInput(clean);
        if (voiceAutoSendRef.current) {
          setVoiceStatus(`Heard: "${clean}"`);
          void handleSendPromptRef.current(clean, fromFloating);
        } else {
          setVoiceStatus(`Ready to edit & send: "${clean}"`);
          chatInputRef.current?.focus();
        }
      };

      recognition.onaudiostart = () => {
        audioStartedEvent = true;
        setVoiceStatus(
          `Mic live (${recognition.lang}${activeMicLabel ? ` · ${activeMicLabel}` : ""}) — speak now...`
        );
      };

      recognition.onsoundstart = () => {
        heardSpeechEvent = true;
        setVoiceStatus(`Sound detected (${recognition.lang}) — keep speaking...`);
      };

      recognition.onspeechstart = () => {
        heardSpeechEvent = true;
        setVoiceStatus("Hearing speech — translating to text...");
      };

      recognition.onspeechend = () => {
        if (!submitted && voiceTranscriptRef.current.trim()) {
          setVoiceStatus(`Finishing: "${voiceTranscriptRef.current.trim()}"...`);
        }
      };

      recognition.onnomatch = () => {
        if (switchingToFallback || submitted) return;
        if (chatLang === "en" && recognition.lang === "en-IN" && !retriedDialectRef.current) {
          retriedDialectRef.current = true;
          switchingToFallback = true;
          setVoiceDialect("en-US");
          setVoiceStatus("Retrying voice recognition in en-US...");
          try {
            recognition.abort?.();
          } catch {
            // ignore
          }
          clearVoiceTimersAndMeter();
          void handleToggleVoice(fromFloating, {
            overrideDialect: "en-US",
            skipMeter: opts?.skipMeter,
          });
        }
      };

      recognition.onresult = (event) => {
        heardSpeechEvent = true;
        if (voiceWatchdogRef.current !== null) {
          window.clearTimeout(voiceWatchdogRef.current);
          voiceWatchdogRef.current = null;
        }
        const resCount = event.results?.length ?? 0;
        let combined = "";
        let hasFinal = false;
        for (let i = 0; i < resCount; i++) {
          const r = event.results[i];
          if (r?.[0]?.transcript) {
            combined += `${r[0].transcript} `;
          }
          if (r?.isFinal) {
            hasFinal = true;
          }
        }
        const transcript = combined.trim();
        if (transcript) {
          voiceTranscriptRef.current = transcript;
          setChatInput(transcript);
          setVoiceStatus(`Translating: "${transcript}"...`);
        }

        if (voiceFinalTimerRef.current !== null) {
          window.clearTimeout(voiceFinalTimerRef.current);
          voiceFinalTimerRef.current = null;
        }

        if (hasFinal && transcript) {
          submitTranscript(transcript);
        } else if (transcript) {
          // If Chrome pauses on an interim caption without setting isFinal, auto-send after 1.5s
          voiceFinalTimerRef.current = window.setTimeout(() => {
            if (!submitted && voiceTranscriptRef.current.trim()) {
              try {
                recognition.stop();
              } catch {
                submitTranscript(voiceTranscriptRef.current);
              }
            }
          }, 1500);
        }
      };

      recognition.onerror = (event) => {
        if (switchingToFallback || submitted) return;
        const errCode = event?.error || "unknown";

        if (errCode === "audio-capture" && !opts?.skipMeter && !retriedNoMeterRef.current) {
          retriedNoMeterRef.current = true;
          switchingToFallback = true;
          clearVoiceTimersAndMeter();
          void handleToggleVoice(fromFloating, {
            overrideDialect: chosenDialect,
            skipMeter: true,
          });
          return;
        }

        if (
          (errCode === "no-speech" || errCode === "language-not-supported") &&
          chatLang === "en" &&
          recognition.lang === "en-IN" &&
          !retriedDialectRef.current &&
          peakRmsRef.current >= 0.008
        ) {
          retriedDialectRef.current = true;
          switchingToFallback = true;
          setVoiceDialect("en-US");
          clearVoiceTimersAndMeter();
          void handleToggleVoice(fromFloating, {
            overrideDialect: "en-US",
            skipMeter: opts?.skipMeter,
          });
          return;
        }

        if (errCode === "network" || errCode === "service-not-allowed") {
          switchingToFallback = true;
          speechRef.current = null;
          setVoiceListening(false);
          clearVoiceTimersAndMeter();
          setVoiceStatus("Switching to audio voice capture...");
          void startAudioRecorder(fromFloating);
          return;
        }

        if (errCode === "aborted" && voiceTranscriptRef.current.trim()) {
          submitTranscript(voiceTranscriptRef.current);
          return;
        }

        setVoiceListening(false);
        speechRef.current = null;
        clearVoiceTimersAndMeter();

        const msg =
          errCode === "not-allowed"
            ? "Microphone permission was blocked. Allow microphone access in your browser address bar and try again."
            : errCode === "no-speech"
              ? peakRmsRef.current < 0.008
                ? "No sound reached your microphone (0% input level) — check Windows mic mute/input device and try again."
                : "Mic heard sound, but no words matched cleanly — try speaking clearly or switching Dialect (en-US / en-IN)."
              : errCode === "audio-capture"
                ? "Could not lock onto microphone input — check if another app has exclusive mic control or pick another mic."
                : "Could not capture voice cleanly — please try again or type your command.";
        setVoiceStatus(msg);
        setUiNotice(msg);
      };

      recognition.onend = () => {
        speechRef.current = null;
        clearVoiceTimersAndMeter();
        if (switchingToFallback) return;
        setVoiceListening(false);
        if (!submitted && voiceTranscriptRef.current.trim()) {
          submitTranscript(voiceTranscriptRef.current);
        }
      };

      speechRef.current = recognition;
      setVoiceListening(true);
      setVoiceStatus(
        `Listening (${recognition.lang}${activeMicLabel ? ` · ${activeMicLabel}` : ""})... Speak clearly now.`
      );

      // Watchdog: never silently hang on "Listening..." forever without telling the user or retrying
      voiceWatchdogRef.current = window.setTimeout(() => {
        if (submitted || switchingToFallback || voiceTranscriptRef.current.trim()) return;
        if (peakRmsRef.current >= 0.008 || heardSpeechEvent) {
          if (chatLang === "en" && recognition.lang === "en-IN" && !retriedDialectRef.current) {
            retriedDialectRef.current = true;
            switchingToFallback = true;
            setVoiceDialect("en-US");
            setVoiceStatus("Audio detected — switching speech dialect to en-US...");
            try {
              recognition.abort?.();
            } catch {
              // ignore
            }
            clearVoiceTimersAndMeter();
            void handleToggleVoice(fromFloating, {
              overrideDialect: "en-US",
              skipMeter: opts?.skipMeter,
            });
            return;
          }
          switchingToFallback = true;
          try {
            recognition.abort?.();
          } catch {
            // ignore
          }
          setVoiceListening(false);
          clearVoiceTimersAndMeter();
          void startAudioRecorder(fromFloating);
          return;
        }
        if (!audioStartedEvent && !heardSpeechEvent) {
          setVoiceStatus(
            "Mic is open, waiting for sound (0% volume) — speak into your mic or select another mic below."
          );
        }
      }, 6000);

      recognition.start();
    } catch {
      speechRef.current = null;
      setVoiceListening(false);
      clearVoiceTimersAndMeter();
      void startAudioRecorder(fromFloating);
    }
  }

  async function handleInspectMenu(restaurantId: string) {
    if (expandedRestId === restaurantId) {
      setExpandedRestId(null);
      setExpandedMenu(null);
      setExpandedReviews(null);
      return;
    }
    try {
      const [menu, revs] = await Promise.all([
        apiFetch<{
          restaurant: CatalogRestaurantItem;
          dishes: CatalogMenuDish[];
          filtered_unsafe_count: number;
        }>(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu?safe_only=false`),
        apiFetch<{
          reviews: RestaurantReviewItem[];
          review_count: number;
          average_rating: number;
        }>(`/api/restaurants/${encodeURIComponent(restaurantId)}/reviews`).catch(() => null),
      ]);
      setExpandedRestId(restaurantId);
      setExpandedMenu(menu);
      setExpandedReviews(revs);
      await refreshAllState();
    } catch (err) {
      setUiNotice(err instanceof Error ? err.message : "Failed to load menu");
    }
  }

  async function handleSubmitReview(restaurantId: string) {
    if (!reviewComment.trim()) return;
    setReviewBusy(true);
    try {
      await apiFetch(`/api/restaurants/${encodeURIComponent(restaurantId)}/reviews`, {
        method: "POST",
        body: JSON.stringify({
          rating: reviewRating,
          comment: reviewComment.trim(),
        }),
      });
      setReviewComment("");
      const revs = await apiFetch<{
        reviews: RestaurantReviewItem[];
        review_count: number;
        average_rating: number;
      }>(`/api/restaurants/${encodeURIComponent(restaurantId)}/reviews`);
      setExpandedReviews(revs);
      await Promise.all([refreshAllState(), loadRestaurants()]);
      setUiNotice("Verified review posted! Earned +15 Loyalty Points.");
    } catch (err) {
      setUiNotice(err instanceof Error ? err.message : "Review submission failed");
    } finally {
      setReviewBusy(false);
    }
  }

  async function handleUpdateCartPreferences(patch: {
    prefer_ev_delivery?: boolean;
    no_cutlery_default?: boolean;
    delivery_instructions?: string;
    redeem_loyalty_points?: boolean;
  }) {
    setPrefsBusy(true);
    try {
      if (typeof patch.prefer_ev_delivery === "boolean") setPreferEv(patch.prefer_ev_delivery);
      if (typeof patch.no_cutlery_default === "boolean") setNoCutlery(patch.no_cutlery_default);
      if (typeof patch.delivery_instructions === "string") {
        setDeliveryInstruction(patch.delivery_instructions);
      }
      const updatedCart = await apiFetch<CartData>("/api/cart/preferences", {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      setCart(updatedCart);
      setPreviewInfo(null);
      await refreshAllState();
      setUiNotice(
        typeof patch.redeem_loyalty_points === "boolean"
          ? patch.redeem_loyalty_points
            ? "Loyalty points applied to cart! Review updated total before confirming."
            : "Loyalty points discount removed."
          : "Sustainable delivery preferences saved."
      );
    } catch (err) {
      setUiNotice(err instanceof Error ? err.message : "Preference update failed");
    } finally {
      setPrefsBusy(false);
    }
  }

  function handleBudgetExceededError(err: unknown, retryAction: () => Promise<void>): boolean {
    const e = err as Error & {
      code?: string;
      payload?: {
        projected_total?: number;
        over_by?: number;
        active_budget?: number;
        safe_alternatives?: Array<{
          dish_id: string;
          name: string;
          restaurant_name: string;
          price: number;
          estimated_total: number;
        }>;
      };
    };
    if (e?.code === "BUDGET_EXCEEDED" && e.payload?.projected_total) {
      setBudgetPrompt({
        projectedTotal: e.payload.projected_total,
        overBy: e.payload.over_by ?? 0,
        activeBudget: e.payload.active_budget ?? user?.budget ?? 0,
        message: e.message,
        alternatives: e.payload.safe_alternatives ?? [],
        retryAction,
      });
      setCartOpen(true);
      return true;
    }
    return false;
  }

  async function handleAuthorizeAndRetryBudget() {
    if (!budgetPrompt) return;
    const pending = budgetPrompt;
    try {
      await apiFetch("/api/cart/authorize-budget", {
        method: "POST",
        body: JSON.stringify({
          max_total: pending.projectedTotal,
          scope: "SINGLE_CART",
          reason: "Explicit user approval in cart UI",
        }),
      });
      setBudgetPrompt(null);
      await pending.retryAction();
    } catch (err) {
      setUiNotice(err instanceof Error ? err.message : "Failed to authorize budget increase");
    }
  }

  async function handleDirectAddDish(dishId: string) {
    const runAdd = async () => {
      const existingQty =
        cart?.items.find((i) => i.dish_id === dishId && i.added_by === "Self")
          ?.quantity ?? 0;
      await apiFetch("/api/cart/items", {
        method: "POST",
        body: JSON.stringify({
          dish_id: dishId,
          quantity: existingQty + 1,
          replace_restaurant: true,
        }),
      });
      setPreviewInfo(null);
      setHighValueStage("IDLE");
      setBudgetPrompt(null);
      await refreshAllState();
      setUiNotice("Added item to your cart!");
    };
    try {
      await runAdd();
    } catch (err) {
      if (!handleBudgetExceededError(err, runAdd)) {
        const msg = err instanceof Error ? err.message : "Blocked by guardrail";
        setUiNotice(msg);
      }
      await refreshAllState();
    }
  }

  async function handleCartQty(dishId: string, quantity: number, addedBy: string) {
    const runQty = async () => {
      if (quantity <= 0) {
        await apiFetch(
          `/api/cart/items/${encodeURIComponent(dishId)}?added_by=${encodeURIComponent(
            addedBy
          )}`,
          { method: "DELETE" }
        );
      } else {
        await apiFetch("/api/cart/items", {
          method: "POST",
          body: JSON.stringify({
            dish_id: dishId,
            quantity,
          }),
        });
      }
      setPreviewInfo(null);
      setHighValueStage("IDLE");
      setBudgetPrompt(null);
      await refreshAllState();
    };
    try {
      await runQty();
    } catch (err) {
      if (!handleBudgetExceededError(err, runQty)) {
        setUiNotice(err instanceof Error ? err.message : "Cart update failed");
      }
    }
  }

  async function handleUpdateDeliveryAddress(newAddress: string) {
    const trimmed = newAddress.trim();
    if (!trimmed) return;
    setSavingAddress(true);
    try {
      await apiFetch("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({ address: trimmed }),
      });
      setPreviewInfo(null);
      await refreshAllState();
      setUiNotice(`Delivery address locked: ${trimmed}`);
    } catch (err) {
      setUiNotice(err instanceof Error ? err.message : "Failed to save address");
    } finally {
      setSavingAddress(false);
    }
  }

  async function handleShareGroup() {
    try {
      const res = await apiFetch<{ share_code: string }>("/api/group-cart/share", {
        method: "POST",
      });
      await refreshAllState();
      const url = `${window.location.origin}/group/${res.share_code}`;
      await navigator.clipboard?.writeText(url).catch(() => undefined);
      setCopiedLink(true);
      setUiNotice(`Group link active: ${url} (open it in a 2nd tab as a friend!)`);
      setCartOpen(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch (err) {
      setUiNotice(
        err instanceof Error ? err.message : "Failed to generate group link"
      );
    }
  }

  async function handleClearCart() {
    if (!cart || cart.items.length === 0) return;
    try {
      for (const item of cart.items) {
        await apiFetch(
          `/api/cart/items/${encodeURIComponent(item.dish_id)}?added_by=${encodeURIComponent(
            item.added_by
          )}`,
          { method: "DELETE" }
        );
      }
      setPreviewInfo(null);
      await refreshAllState();
      setUiNotice("Cart cleared.");
    } catch (err) {
      setUiNotice(err instanceof Error ? err.message : "Failed to clear cart");
    }
  }

  async function handleRotateGroupLink() {
    try {
      const res = await apiFetch<{ share_code: string }>("/api/group-cart/rotate", {
        method: "POST",
      });
      await refreshAllState();
      const url = `${window.location.origin}/group/${res.share_code}`;
      await navigator.clipboard?.writeText(url).catch(() => undefined);
      setUiNotice(`Rotated group link (prior link invalidated): ${url}`);
    } catch (err) {
      setUiNotice(err instanceof Error ? err.message : "Failed to rotate link");
    }
  }

  async function handleRevokeGroupLink() {
    try {
      await apiFetch("/api/group-cart/share", { method: "DELETE" });
      await refreshAllState();
      setUiNotice("Public group link revoked.");
    } catch (err) {
      setUiNotice(err instanceof Error ? err.message : "Failed to revoke link");
    }
  }

  async function handleSaveMemoryPrefs() {
    try {
      await apiFetch("/api/preferences/memory", {
        method: "PATCH",
        body: JSON.stringify(prefMemory),
      });
      await refreshAllState();
      setUiNotice("Saved persistent G2 taste memory!");
    } catch (err) {
      setUiNotice(err instanceof Error ? err.message : "Failed to save memory");
    }
  }

  async function handleResetMemoryPrefs() {
    try {
      await apiFetch("/api/preferences/memory", { method: "DELETE" });
      setPrefMemory({ preferred_cuisines: [], preferred_spice: null, dietary_notes: null });
      await refreshAllState();
      setUiNotice("Cleared persistent taste memory.");
    } catch (err) {
      setUiNotice(err instanceof Error ? err.message : "Failed to clear memory");
    }
  }

  async function handleReorder(order: OrderData) {
    const runReorder = async () => {
      for (let i = 0; i < order.items.length; i++) {
        const it = order.items[i];
        await apiFetch("/api/cart/items", {
          method: "POST",
          body: JSON.stringify({
            dish_id: it.dish_id,
            quantity: it.quantity,
            replace_restaurant: i === 0,
          }),
        });
      }
      setPreviewInfo(null);
      setHighValueStage("IDLE");
      setBudgetPrompt(null);
      await refreshAllState();
      setUiNotice(`Re-added items from ${order.restaurant_name} to your cart!`);
      setCartOpen(true);
    };
    try {
      await runReorder();
    } catch (err) {
      if (!handleBudgetExceededError(err, runReorder)) {
        setUiNotice(err instanceof Error ? err.message : "Reorder failed");
      }
    }
  }

  async function handlePreviewOrder() {
    try {
      const prev = await apiFetch<{
        confirmation_id: string;
        total_amount: number;
        requires_high_value_confirmation: boolean;
      }>("/api/orders/preview", { method: "POST" });
      setPreviewInfo(prev);
      setHighValueStage("IDLE");
      setUiNotice(null);
    } catch (err) {
      setUiNotice(err instanceof Error ? err.message : "Preview blocked");
    }
  }

  async function handleDirectPlaceOrder() {
    if (!previewInfo) return;
    if (previewInfo.requires_high_value_confirmation && highValueStage !== "SECOND_STEP") {
      setHighValueStage("SECOND_STEP");
      return;
    }
    try {
      if (previewInfo.requires_high_value_confirmation) {
        await apiFetch("/api/orders/confirm-high-value", {
          method: "POST",
          body: JSON.stringify({
            confirmation_id: previewInfo.confirmation_id,
            approved_total: previewInfo.total_amount,
          }),
        });
      }
      await apiFetch("/api/orders/place", {
        method: "POST",
        body: JSON.stringify({
          confirmation_id: previewInfo.confirmation_id,
        }),
      });
      setPreviewInfo(null);
      setHighValueStage("IDLE");
      setSelectedTrackOrderId(null);
      setDismissedLiveStripOrderId(null);
      setCartOpen(false);
      setActiveTab("orders");
      await refreshAllState();
      setUiNotice("Order placed! Track your delivery live in the Orders section.");
    } catch (err) {
      setUiNotice(err instanceof Error ? err.message : "Place order blocked");
    }
  }

  async function handleRunMealPlanner(overrideMaxBudget?: number, overrideCuisine?: string) {
    setMealBusy(true);
    const effectiveBudget = Math.max(
      100,
      Math.trunc(overrideMaxBudget ?? (Number(mealBudgetInput) || mealBudget || 300))
    );
    const activeCuisine = overrideCuisine ?? mealCuisine;
    if (overrideCuisine !== undefined) {
      setMealCuisine(overrideCuisine);
    }
    setMealBudget(effectiveBudget);
    setMealBudgetInput(String(effectiveBudget));
    try {
      const res = await apiFetch<{
        constraints?: NonNullable<typeof mealPlan>["constraints"];
        best_plan: NonNullable<typeof mealPlan>["best_plan"];
        closest_over_budget_plan?: NonNullable<typeof mealPlan>["closest_over_budget_plan"];
        no_match_reason?: string | null;
        suggested_cuisines?: string[];
      }>("/api/meal-plan", {
        method: "POST",
        body: JSON.stringify({
          guest_count: mealGuests,
          max_budget: effectiveBudget,
          ...(activeCuisine !== "All" ? { cuisine: activeCuisine } : {}),
          ...(mealNutritionGoal !== "balanced"
            ? { nutrition_goal: mealNutritionGoal }
            : {}),
        }),
      });
      setMealPlan(res);
    } catch (err) {
      setUiNotice(err instanceof Error ? err.message : "Meal planner error");
    } finally {
      setMealBusy(false);
    }
  }

  async function handleApplyMealPlan(
    items: Array<{ dish_id: string; quantity: number }>
  ) {
    const runPlan = async () => {
      await apiFetch("/api/cart/meal-plan", {
        method: "POST",
        body: JSON.stringify({ items }),
      });
      setPreviewInfo(null);
      setHighValueStage("IDLE");
      setBudgetPrompt(null);
      await refreshAllState();
      setUiNotice("Applied optimized meal plan cleanly to your cart!");
      setCartOpen(true);
    };
    try {
      await runPlan();
    } catch (err) {
      if (!handleBudgetExceededError(err, runPlan)) {
        setUiNotice(err instanceof Error ? err.message : "Failed to apply meal plan");
      }
    }
  }

  async function handleFindSubstitutes(
    dishId: string,
    dishName: string,
    addedBy: string
  ) {
    try {
      const res = await apiFetch<{
        substitutes: Array<{
          dish_id: string;
          name: string;
          restaurant_name: string;
          price: number;
          delivery_eta_minutes: number;
          veg_type: string;
          reason: string;
        }>;
      }>(`/api/dishes/${encodeURIComponent(dishId)}/substitutes`);
      setSubstitutesDrawer({
        originalName: dishName,
        oldDishId: dishId,
        addedBy,
        items: res.substitutes,
      });
    } catch (err) {
      setUiNotice(err instanceof Error ? err.message : "Failed to load substitutes");
    }
  }

  async function handleSwapWithSubstitute(newDishId: string) {
    if (!substitutesDrawer) return;
    const runSwap = async () => {
      await apiFetch(
        `/api/cart/items/${encodeURIComponent(
          substitutesDrawer.oldDishId
        )}?added_by=${encodeURIComponent(substitutesDrawer.addedBy)}`,
        { method: "DELETE" }
      );
      await apiFetch("/api/cart/items", {
        method: "POST",
        body: JSON.stringify({
          dish_id: newDishId,
          quantity: 1,
        }),
      });
      setSubstitutesDrawer(null);
      setPreviewInfo(null);
      setHighValueStage("IDLE");
      setBudgetPrompt(null);
      await refreshAllState();
      setUiNotice("Swapped conflicting item with a verified safe substitute!");
    };
    try {
      await runSwap();
    } catch (err) {
      if (!handleBudgetExceededError(err, runSwap)) {
        setUiNotice(err instanceof Error ? err.message : "Substitute swap blocked");
      }
    }
  }

  async function handleQuickRefundCheck() {
    const targetId = supportOrderId || orders[0]?.order_id;
    const target = orders.find((o) => o.order_id === targetId);
    if (!target) {
      setUiNotice("Place or select an order first to run instant refund eligibility.");
      return;
    }
    if (["PLACED", "ACCEPTED", "PREPARING"].includes(target.status)) {
      await handleCancelOrder(target.order_id);
      setUiNotice(
        `Order #${target.order_id.slice(-8)} cancelled inside kitchen window — instant ₹${target.total_amount} refund initiated!`
      );
      return;
    }
    setSupportBusy(true);
    try {
      await apiFetch("/api/support/tickets", {
        method: "POST",
        body: JSON.stringify({
          order_id: target.order_id,
          category: "Refund / Billing Issue",
          message: `Instant refund eligibility check for ${target.status} order #${target.order_id.slice(-8)} (₹${target.total_amount}).`,
        }),
      });
      await refreshAllState();
      setUiNotice(
        `Order #${target.order_id.slice(-8)} is ${target.status}: logged priority Refund Review ticket cleanly.`
      );
    } catch (err) {
      setUiNotice(err instanceof Error ? err.message : "Refund check failed");
    } finally {
      setSupportBusy(false);
    }
  }

  async function handleCancelOrder(orderId: string) {
    setCancellingId(orderId);
    try {
      await apiFetch(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: "Cancelled by user from live tracker" }),
      });
      await refreshAllState();
    } catch (err) {
      setUiNotice(err instanceof Error ? err.message : "Cancellation failed");
    } finally {
      setCancellingId(null);
    }
  }

  async function handleCreateSupportTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!supportMessage.trim()) return;
    setSupportBusy(true);
    try {
      await apiFetch("/api/support/tickets", {
        method: "POST",
        body: JSON.stringify({
          order_id: supportOrderId || orders[0]?.order_id || undefined,
          category: supportCategory,
          message: supportMessage.trim(),
        }),
      });
      setSupportMessage("");
      await refreshAllState();
      setUiNotice("Support request logged with Twiggy Care Team!");
    } catch (err) {
      setUiNotice(
        err instanceof Error ? err.message : "Failed to submit support ticket"
      );
    } finally {
      setSupportBusy(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!user) return;
    try {
      await apiFetch("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({
          city: user.city,
          address: user.address,
          diet: user.diet,
          allergens: user.allergens,
          budget: Number(user.budget) || 500,
        }),
      });
      setShowProfileEditor(false);
      await refreshAllState();
      setUiNotice("Safety profile updated.");
    } catch (err) {
      setUiNotice(err instanceof Error ? err.message : "Profile update failed");
    }
  }

  // ==================== LOGGED-OUT ROYAL INDIGO & TEAL HERO ====================
  if (!token || !user) {
    return (
      <div className="min-h-screen bg-[#F5F7FF]">
        <section className="bg-gradient-to-br from-[#312E81] via-[#4F46E5] to-[#0D9488] px-4 pb-12 pt-6 text-white shadow-lg">
          <div className="mx-auto max-w-6xl">
            <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-xl font-black text-indigo-700 shadow">
                  TG
                </div>
                <div>
                  <div className="text-xl font-extrabold tracking-tight">
                    Twiggy Genie
                  </div>
                  <div className="text-[11px] font-medium text-indigo-100">
                    Food Delivery · Genie AI Assistant · Safe Group Cart · Live Rider &amp; Care
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                <button
                  type="button"
                  onClick={toggleDarkMode}
                  aria-label="Toggle dark mode"
                  className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 text-white backdrop-blur-sm hover:bg-white/25"
                >
                  {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  {darkMode ? "Light" : "Dark"}
                </button>
                <span className="rounded-full bg-white/15 px-3 py-1.5 backdrop-blur-sm">
                  120 Restaurants · 3,000 Dishes · 6 Cities
                </span>
              </div>
            </header>

            <div className="mb-8 text-center">
              <h1 className="mx-auto max-w-3xl text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl">
                Order safe, personalized food in seconds with Twiggy Genie.
              </h1>
              <p className="mx-auto mt-3 max-w-2xl text-xs text-indigo-100 sm:text-sm">
                Smart AI ordering with automatic dietary &amp; allergy protection, shared
                group carts, GST itemized billing, live courier route tracking,
                and 24×7 Twiggy Care Support.
              </p>
            </div>

            {/* 4 Core Service Cards (Interactive Quick-Launch) */}
            <div className="grid items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  title: "FOOD DELIVERY",
                  sub: "120 RESTAURANTS · 6 CITIES",
                  offer: "FREE DEL ≥₹199 · GST BILL",
                  img: "/images/services/food-delivery.svg",
                  tab: "delivery" as ActiveTab,
                },
                {
                  title: "GENIE AI",
                  sub: "ENGLISH, HINGLISH & TELUGU",
                  offer: "ALLERGY & DIET GUARD",
                  img: "/images/services/genie-ai.svg",
                  tab: "chat" as ActiveTab,
                },
                {
                  title: "SAFE GROUP ORDER",
                  sub: "MULTI-PARTY SHARED CART",
                  offer: "AUTO CONFLICT LOCK",
                  img: "/images/services/group-order.svg",
                  tab: "delivery" as ActiveTab,
                },
                {
                  title: "LIVE RIDER & CARE",
                  sub: "LIVE ROUTE MAP + 24×7 DESK",
                  offer: "SSE TRACKER & HELP",
                  img: "/images/services/live-track.svg",
                  tab: "orders" as ActiveTab,
                },
              ].map((svc) => (
                <button
                  key={svc.title}
                  type="button"
                  disabled={authBusy}
                  onClick={() =>
                    void handleJudgePersona(
                      {
                        name: "Judge Demo (Veg + Peanut)",
                        city: "Bengaluru",
                        diet: "veg",
                        allergens: ["peanut"],
                        budget: 350,
                      },
                      svc.tab
                    )
                  }
                  className="flex h-full w-full items-center justify-between gap-2 rounded-[24px] bg-white p-4 text-left text-slate-900 shadow-md transition hover:-translate-y-0.5 hover:ring-2 hover:ring-teal-400"
                >
                  <div className="flex min-w-0 flex-1 flex-col justify-between space-y-1.5">
                    <div className="text-sm font-extrabold leading-snug tracking-tight text-indigo-950">
                      {svc.title}
                    </div>
                    <div className="text-[11px] font-semibold leading-tight text-slate-500">
                      {svc.sub}
                    </div>
                    <div className="inline-block w-fit whitespace-nowrap rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-extrabold text-indigo-700">
                      {svc.offer}
                    </div>
                    <div className="pt-1">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-teal-600 text-white">
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                  <img
                    src={svc.img}
                    alt={svc.title}
                    className="h-24 w-24 shrink-0 rounded-2xl object-cover"
                  />
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Visual Category Strip + Auth & 1-Click Judge Demo */}
        <section className="mx-auto max-w-6xl px-4 py-8">
          <div className="mb-8">
            <h2 className="mb-3 text-lg font-extrabold text-slate-900">
              Explore cuisines across 6 Indian cities (click to launch filtered storefront)
            </h2>
            <div className="grid grid-cols-4 gap-3 sm:grid-cols-8">
              {MIND_CATEGORIES.map((cat) => (
                <button
                  key={cat.label}
                  type="button"
                  disabled={authBusy}
                  onClick={() =>
                    void handleJudgePersona(
                      {
                        name: "Judge Demo (Veg + Peanut)",
                        city: "Bengaluru",
                        diet: "veg",
                        allergens: ["peanut"],
                        budget: 350,
                      },
                      "delivery",
                      cat.cuisine
                    )
                  }
                  className="flex flex-col items-center rounded-2xl border border-indigo-100 bg-white p-2.5 text-center shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-500"
                >
                  <img
                    src={cat.img}
                    alt={cat.label}
                    className="h-16 w-20 rounded-xl object-cover"
                  />
                  <span className="mt-1.5 text-[11px] font-bold text-slate-700">
                    {cat.label}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-8 lg:grid-cols-12">
            {/* 1-Click Judge Personas */}
            <div className="space-y-3 lg:col-span-6">
              <div className="text-xs font-extrabold uppercase tracking-wider text-indigo-700">
                1-Click Demo Profiles
              </div>
              <p className="text-xs text-slate-500">
                Jump straight into any dietary &amp; allergy profile to browse
                menus, set your live delivery address, order with Genie AI, track
                riders, and share group carts:
              </p>

              {[
                {
                  label: "Veg + Peanut Allergy · Bengaluru (₹350 budget)",
                  desc: "Tests spicy under ₹300, moongphali synonym guardrails & Group Join",
                  badge: "RECOMMENDED DEMO",
                  persona: {
                    name: "Judge Demo (Veg + Peanut)",
                    city: "Bengaluru",
                    diet: "veg",
                    allergens: ["peanut"],
                    budget: 350,
                  },
                },
                {
                  label: "Jain + Gluten-Free · Delhi (₹450 budget)",
                  desc: "Strictest Jain diet + naan/roti/paratha gluten allergen filtering",
                  badge: "STRICT JAIN",
                  persona: {
                    name: "Judge Demo (Jain + Gluten)",
                    city: "Delhi",
                    diet: "jain",
                    allergens: ["gluten"],
                    budget: 450,
                  },
                },
                {
                  label: "Non-Veg + Shellfish Allergy · Chennai (₹500 budget)",
                  desc: "Blocks prawn/crab traps while allowing Biryani & Chicken dishes",
                  badge: "NON-VEG",
                  persona: {
                    name: "Judge Demo (Non-Veg + Shellfish)",
                    city: "Chennai",
                    diet: "nonveg",
                    allergens: ["shellfish"],
                    budget: 500,
                  },
                },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  disabled={authBusy}
                  onClick={() => handleJudgePersona(item.persona)}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-indigo-100 bg-white p-4 text-left text-xs shadow-sm transition hover:border-indigo-500 hover:shadow-md"
                >
                  <div>
                    <div className="mb-1 inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700">
                      {item.badge}
                    </div>
                    <div className="text-sm font-bold text-slate-900">
                      {item.label}
                    </div>
                    <div className="text-slate-500">{item.desc}</div>
                  </div>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white">
                    <Sparkles className="h-4 w-4" />
                  </span>
                </button>
              ))}
            </div>

            {/* Login / Register Card */}
            <div className="rounded-3xl border border-indigo-100 bg-white p-6 shadow-sm lg:col-span-6">
              <div className="mb-5 flex gap-2 rounded-xl bg-slate-100 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setAuthMode("login")}
                  className={`flex-1 rounded-lg py-2 font-bold ${
                    authMode === "login"
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode("register")}
                  className={`flex-1 rounded-lg py-2 font-bold ${
                    authMode === "register"
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Create Account
                </button>
              </div>

              <form onSubmit={handleLoginOrRegister} className="space-y-3 text-xs">
                {authMode === "register" && (
                  <div>
                    <label className="mb-1 block font-semibold text-slate-500">
                      Full Name
                    </label>
                    <input
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      required
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1 block font-semibold text-slate-500">
                    Email
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-slate-500">
                    Password
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                {authMode === "register" && (
                  <>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="mb-1 block font-semibold text-slate-500">
                          City
                        </label>
                        <select
                          value={regCity}
                          onChange={(e) => setRegCity(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-slate-900"
                        >
                          {CITIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold text-slate-500">
                          Diet
                        </label>
                        <select
                          value={regDiet}
                          onChange={(e) => setRegDiet(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-slate-900"
                        >
                          <option value="jain">Jain</option>
                          <option value="veg">Veg</option>
                          <option value="eggetarian">Eggetarian</option>
                          <option value="nonveg">Non-Veg</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold text-slate-500">
                          Budget (₹)
                        </label>
                        <input
                          type="number"
                          value={regBudget}
                          onChange={(e) => setRegBudget(Number(e.target.value))}
                          className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-slate-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block font-semibold text-slate-500">
                        Allergens
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {ALLERGEN_OPTIONS.map((al) => {
                          const selected = regAllergens.includes(al);
                          return (
                            <button
                              key={al}
                              type="button"
                              onClick={() =>
                                setRegAllergens((prev) =>
                                  selected
                                    ? prev.filter((x) => x !== al)
                                    : [...prev, al]
                                )
                              }
                              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                                selected
                                  ? "border-rose-300 bg-rose-50 text-rose-700"
                                  : "border-slate-300 bg-slate-50 text-slate-600"
                              }`}
                            >
                              {al}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}

                {authError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-rose-700">
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full rounded-xl bg-teal-600 py-3 text-sm font-bold text-white shadow-sm hover:bg-teal-700 disabled:opacity-50"
                >
                  {authBusy
                    ? "Connecting..."
                    : authMode === "login"
                    ? "Sign In"
                    : "Create Account & Launch Storefront"}
                </button>
              </form>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const groupUrl = cart?.share_code
    ? `${typeof window !== "undefined" ? window.location.origin : ""}/group/${
        cart.share_code
      }`
    : null;
  const totalCartItems =
    cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  const cityPresets = CITY_ADDRESS_PRESETS[user.city] ?? CITY_ADDRESS_PRESETS.Bengaluru;

  // ==================== LOGGED-IN ROYAL INDIGO & TEAL WORKSPACE ====================
  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F5F7FF]">
      {/* Top Navbar (sticky only on lg screens so short mobile panes stay unobstructed) */}
      <header className="z-30 border-b border-indigo-100 bg-white shadow-sm lg:sticky lg:top-0">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleGoHome}
              title="Return to Twiggy Genie Home"
              className="group flex items-center gap-3 rounded-xl text-left focus:outline-none"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-teal-600 text-base font-black text-white shadow-sm transition group-hover:scale-105">
                TG
              </div>
              <div>
                <div className="text-base font-extrabold text-slate-900 group-hover:text-indigo-700">
                  Twiggy Genie
                </div>
                <div className="text-[11px] text-slate-500">
                  {user.name} ·{" "}
                  <span className="font-bold uppercase text-indigo-700">
                    {user.diet}
                  </span>{" "}
                  · Allergens:{" "}
                  <span className="font-medium text-rose-600">
                    {user.allergens.length > 0 ? user.allergens.join(", ") : "none"}
                  </span>{" "}
                  · Budget ₹{user.budget}
                </div>
              </div>
            </button>

            {/* Clickable Location & Live GPS Picker */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setLocError(null);
                  setShowLocationPicker((v) => !v);
                }}
                aria-expanded={showLocationPicker}
                title="Change city, address, or detect live GPS location"
                className="inline-flex max-w-[230px] items-center gap-1.5 rounded-full border border-indigo-200 bg-[#F5F7FF] px-3 py-1.5 text-xs font-bold text-indigo-900 transition hover:border-indigo-500"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                <span className="truncate">{user.city}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
              </button>

              {showLocationPicker && (
                <div className="absolute left-0 top-full z-50 mt-2 w-[310px] space-y-3 rounded-2xl border border-indigo-200 bg-white p-3.5 text-xs shadow-2xl sm:w-[340px]">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-slate-900">
                      Choose Delivery Location
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowLocationPicker(false)}
                      aria-label="Close location picker"
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={locBusy}
                    onClick={handleDetectLiveLocation}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-3 py-2 font-bold text-white shadow-sm hover:bg-teal-700 disabled:opacity-50"
                  >
                    <LocateFixed className="h-4 w-4" />
                    {locBusy ? "Detecting GPS..." : "Detect Live Location (GPS)"}
                  </button>

                  {locError && (
                    <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] font-medium text-rose-700">
                      {locError}
                    </div>
                  )}

                  <div>
                    <div className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                      Switch City
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {CITIES.map((c) => (
                        <button
                          key={c}
                          type="button"
                          disabled={locBusy}
                          onClick={() =>
                            void handleUpdateLocation({
                              city: c,
                              address:
                                CITY_ADDRESS_PRESETS[c]?.[0]?.address ??
                                user.address,
                            })
                          }
                          className={`rounded-lg border px-2 py-1.5 text-[11px] font-bold transition ${
                            user.city === c
                              ? "border-indigo-600 bg-indigo-600 text-white"
                              : "border-indigo-100 bg-[#F5F7FF] text-slate-700 hover:border-indigo-400"
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                      Saved Areas in {user.city}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {cityPresets.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          disabled={locBusy}
                          onClick={() =>
                            void handleUpdateLocation({
                              city: user.city,
                              address: preset.address,
                            })
                          }
                          className={`rounded-full border px-2.5 py-1 text-[10px] font-bold ${
                            user.address === preset.address
                              ? "border-teal-600 bg-teal-600 text-white"
                              : "border-indigo-200 bg-white text-slate-700 hover:border-indigo-400"
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (headerAddressInput.trim()) {
                        void handleUpdateLocation({
                          city: user.city,
                          address: headerAddressInput.trim(),
                        });
                      }
                    }}
                    className="flex gap-1.5 border-t border-indigo-100 pt-2.5"
                  >
                    <input
                      value={headerAddressInput}
                      onChange={(e) => setHeaderAddressInput(e.target.value)}
                      placeholder="Enter custom street or area..."
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={locBusy || !headerAddressInput.trim()}
                      className="rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      Save
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              title="Twiggy Loyalty Rewards Wallet"
              className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 font-extrabold text-teal-800"
            >
              <Award className="h-3.5 w-3.5 text-teal-600" />
              {user.loyaltyPoints ?? cart?.loyalty?.user_points ?? 120} pts
            </span>
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label="Toggle dark mode"
              title="Switch Light / Dark theme"
              className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:border-indigo-600"
            >
              {darkMode ? (
                <Sun className="h-3.5 w-3.5 text-indigo-600" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-indigo-600" />
              )}
              <span className="hidden sm:inline">{darkMode ? "Light" : "Dark"}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowProfileEditor((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-white px-3.5 py-1.5 font-semibold text-slate-700 hover:border-indigo-600"
            >
              <UserCheck className="h-3.5 w-3.5 text-indigo-600" />
              Profile
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-200"
            >
              <LogOut className="h-3.5 w-3.5" />
              Switch User
            </button>
            <button
              type="button"
              onClick={() => setCartOpen((v) => !v)}
              aria-expanded={cartOpen}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-bold text-white shadow-sm transition ${
                cartOpen
                  ? "bg-indigo-700 ring-2 ring-teal-300"
                  : "bg-teal-600 hover:bg-teal-700"
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span>
                {totalCartItems} {totalCartItems === 1 ? "Item" : "Items"}
                {totalCartItems > 0 && cart ? ` · ₹${cart.pricing.totalAmount}` : ""}
              </span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-5 pb-24 lg:pb-8">
        {showProfileEditor && (
          <form
            onSubmit={handleSaveProfile}
            className="mb-4 grid gap-3 rounded-2xl border border-indigo-100 bg-white p-4 text-xs shadow-sm md:grid-cols-5"
          >
            <div>
              <label className="mb-1 block font-semibold text-slate-500">
                City
              </label>
              <select
                value={user.city}
                onChange={(e) => {
                  const nextCity = e.target.value;
                  const nextDefaultAddr =
                    CITY_ADDRESS_PRESETS[nextCity]?.[0]?.address ?? user.address;
                  setCustomAddress(nextDefaultAddr);
                  setUser({ ...user, city: nextCity, address: nextDefaultAddr });
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-slate-900"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-500">
                Diet
              </label>
              <select
                value={user.diet}
                onChange={(e) =>
                  setUser({
                    ...user,
                    diet: e.target.value as UserProfile["diet"],
                  })
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-slate-900"
              >
                <option value="jain">Jain</option>
                <option value="veg">Veg</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-Veg</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-500">
                Budget (₹)
              </label>
              <input
                type="number"
                value={user.budget}
                onChange={(e) =>
                  setUser({ ...user, budget: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-slate-900"
              />
            </div>
            <div className="md:col-span-2">
              <label className="mb-1 block font-semibold text-slate-500">
                Allergens
              </label>
              <div className="flex flex-wrap gap-1.5">
                {ALLERGEN_OPTIONS.map((al) => {
                  const active = user.allergens.includes(al);
                  return (
                    <button
                      key={al}
                      type="button"
                      onClick={() =>
                        setUser({
                          ...user,
                          allergens: active
                            ? user.allergens.filter((x) => x !== al)
                            : [...user.allergens, al],
                        })
                      }
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                        active
                          ? "border-rose-300 bg-rose-50 text-rose-700"
                          : "border-slate-300 bg-slate-50 text-slate-600"
                      }`}
                    >
                      {al}
                    </button>
                  );
                })}
                <button
                  type="submit"
                  className="ml-auto rounded-xl bg-indigo-600 px-4 py-1.5 font-bold text-white shadow-sm hover:bg-indigo-700"
                >
                  Save Profile
                </button>
              </div>
            </div>
            <div className="md:col-span-5 border-t border-slate-100 pt-3 mt-1 flex flex-wrap items-center gap-2">
              <span className="font-bold text-slate-600">G2 Taste Memory:</span>
              <input
                type="text"
                value={prefMemory.preferred_cuisines.join(", ")}
                onChange={(e) =>
                  setPrefMemory({
                    ...prefMemory,
                    preferred_cuisines: e.target.value
                      .split(",")
                      .map((x) => x.trim())
                      .filter(Boolean),
                  })
                }
                placeholder="Preferred cuisines (e.g. South Indian, Biryani)"
                className="min-w-[200px] flex-1 rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-slate-800"
              />
              <select
                value={prefMemory.preferred_spice ?? ""}
                onChange={(e) =>
                  setPrefMemory({
                    ...prefMemory,
                    preferred_spice: e.target.value || null,
                  })
                }
                className="rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-slate-800"
              >
                <option value="">Any Spice</option>
                <option value="mild">Mild</option>
                <option value="medium">Medium</option>
                <option value="hot">Spicy</option>
                <option value="extra_hot">Extra Hot</option>
              </select>
              <button
                type="button"
                onClick={() => void handleSaveMemoryPrefs()}
                className="rounded-xl bg-teal-600 px-3 py-1.5 font-bold text-white hover:bg-teal-700"
              >
                Save Memory
              </button>
              <button
                type="button"
                onClick={() => void handleResetMemoryPrefs()}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-600 hover:bg-slate-100"
              >
                Reset Memory
              </button>
            </div>
          </form>
        )}

        {uiNotice && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs font-medium text-indigo-950 shadow-sm">
            <span>{uiNotice}</span>
            <div className="flex items-center gap-3">
              {totalCartItems > 0 && !cartOpen && /cart|group/i.test(uiNotice) && (
                <button
                  type="button"
                  onClick={() => setCartOpen(true)}
                  className="inline-flex items-center gap-1 rounded-full bg-teal-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-teal-700"
                >
                  Open Cart
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setUiNotice(null)}
                className="font-bold text-indigo-700 hover:underline"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <div>
          {/* FULL-WIDTH MAIN WORKSPACE: 4 Dedicated Service Sections (Cart opens via top header pill) */}
          <section className="flex min-w-0 flex-col gap-4">
            {/* Compact Non-Intrusive Live Dispatch Strip (Only shown for active in-transit orders outside Orders tab) */}
            {activeInFlightOrder &&
              activeTab !== "orders" &&
              dismissedLiveStripOrderId !== activeInFlightOrder.order_id && (
                <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-600 to-teal-600 px-3.5 py-2.5 text-xs text-white shadow-sm">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-teal-300" />
                      {activeInFlightOrder.status.replace(/_/g, " ")}
                    </span>
                    <span className="truncate font-bold">
                      {activeInFlightOrder.restaurant_name}
                    </span>
                    <span className="text-indigo-100">
                      · Est.{" "}
                      {activeInFlightOrder.delivery_partner?.eta_remaining_min ??
                        activeInFlightOrder.delivery_eta_minutes}{" "}
                      mins
                    </span>
                    {activeInFlightOrder.delivery_otp && (
                      <span className="rounded-full bg-white/20 px-2 py-0.5 font-mono text-[10px] font-bold">
                        PIN {activeInFlightOrder.delivery_otp}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTrackOrderId(activeInFlightOrder.order_id);
                        setActiveTab("orders");
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-[11px] font-extrabold text-indigo-700 shadow-sm hover:bg-indigo-50"
                    >
                      Track Live Order
                      <ArrowRight className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDismissedLiveStripOrderId(activeInFlightOrder.order_id)
                      }
                      aria-label="Dismiss active order strip"
                      className="rounded-lg p-1 text-indigo-100 hover:bg-white/15 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

            {/* 4-Tab Service Navigation (Clean Consumer Interface) */}
            <nav className="grid grid-cols-2 gap-2 rounded-2xl border border-indigo-100 bg-white p-1.5 text-xs shadow-sm sm:grid-cols-4">
              {[
                { id: "delivery" as const, label: "Food Delivery", Icon: Store, hasLiveDot: false },
                { id: "chat" as const, label: "Genie AI", Icon: Sparkles, hasLiveDot: false },
                {
                  id: "orders" as const,
                  label: activeInFlightOrder
                    ? `Track Order (${orders.length})`
                    : `Orders (${orders.length})`,
                  Icon: History,
                  hasLiveDot: Boolean(activeInFlightOrder),
                },
                {
                  id: "support" as const,
                  label: `Support (${supportTickets.length})`,
                  Icon: Headphones,
                  hasLiveDot: false,
                },
              ].map(({ id, label, Icon, hasLiveDot }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 font-bold transition ${
                      active
                        ? "bg-indigo-600 text-white shadow-sm"
                        : "text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{label}</span>
                    {hasLiveDot && (
                      <span
                        className={`h-2 w-2 shrink-0 animate-pulse rounded-full ${
                          active ? "bg-teal-300" : "bg-teal-500"
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            {/* ==================== TAB 1: FOOD DELIVERY ==================== */}
            {activeTab === "delivery" && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-indigo-100 bg-white p-4 shadow-sm">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-extrabold text-slate-900">
                        What&apos;s on your mind in {user.city}?
                      </h2>
                      {ambientContext && (
                        <span
                          title={ambientContext.mealPeriodSummary}
                          className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700"
                        >
                          <Clock className="h-3 w-3" />
                          {ambientContext.mealPeriod} · {ambientContext.localTimeIst}
                          {ambientContext.weather?.available && (
                            <span>
                              · {ambientContext.weather.condition}
                              {typeof ambientContext.weather.tempC === "number"
                                ? ` ${ambientContext.weather.tempC}°C`
                                : ""}
                            </span>
                          )}
                        </span>
                      )}
                    </div>
                    {restCuisine !== "All" && (
                      <button
                        type="button"
                        onClick={() => setRestCuisine("All")}
                        className="text-xs font-bold text-indigo-600 hover:underline"
                      >
                        Show All Cuisines
                      </button>
                    )}
                  </div>
                  <div className="flex gap-3 overflow-x-auto pb-1 no-scrollbar">
                    {MIND_CATEGORIES.map((cat) => {
                      const selected = restCuisine === cat.cuisine;
                      return (
                        <button
                          key={cat.label}
                          type="button"
                          onClick={() =>
                            setRestCuisine(selected ? "All" : cat.cuisine)
                          }
                          className={`flex w-[92px] shrink-0 flex-col items-center rounded-2xl border p-2 transition ${
                            selected
                              ? "border-indigo-600 bg-indigo-50"
                              : "border-transparent bg-slate-50 hover:border-indigo-200"
                          }`}
                        >
                          <img
                            src={cat.img}
                            alt={cat.label}
                            className="h-14 w-[76px] rounded-xl object-cover"
                          />
                          <span
                            className={`mt-1.5 w-full truncate text-center text-[11px] font-bold ${
                              selected ? "text-indigo-700" : "text-slate-700"
                            }`}
                          >
                            {cat.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Filter Bar */}
                <div className="rounded-2xl border border-indigo-100 bg-white p-3.5 text-xs shadow-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-[180px] flex-1">
                      <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                      <input
                        value={restQuery}
                        onChange={(e) => setRestQuery(e.target.value)}
                        placeholder={`Search biryani, dosa, paneer in ${user.city}...`}
                        className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pl-9 pr-3 text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowMealPlanner((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 font-bold ${
                        showMealPlanner
                          ? "border-teal-600 bg-teal-600 text-white"
                          : "border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100"
                      }`}
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      AI Meal Planner
                    </button>
                    <input
                      type="number"
                      value={restMaxPrice}
                      onChange={(e) => setRestMaxPrice(e.target.value)}
                      placeholder="Max ₹"
                      className="w-20 rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-2 text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setOnlyFastEta((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 font-semibold ${
                        onlyFastEta
                          ? "border-teal-600 bg-teal-50 text-teal-700"
                          : "border-slate-300 bg-white text-slate-700"
                      }`}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      Fast ≤30m
                    </button>
                    <button
                      type="button"
                      onClick={() => setOnlySpicy((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 font-semibold ${
                        onlySpicy
                          ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                          : "border-slate-300 bg-white text-slate-700"
                      }`}
                    >
                      <Flame className="h-3.5 w-3.5" />
                      Spicy
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOnlyHighProtein((v) => !v);
                        setOnlyLowCal(false);
                      }}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 font-semibold ${
                        onlyHighProtein
                          ? "border-teal-600 bg-teal-50 text-teal-700"
                          : "border-slate-300 bg-white text-slate-700"
                      }`}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      High Protein
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOnlyLowCal((v) => !v);
                        setOnlyHighProtein(false);
                      }}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 font-semibold ${
                        onlyLowCal
                          ? "border-teal-600 bg-teal-50 text-teal-700"
                          : "border-slate-300 bg-white text-slate-700"
                      }`}
                    >
                      <Leaf className="h-3.5 w-3.5" />
                      Low Cal ≤420
                    </button>
                    <select
                      value={restSort}
                      onChange={(e) =>
                        setRestSort(
                          e.target.value as "rating" | "eta" | "price_asc" | "price_desc"
                        )
                      }
                      aria-label="Sort restaurants"
                      className="rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-2 font-semibold text-slate-700"
                    >
                      <option value="rating">Sort: Top Rated</option>
                      <option value="eta">Sort: Fastest ETA</option>
                      <option value="price_asc">Sort: Price Low → High</option>
                      <option value="price_desc">Sort: Price High → Low</option>
                    </select>
                    <label className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 px-3 py-1.5 font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={includeClosed}
                        onChange={(e) => setIncludeClosed(e.target.checked)}
                      />
                      Show Closed
                    </label>
                    <button
                      type="button"
                      onClick={() => void loadRestaurants()}
                      className="rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white shadow-sm hover:bg-indigo-700"
                    >
                      Search
                    </button>
                    {(restQuery ||
                      restCuisine !== "All" ||
                      restMaxPrice ||
                      onlyFastEta ||
                      onlySpicy ||
                      onlyHighProtein ||
                      onlyLowCal) && (
                      <button
                        type="button"
                        onClick={() => {
                          setRestQuery("");
                          setRestCuisine("All");
                          setRestMaxPrice("");
                          setOnlyFastEta(false);
                          setOnlySpicy(false);
                          setOnlyHighProtein(false);
                          setOnlyLowCal(false);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 font-semibold text-slate-600 hover:bg-slate-100"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        Reset
                      </button>
                    )}
                  </div>

                  {showMealPlanner && (
                    <div className="mt-3 space-y-3 rounded-xl border border-teal-200 bg-teal-50/60 p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-extrabold text-teal-900">
                          AI Meal &amp; Budget Optimizer (Incl. 5% GST &amp; Delivery)
                        </div>
                        <span className="text-[11px] font-semibold text-teal-700">
                          Solves multi-dish combinations under strict safety locks
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-1.5 font-semibold text-slate-700">
                          Guests
                          <input
                            type="number"
                            min={1}
                            max={12}
                            value={mealGuests}
                            onChange={(e) => setMealGuests(Number(e.target.value) || 1)}
                            className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-slate-900"
                          />
                        </label>
                        <label className="flex items-center gap-1.5 font-semibold text-slate-700">
                          Max Total ₹
                          <input
                            type="number"
                            min={100}
                            step={50}
                            value={mealBudgetInput}
                            onChange={(e) => {
                              setMealBudgetInput(e.target.value);
                              const n = Number(e.target.value);
                              if (Number.isFinite(n) && n >= 100) {
                                setMealBudget(Math.trunc(n));
                              }
                            }}
                            className="w-24 rounded-lg border border-slate-300 bg-white px-2 py-1 text-slate-900"
                          />
                        </label>
                        <select
                          value={mealCuisine}
                          onChange={(e) => setMealCuisine(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-slate-900"
                        >
                          <option value="All">Any Safe Cuisine</option>
                          {MIND_CATEGORIES.map((c) => (
                            <option key={c.cuisine} value={c.cuisine}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                        <select
                          value={mealNutritionGoal}
                          onChange={(e) => setMealNutritionGoal(e.target.value)}
                          aria-label="Meal planner nutrition goal"
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-slate-900"
                        >
                          <option value="balanced">Balanced Macros</option>
                          <option value="high_protein">High Protein (≥20g)</option>
                          <option value="low_calorie">Low Calorie (≤420 kcal)</option>
                          <option value="high_fiber">High Fiber</option>
                        </select>
                        <button
                          type="button"
                          disabled={mealBusy}
                          onClick={() => void handleRunMealPlanner()}
                          className="rounded-lg bg-teal-600 px-3.5 py-1.5 font-bold text-white shadow-sm hover:bg-teal-700 disabled:opacity-50"
                        >
                          {mealBusy ? "Optimizing..." : "Optimize Combo"}
                        </button>
                      </div>

                      {mealPlan?.best_plan && (
                        <div className="rounded-xl border border-teal-200 bg-white p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-slate-900">
                            <span>
                              {mealPlan.best_plan.restaurant_name} ({mealPlan.best_plan.cuisine}) · ETA{" "}
                              {mealPlan.best_plan.delivery_eta_minutes}m
                            </span>
                            <span className="text-teal-700">
                              ₹{mealPlan.best_plan.pricing.totalAmount} total (₹
                              {mealPlan.best_plan.per_person_cost}/person · saved ₹
                              {mealPlan.best_plan.remaining_budget})
                            </span>
                          </div>
                          <div className="mt-1.5 text-slate-600">
                            {mealPlan.best_plan.items
                              .map((it) => `${it.quantity}× ${it.name} (₹${it.line_total})`)
                              .join(" + ")}
                            <span className="ml-2 text-[10px] text-slate-400">
                              (Subtotal ₹{mealPlan.best_plan.pricing.subtotal} + GST ₹
                              {mealPlan.best_plan.pricing.taxes}
                              {mealPlan.best_plan.pricing.deliveryFee > 0
                                ? ` + Delivery ₹${mealPlan.best_plan.pricing.deliveryFee}`
                                : " · Free Del"}
                              )
                            </span>
                          </div>
                          {mealPlan.best_plan.nutrition_summary && (
                            <div className="mt-1 text-[11px] font-semibold text-teal-700">
                              Nutrition: {mealPlan.best_plan.nutrition_summary.total_calories_kcal} kcal total (
                              {mealPlan.best_plan.nutrition_summary.per_person_calories} kcal/person ·{" "}
                              {mealPlan.best_plan.nutrition_summary.per_person_protein_g}g protein/person
                              {typeof mealPlan.best_plan.nutrition_summary.total_fiber_g === "number"
                                ? ` · ${mealPlan.best_plan.nutrition_summary.total_fiber_g}g fiber`
                                : ""}
                              )
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void handleApplyMealPlan(
                                mealPlan.best_plan!.items.map((i) => ({
                                  dish_id: i.dish_id,
                                  quantity: i.quantity,
                                }))
                              )
                            }
                            className="mt-2.5 rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white hover:bg-indigo-700"
                          >
                            Add Full Plan to Cart
                          </button>
                        </div>
                      )}

                      {mealPlan && !mealPlan.best_plan && mealPlan.closest_over_budget_plan && (
                        <div className="rounded-xl border border-amber-300 bg-white p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-slate-900">
                            <span>
                              No exact combo fit under ₹{mealPlan.constraints?.max_budget ?? mealBudget} incl. GST — Closest Safe Match ({mealPlan.closest_over_budget_plan.restaurant_name})
                            </span>
                            <span className="text-amber-700">
                              ₹{mealPlan.closest_over_budget_plan.pricing.totalAmount} total (+₹
                              {mealPlan.closest_over_budget_plan.over_budget_by})
                            </span>
                          </div>
                          <div className="mt-1.5 text-slate-600">
                            {mealPlan.closest_over_budget_plan.items
                              .map((it) => `${it.quantity}× ${it.name} (₹${it.line_total})`)
                              .join(" + ")}
                          </div>
                          {mealPlan.closest_over_budget_plan.nutrition_summary && (
                            <div className="mt-1 text-[11px] font-semibold text-teal-700">
                              Nutrition: {mealPlan.closest_over_budget_plan.nutrition_summary.total_calories_kcal} kcal ·{" "}
                              {mealPlan.closest_over_budget_plan.nutrition_summary.per_person_protein_g}g protein/person
                              {typeof mealPlan.closest_over_budget_plan.nutrition_summary.total_fiber_g === "number"
                                ? ` · ${mealPlan.closest_over_budget_plan.nutrition_summary.total_fiber_g}g fiber`
                                : ""}
                            </div>
                          )}
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                void handleRunMealPlanner(
                                  mealPlan.closest_over_budget_plan!.pricing.totalAmount
                                )
                              }
                              className="rounded-lg bg-teal-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-teal-700"
                            >
                              Raise Max Total to ₹{mealPlan.closest_over_budget_plan.pricing.totalAmount} &amp; Re-Optimize
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleApplyMealPlan(
                                  mealPlan.closest_over_budget_plan!.items.map((i) => ({
                                    dish_id: i.dish_id,
                                    quantity: i.quantity,
                                  }))
                                )
                              }
                              className="rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                            >
                              Add Closest Combo Anyway
                            </button>
                          </div>
                        </div>
                      )}

                      {mealPlan && !mealPlan.best_plan && !mealPlan.closest_over_budget_plan && (
                        <div className="rounded-xl border border-amber-200 bg-white p-3 text-xs text-slate-700">
                          <div className="font-semibold text-slate-900">
                            {mealPlan.no_match_reason ||
                              `No open safe ${mealCuisine === "All" ? "menu" : mealCuisine} dishes matched your active ${user.diet.toUpperCase()} / allergen profile in ${user.city}.`}
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleRunMealPlanner(undefined, "All")}
                              className="rounded-lg bg-teal-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-teal-700"
                            >
                              Try Any Safe Cuisine
                            </button>
                            {(mealPlan.suggested_cuisines ?? []).map((sc) => (
                              <button
                                key={sc}
                                type="button"
                                onClick={() => void handleRunMealPlanner(undefined, sc)}
                                className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                              >
                                Try {sc}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Restaurants Grid */}
                {restLoading ? (
                  <div className="rounded-2xl border border-indigo-100 bg-white py-10 text-center text-xs text-slate-500">
                    Loading safe restaurants in {user.city}...
                  </div>
                ) : sortedRestaurants.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-10 text-center text-xs text-slate-500">
                    No exact restaurant matches for these filters in {user.city}.
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {sortedRestaurants.map((rest) => {
                      const isExpanded = expandedRestId === rest.restaurant_id;
                      const isRedacted = rest.description.includes(
                        "[REDACTED_INJECTION]"
                      );
                      return (
                        <div
                          key={rest.restaurant_id}
                          className={`overflow-hidden rounded-2xl border bg-white shadow-sm transition hover:shadow-md ${
                            isExpanded
                              ? "sm:col-span-2 lg:col-span-3 border-indigo-500"
                              : "border-indigo-100"
                          } ${!rest.is_open ? "opacity-80" : ""}`}
                        >
                          <div className="relative h-36 w-full overflow-hidden bg-indigo-50">
                            <img
                              src={rest.image_url || "/images/food/dal-thali.jpg"}
                              alt={rest.name}
                              className="h-full w-full object-cover"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-indigo-950/80 via-indigo-950/20 to-transparent" />
                            <div className="absolute left-3 top-3 flex gap-1.5">
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                                  rest.is_open
                                    ? "bg-teal-600 text-white"
                                    : "bg-rose-600 text-white"
                                }`}
                              >
                                {rest.is_open ? "OPEN NOW" : "CLOSED"}
                              </span>
                            </div>
                            <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between text-white">
                              <div>
                                <div className="text-base font-extrabold leading-tight">
                                  {rest.name}
                                </div>
                                <div className="text-[11px] font-semibold text-teal-200">
                                  FREE DELIVERY ≥₹199 · {rest.cuisine}
                                </div>
                              </div>
                              <span className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-2 py-0.5 text-xs font-extrabold">
                                <Star className="h-3 w-3 fill-white" />
                                {rest.rating}
                              </span>
                            </div>
                          </div>

                          <div className="p-3.5 text-xs">
                            <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                              <span>ETA {rest.delivery_eta_minutes} mins</span>
                              <span className="text-slate-400">
                                {rest.open_hours}
                              </span>
                            </div>
                            <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">
                              {isRedacted
                                ? rest.description.replace(/\[REDACTED_INJECTION\]/g, "").trim() ||
                                  `${rest.cuisine} favourites in ${rest.city}, cooked fresh.`
                                : rest.description}
                            </p>

                            {!isExpanded && rest.matching_dishes.length > 0 && (
                              <div className="mt-3 flex flex-wrap gap-1.5">
                                {rest.matching_dishes.slice(0, 2).map((d) => (
                                  <button
                                    key={d.dish_id}
                                    type="button"
                                    onClick={() => void handleDirectAddDish(d.dish_id)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-100 bg-[#F5F7FF] px-2 py-1 text-[11px] font-semibold text-slate-900 hover:border-teal-500 hover:bg-teal-50"
                                  >
                                    <DietBadge
                                      vegType={d.veg_type}
                                      jainFriendly={d.jain_friendly}
                                    />
                                    <span className="max-w-[125px] truncate">
                                      {d.name}
                                    </span>
                                    <span className="font-bold text-teal-700">
                                      ₹{d.price}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={() => void handleInspectMenu(rest.restaurant_id)}
                              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-white py-2 text-xs font-bold text-indigo-700 hover:border-indigo-600 hover:bg-indigo-50"
                            >
                              {isExpanded
                                ? "Hide Full Menu"
                                : "Explore Menu & Add Items →"}
                            </button>

                            {isExpanded && expandedMenu && (
                              <div className="mt-4 space-y-2.5 border-t border-indigo-100 pt-3">
                                <div className="text-[11px] text-slate-500">
                                  Showing all{" "}
                                  <strong>{expandedMenu.dishes.length}</strong>{" "}
                                  dishes ({expandedMenu.filtered_unsafe_count}{" "}
                                  blocked by your active safety profile)
                                </div>
                                <div className="grid max-h-80 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
                                  {expandedMenu.dishes.map((dish) => (
                                    <div
                                      key={dish.dish_id}
                                      className={`flex items-center justify-between gap-3 rounded-2xl border p-3 ${
                                        dish.safe_for_cart === false
                                          ? "border-rose-200 bg-rose-50/70"
                                          : "border-indigo-100 bg-[#F5F7FF]/60"
                                      }`}
                                    >
                                      <div className="min-w-0 flex-1">
                                        <div className="mb-1 flex flex-wrap items-center gap-1.5">
                                          <DietBadge
                                            vegType={dish.veg_type}
                                            jainFriendly={dish.jain_friendly}
                                          />
                                          {dish.rating >= 4.4 && (
                                            <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-extrabold text-indigo-700">
                                              ★ Top Rated
                                            </span>
                                          )}
                                        </div>
                                        <div className="font-bold text-slate-900">
                                          {dish.name}
                                        </div>
                                        <div className="mt-0.5 text-[11px] font-bold text-slate-700">
                                          ₹{dish.price} ·{" "}
                                          <span className="text-teal-700">
                                            ★ {dish.rating}
                                          </span>{" "}
                                          · {dish.delivery_eta_minutes}m
                                        </div>
                                        <div className="text-[10px] text-slate-500">
                                          Spice {dish.spice_level}/5
                                          {dish.nutrition
                                            ? ` · ${dish.nutrition.calories_kcal} kcal · ${dish.nutrition.protein_g}g protein`
                                            : ""}
                                          {dish.allergens.length > 0
                                            ? ` · Allergens: ${dish.allergens.join(", ")}`
                                            : ""}
                                        </div>
                                        {dish.block_reason && (
                                          <div className="mt-1 text-[10px] font-bold text-rose-700">
                                            Guardrail: {dish.block_reason}
                                          </div>
                                        )}
                                      </div>

                                      <div className="relative flex shrink-0 flex-col items-center">
                                        <img
                                          src={
                                            dish.image_url ||
                                            "/images/food/dal-thali.jpg"
                                          }
                                          alt={dish.name}
                                          className="h-20 w-24 rounded-xl border border-indigo-100 object-cover shadow-sm"
                                        />
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleDirectAddDish(dish.dish_id)
                                          }
                                          className={`-mt-3 inline-flex items-center gap-1 rounded-lg border px-3.5 py-1 text-[11px] font-extrabold shadow ${
                                            dish.safe_for_cart === false
                                              ? "border-rose-300 bg-white text-rose-600 hover:bg-rose-50"
                                              : "border-teal-300 bg-white text-teal-700 hover:bg-teal-50"
                                          }`}
                                        >
                                          {dish.safe_for_cart === false ? (
                                            "TEST BLOCK"
                                          ) : (
                                            <>
                                              <Plus className="h-3 w-3" />
                                              ADD
                                            </>
                                          )}
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>

                                {/* Verified Restaurant Reviews & Live Feedback (+15 pts) */}
                                <div className="space-y-2 rounded-xl border border-indigo-100 bg-[#F5F7FF] p-3 text-[11px]">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1 font-extrabold text-slate-900">
                                      <MessageSquare className="h-3.5 w-3.5 text-indigo-600" />
                                      Verified Reviews ({expandedReviews?.review_count ?? 0} · ★{" "}
                                      {expandedReviews?.average_rating ?? rest.rating})
                                    </span>
                                    <span className="text-[10px] font-bold text-teal-700">
                                      Earn +15 Loyalty Pts per review
                                    </span>
                                  </div>
                                  {expandedReviews && expandedReviews.reviews.length > 0 && (
                                    <div className="max-h-32 space-y-1.5 overflow-y-auto pr-1">
                                      {expandedReviews.reviews.slice(0, 4).map((rev) => (
                                        <div
                                          key={rev.id}
                                          className="rounded-lg border border-indigo-100 bg-white px-2.5 py-1.5"
                                        >
                                          <div className="flex items-center justify-between font-bold text-slate-800">
                                            <span>
                                              {rev.user_name}{" "}
                                              <span className="ml-1 rounded bg-teal-50 px-1 text-[9px] text-teal-700">
                                                Verified
                                              </span>
                                            </span>
                                            <span className="text-teal-700">★ {rev.rating}/5</span>
                                          </div>
                                          <p className="mt-0.5 text-[10px] text-slate-600">
                                            {rev.comment}
                                          </p>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                    <select
                                      value={reviewRating}
                                      onChange={(e) => setReviewRating(Number(e.target.value))}
                                      aria-label="Review star rating"
                                      className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-800"
                                    >
                                      {[5, 4, 3, 2, 1].map((n) => (
                                        <option key={n} value={n}>
                                          {n} ★
                                        </option>
                                      ))}
                                    </select>
                                    <input
                                      value={reviewComment}
                                      onChange={(e) => setReviewComment(e.target.value)}
                                      placeholder="Write a review on freshness, spice, or packaging..."
                                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] text-slate-900"
                                    />
                                    <button
                                      type="button"
                                      disabled={reviewBusy || reviewComment.trim().length < 3}
                                      onClick={() => void handleSubmitReview(rest.restaurant_id)}
                                      className="rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                                    >
                                      {reviewBusy ? "Posting..." : "Post Review"}
                                    </button>
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ==================== TAB 2: GENIE AI CHAT ==================== */}
            {activeTab === "chat" && (
              <div className="flex flex-1 flex-col rounded-2xl border border-indigo-100 bg-white shadow-sm">
                <div className="border-b border-indigo-100 p-3.5">
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-[#F5F7FF] px-3 py-1.5 text-[11px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-700">
                        Genie Context:{" "}
                        <strong className="text-indigo-700">{user.city}</strong> ·{" "}
                        <strong className="uppercase text-teal-700">{user.diet}</strong> · Allergens:{" "}
                        <strong className="text-rose-600">
                          {user.allergens.join(", ") || "none"}
                        </strong>{" "}
                        · Budget <strong>₹{user.budget}</strong>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(["en", "hi", "te"] as const).map((lang) => (
                        <button
                          key={lang}
                          type="button"
                          onClick={() => setChatLang(lang)}
                          className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                            chatLang === lang
                              ? "bg-indigo-600 text-white"
                              : "border border-indigo-200 bg-white text-slate-600 hover:border-indigo-400"
                          }`}
                        >
                          {lang === "en" ? "EN" : lang === "hi" ? "Hinglish" : "Telugu"}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          setVoiceReplies((v) => {
                            const next = !v;
                            voiceRepliesRef.current = next;
                            if (next) {
                              unlockSpeechSynthesis();
                            } else if (typeof window !== "undefined" && "speechSynthesis" in window) {
                              window.speechSynthesis.cancel();
                            }
                            return next;
                          });
                        }}
                        title={voiceReplies ? "Mute voice replies" : "Read replies aloud"}
                        aria-label={voiceReplies ? "Mute voice replies" : "Enable voice replies"}
                        className={`ml-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          voiceReplies
                            ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                            : "border-indigo-200 bg-white text-slate-600"
                        }`}
                      >
                        {voiceReplies ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
                        {voiceReplies ? "Voice On" : "Voice Off"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleNewChat()}
                        className="ml-1 inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-white px-2.5 py-0.5 text-[10px] font-bold text-indigo-700 hover:bg-indigo-50"
                      >
                        <Plus className="h-3 w-3" />
                        New Chat
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowHistoryList((v) => !v)}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                          showHistoryList
                            ? "border-indigo-600 bg-indigo-600 text-white"
                            : "border-indigo-200 bg-white text-slate-700 hover:bg-indigo-50"
                        }`}
                      >
                        <History className="h-3 w-3" />
                        History ({conversationsList.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowProfileEditor(true)}
                        className="ml-1 font-bold text-indigo-700 hover:underline"
                      >
                        Change Profile
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowEngDiagnostics((v) => !v)}
                        title="Open AI Engine & MCP Diagnostics"
                        className={`ml-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          llmStatus?.verified
                            ? "border-teal-300 bg-teal-50 text-teal-800"
                            : "border-indigo-200 bg-white text-slate-600 hover:border-indigo-400"
                        }`}
                      >
                        <ShieldCheck className="h-3 w-3" />
                        {llmStatus?.verified ? `LLM Active (${llmStatus.activeModel})` : "Engine"}
                      </button>
                    </div>
                  </div>

                  {showEngDiagnostics && (
                    <div className="mb-2.5 rounded-xl border border-indigo-200 bg-[#FAFBFD] p-3 text-xs">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="font-bold text-slate-900">
                          Engineering Diagnostics (Live Model &amp; MCP Status)
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={probingLlm}
                            onClick={() => void handleRunLlmProbe()}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                          >
                            <RefreshCw className={`h-3 w-3 ${probingLlm ? "animate-spin" : ""}`} />
                            {probingLlm ? "Probing..." : "Verify Live LLM"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowEngDiagnostics(false)}
                            className="text-slate-400 hover:text-slate-700"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="grid gap-1.5 text-[11px] text-slate-600 sm:grid-cols-2">
                        <div>
                          <strong>Verified State:</strong>{" "}
                          <span className={llmStatus?.verified ? "font-bold text-teal-700" : "font-semibold text-slate-700"}>
                            {llmStatus?.verified
                              ? `LLM Active (${llmStatus.activeModel})`
                              : llmStatus?.configured
                                ? "Key Present — Click Verify Live LLM"
                                : "Deterministic Backup Engine (No Cloud Key in .env)"}
                          </span>
                        </div>
                        <div>
                          <strong>MCP Protocol:</strong> 18 Tools Active (Zero-Trust Guardrails)
                        </div>
                        <div className="sm:col-span-2">
                          <strong>Setup:</strong> Configure <code>GOOGLE_GENERATIVE_AI_API_KEY</code> (Google AI Studio) or{" "}
                          <code>OPENAI_API_KEY</code> / local <code>OPENAI_BASE_URL</code> inside backend <code>.env</code> and restart server.
                          {llmStatus?.lastError && (
                            <span className="ml-2 text-rose-600">Last error: {llmStatus.lastError}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {showHistoryList && (
                    <div className="mb-2.5 rounded-xl border border-indigo-200 bg-[#FAFBFD] p-2.5 text-xs">
                      <div className="mb-1.5 flex items-center justify-between font-bold text-slate-700">
                        <span>Saved Conversations</span>
                        <button
                          type="button"
                          onClick={() => setShowHistoryList(false)}
                          className="text-slate-400 hover:text-slate-700"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {conversationsList.length === 0 ? (
                        <div className="py-2 text-[11px] text-slate-500">
                          No saved chats yet. Start chatting below and your conversation will be saved automatically.
                        </div>
                      ) : (
                        <div className="grid max-h-40 gap-1.5 overflow-y-auto sm:grid-cols-2">
                          {conversationsList.map((c) => (
                            <div
                              key={c.id}
                              className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
                                activeConversationId === c.id
                                  ? "border-indigo-500 bg-indigo-50"
                                  : "border-indigo-100 bg-white hover:border-indigo-300"
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => void handleSelectConversation(c.id)}
                                className="min-w-0 flex-1 text-left"
                              >
                                <div className="truncate font-bold text-slate-900">{c.title}</div>
                                <div className="truncate text-[10px] text-slate-500">
                                  {c.messageCount} msgs · {c.language.toUpperCase()}
                                  {c.lastMessage ? ` · ${c.lastMessage}` : ""}
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteConversation(c.id)}
                                aria-label="Delete conversation"
                                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {usuals.length > 0 && (
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50 to-teal-50 px-3.5 py-2.5 text-xs">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={getDishImageUrl(usuals[0].dishName)}
                          alt={usuals[0].dishName}
                          className="h-10 w-12 rounded-xl border border-indigo-200 object-cover"
                        />
                        <span className="text-slate-900">
                          Your usual from{" "}
                          <strong>{usuals[0].restaurantName}</strong>:{" "}
                          <strong>{usuals[0].dishName}</strong> (₹
                          {usuals[0].lastPrice})?
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleSendPrompt(
                            `Order my usual ${usuals[0].dishName} from ${usuals[0].restaurantName}`
                          )
                        }
                        className="rounded-xl bg-indigo-600 px-3 py-1.5 font-bold text-white shadow-sm hover:bg-indigo-700"
                      >
                        Reorder Usual
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {computeDynamicChips(messages, chatLang, orders.length, false).map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => handleSendPrompt(prompt)}
                        className="rounded-full border border-indigo-200 bg-[#F5F7FF] px-3 py-1 font-semibold text-slate-700 hover:border-indigo-600 hover:bg-indigo-50 hover:text-indigo-700"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex-1 space-y-4 overflow-y-auto p-4 max-h-[64vh] min-h-[380px] bg-[#FAFBFD]">
                  {messages.length === 0 && (
                    <div className="flex flex-col items-center justify-center py-10 text-center text-xs text-slate-500">
                      <img
                        src="/images/services/genie-ai.svg"
                        alt="Twiggy Genie"
                        className="mb-3 h-20 w-24 rounded-2xl shadow-sm"
                      />
                      <div className="font-bold text-slate-900">
                        Ask Genie in English, Hinglish, Hindi, or Telugu
                      </div>
                      <div className="mt-1 max-w-md">
                        Every search, dietary check, cart edit, and order confirmation runs safely on the backend.
                      </div>
                    </div>
                  )}

                  {messages.map((m, mIdx) => {
                    const toolParts = m.parts.filter(isToolUIPart);
                    const toolOutputs = toolParts.map((part) => ({
                      toolName: getToolOrDynamicToolName(part),
                      output: "output" in part ? part.output : undefined,
                    }));
                    const plainMsgText = m.parts
                      .filter((p): p is { type: "text"; text: string } => p.type === "text")
                      .map((p) => p.text)
                      .join("\n")
                      .trim();
                    const isLastAssistant =
                      m.role === "assistant" &&
                      mIdx === messages.length - 1;
                    const hasConsequentialAction = toolOutputs.some((t) => {
                      const out = t.output as { isError?: boolean } | undefined;
                      return (
                        (t.toolName === "place_order" || t.toolName === "cancel_order") &&
                        !out?.isError
                      );
                    });
                    const showTrace = Boolean(expandedTraceIds[m.id]);

                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${
                          m.role === "user" ? "items-end" : "items-start"
                        }`}
                      >
                        <div
                          className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
                            m.role === "user"
                              ? "bg-indigo-600 font-semibold text-white"
                              : "border border-indigo-100 bg-white text-slate-900"
                          }`}
                        >
                          {m.parts.map((part, idx) => {
                            if (part.type === "text") {
                              return (
                                <ChatMessageBody
                                  key={idx}
                                  text={part.text}
                                  isUser={m.role === "user"}
                                  toolOutputs={toolOutputs}
                                  onQuickAddDish={(dishId) => void handleDirectAddDish(dishId)}
                                  onApplyMealPlan={(items) => void handleApplyMealPlan(items)}
                                />
                              );
                            }
                            return null;
                          })}

                          {m.role === "assistant" && (
                            <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-indigo-50 pt-2 text-[11px] text-slate-500">
                              <button
                                type="button"
                                onClick={() => handleCopyMessage(m.id, plainMsgText)}
                                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 hover:bg-indigo-50 hover:text-indigo-700"
                              >
                                {copiedMsgId === m.id ? (
                                  <>
                                    <Check className="h-3 w-3 text-teal-600" />
                                    <span className="text-teal-700 font-semibold">Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>

                              {isLastAssistant && !isChatBusy && !hasConsequentialAction && (
                                <button
                                  type="button"
                                  onClick={() => void regenerate()}
                                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 hover:bg-indigo-50 hover:text-indigo-700"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  <span>Retry</span>
                                </button>
                              )}

                              {hasConsequentialAction && (
                                <span className="text-[10px] font-medium text-teal-700">
                                  Action finalized (retry disabled to prevent duplicates)
                                </span>
                              )}

                              {toolOutputs.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedTraceIds((prev) => ({
                                      ...prev,
                                      [m.id]: !prev[m.id],
                                    }))
                                  }
                                  className="ml-auto inline-flex items-center gap-1 rounded-md border border-indigo-100 bg-[#F5F7FF] px-2 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100"
                                >
                                  {showTrace ? (
                                    <ChevronUp className="h-3 w-3" />
                                  ) : (
                                    <ChevronDown className="h-3 w-3" />
                                  )}
                                  Engineering Tool Trace ({toolOutputs.length})
                                </button>
                              )}
                            </div>
                          )}

                          {showTrace && toolOutputs.length > 0 && (
                            <div className="mt-2 space-y-1.5 rounded-xl border border-slate-200 bg-slate-900 p-2.5 text-[10px] font-mono text-slate-200">
                              {toolOutputs.map((t, tidx) => (
                                <div key={`${m.id}-tr-${tidx}`} className="border-b border-slate-800 pb-1 last:border-b-0 last:pb-0">
                                  <div className="font-bold text-teal-300">/mcp::{t.toolName}</div>
                                  <pre className="mt-0.5 max-h-28 overflow-auto whitespace-pre-wrap text-[10px] text-slate-300">
                                    {JSON.stringify(t.output, null, 2)}
                                  </pre>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {isChatBusy && (
                    <div className="flex items-start">
                      <div className="inline-flex items-center gap-2 rounded-2xl border border-indigo-100 bg-white px-4 py-2.5 text-xs font-semibold text-indigo-700 shadow-sm">
                        <span className="h-2 w-2 animate-pulse rounded-full bg-indigo-600" />
                        Genie is thinking...
                      </div>
                    </div>
                  )}

                  {error && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                      {error.message}
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                {(voiceListening || voiceTranscribing || voiceStatus) && (
                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 border-t px-3.5 py-1.5 text-[11px] font-semibold ${
                      voiceListening || voiceTranscribing
                        ? "border-teal-200 bg-teal-50 text-teal-800"
                        : "border-indigo-100 bg-[#F5F7FF] text-slate-600"
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      {voiceListening && (
                        <div className="flex h-3 w-12 shrink-0 items-center overflow-hidden rounded-full bg-teal-200/70 p-0.5">
                          <div
                            className="h-full rounded-full bg-teal-600 transition-all duration-100"
                            style={{ width: `${Math.max(10, voiceLevel)}%` }}
                          />
                        </div>
                      )}
                      <span className="truncate">{voiceStatus}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {chatLang === "en" && (
                        <button
                          type="button"
                          onClick={() =>
                            setVoiceDialect((d) => (d === "en-IN" ? "en-US" : "en-IN"))
                          }
                          className="rounded border border-indigo-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 hover:bg-indigo-50"
                          title="Switch English speech dialect"
                        >
                          {voiceDialect}
                        </button>
                      )}
                      {audioDevices.length > 1 && (
                        <select
                          aria-label="Select microphone device"
                          value={selectedMicId}
                          onChange={(e) => setSelectedMicId(e.target.value)}
                          className="max-w-[140px] rounded border border-indigo-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700"
                        >
                          {audioDevices.map((d) => (
                            <option key={d.deviceId} value={d.deviceId}>
                              {d.label}
                            </option>
                          ))}
                        </select>
                      )}
                      {!voiceListening && !voiceTranscribing && (
                        <button
                          type="button"
                          onClick={() => setVoiceStatus(null)}
                          className="font-bold text-indigo-700 hover:underline"
                        >
                          Dismiss
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSendPrompt(chatInput);
                  }}
                  className="flex min-w-0 flex-wrap gap-2 rounded-b-2xl border-t border-indigo-100 bg-white p-3 sm:flex-nowrap"
                >
                  <input
                    ref={chatInputRef}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={
                      chatLang === "hi"
                        ? 'e.g. "Kuch spicy 300 ke andar 30 min mein" or "Haan order kar do"'
                        : chatLang === "te"
                          ? 'e.g. "4 mandi ki 900 lo plan chey" or "Rider ekkada undi"'
                          : 'e.g. "Hey, what are you doing?", "Compare options", or "Spicy biryani under ₹350"'
                    }
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:border-indigo-600 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setVoiceAutoSend((v) => !v)}
                    title={
                      voiceAutoSend
                        ? "Voice submits immediately — click to edit voice transcript before sending"
                        : "Voice fills box so you can edit before sending"
                    }
                    className="inline-flex shrink-0 items-center whitespace-nowrap rounded-xl border border-indigo-200 bg-white px-2.5 py-2 text-[10px] font-bold text-slate-600 hover:border-indigo-400"
                  >
                    {voiceAutoSend ? "Voice: Auto-Send" : "Voice: Review First"}
                  </button>
                  <button
                    type="button"
                    disabled={voiceTranscribing}
                    onClick={() => handleToggleVoice(false)}
                    aria-label="Voice order microphone"
                    title={
                      voiceTranscribing
                        ? "Transcribing audio..."
                        : voiceListening
                          ? "Stop recording"
                          : `Speak in ${chatLang === "hi" ? "Hindi/Hinglish" : chatLang === "te" ? "Telugu" : "English"}`
                    }
                    className={`inline-flex shrink-0 items-center justify-center rounded-xl border px-3 py-2.5 text-xs font-bold transition disabled:opacity-50 ${
                      voiceListening
                        ? "border-rose-500 bg-rose-50 text-rose-600 animate-pulse"
                        : "border-indigo-200 bg-[#F5F7FF] text-indigo-700 hover:border-indigo-600"
                    }`}
                  >
                    {voiceListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </button>
                  {isChatBusy ? (
                    <button
                      type="button"
                      onClick={() => stop()}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-rose-700"
                    >
                      <Square className="h-3.5 w-3.5" />
                      Stop
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!chatInput.trim()}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Send
                    </button>
                  )}
                </form>
              </div>
            )}

            {/* ==================== TAB 3: DEDICATED ORDERS & LIVE TRACKING SECTION ==================== */}
            {activeTab === "orders" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-100 bg-white px-4 py-3 text-xs shadow-sm">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">
                      Live Order Tracking &amp; Order History
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      {activeInFlightOrder
                        ? `1 active delivery in transit · ${orders.length} total order${orders.length === 1 ? "" : "s"}`
                        : `${orders.length} completed or past order${orders.length === 1 ? "" : "s"}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                        sseConnected
                          ? "bg-teal-50 text-teal-700"
                          : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          sseConnected ? "bg-teal-500 animate-pulse" : "bg-rose-500"
                        }`}
                      />
                      {sseConnected ? "Real-Time Sync" : "Reconnecting"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab("delivery")}
                      className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                    >
                      <Store className="h-3.5 w-3.5" />
                      Browse Food
                    </button>
                  </div>
                </div>

                {!spotlightOrder ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center text-xs text-slate-500 shadow-sm">
                    No orders placed yet. Explore restaurants in{" "}
                    <button
                      type="button"
                      onClick={() => setActiveTab("delivery")}
                      className="font-bold text-indigo-600 hover:underline"
                    >
                      Food Delivery
                    </button>{" "}
                    or ask{" "}
                    <button
                      type="button"
                      onClick={() => setActiveTab("chat")}
                      className="font-bold text-teal-600 hover:underline"
                    >
                      Genie AI
                    </button>{" "}
                    to place a safe order!
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Full Dedicated Spotlight Tracker */}
                    <OrderTracker
                      order={spotlightOrder}
                      onCancel={handleCancelOrder}
                      onOpenSupport={(oid) => {
                        setSupportOrderId(oid);
                        setActiveTab("support");
                      }}
                      onReorder={(ord) => void handleReorder(ord)}
                      cancelling={cancellingId === spotlightOrder.order_id}
                      liveRoutePct={liveRiderProgress[spotlightOrder.order_id]}
                      liveConnected={sseConnected}
                    />

                    {/* Detailed Tax Receipt & Delivery Metadata */}
                    <div className="rounded-2xl border border-indigo-100 bg-white p-4 text-xs shadow-sm">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-indigo-50 pb-2.5">
                        <div className="flex items-center gap-2 font-extrabold text-slate-900">
                          <Receipt className="h-4 w-4 text-indigo-600" />
                          <span>Order Receipt &amp; Items · #{spotlightOrder.order_id.slice(-8)}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleReorder(spotlightOrder)}
                          className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Reorder Items
                        </button>
                      </div>

                      <div className="grid gap-4 md:grid-cols-2">
                        <div className="space-y-2">
                          {spotlightOrder.items.map((item) => (
                            <div
                              key={`${spotlightOrder.order_id}-${item.dish_id}-${item.added_by}`}
                              className="flex items-center justify-between gap-2.5 rounded-xl border border-indigo-50 bg-[#FAFBFD] px-3 py-2"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                {item.image_url && (
                                  <img
                                    src={item.image_url}
                                    alt={item.dish_name}
                                    className="h-9 w-11 shrink-0 rounded-lg object-cover"
                                  />
                                )}
                                <div className="min-w-0">
                                  <div className="truncate font-bold text-slate-900">
                                    {item.quantity}× {item.dish_name}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    Added by {item.added_by} · ₹{item.unit_price} each
                                  </div>
                                </div>
                              </div>
                              <span className="shrink-0 whitespace-nowrap font-bold text-slate-900">
                                ₹{item.unit_price * item.quantity}
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-col justify-between rounded-xl border border-indigo-100 bg-[#F5F7FF] p-3.5">
                          <div className="space-y-1.5 text-[11px] text-slate-600">
                            <div className="flex justify-between">
                              <span>Item Subtotal</span>
                              <span className="font-semibold text-slate-900">₹{spotlightOrder.subtotal}</span>
                            </div>
                            <div className="flex justify-between">
                              <span>Delivery Partner Fee</span>
                              <span className="font-semibold text-slate-900">
                                {spotlightOrder.delivery_fee === 0 ? "FREE" : `₹${spotlightOrder.delivery_fee}`}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span>CGST (2.5%) + SGST (2.5%)</span>
                              <span className="font-semibold text-slate-900">
                                ₹{spotlightOrder.cgst} + ₹{spotlightOrder.sgst}
                              </span>
                            </div>
                            {(spotlightOrder.loyalty_discount ?? 0) > 0 && (
                              <div className="flex justify-between text-teal-700">
                                <span>Loyalty Discount</span>
                                <span className="font-bold">-₹{spotlightOrder.loyalty_discount}</span>
                              </div>
                            )}
                            <div className="flex justify-between border-t border-indigo-200 pt-2 text-xs font-extrabold text-slate-900">
                              <span>Total Paid</span>
                              <span>₹{spotlightOrder.total_amount}</span>
                            </div>
                          </div>

                          <div className="mt-3 border-t border-indigo-100 pt-2.5 text-[11px] text-slate-600">
                            <div className="flex items-start gap-1.5">
                              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
                              <span>
                                <strong className="text-slate-900">Dropoff:</strong>{" "}
                                {spotlightOrder.delivery_address}
                              </span>
                            </div>
                            {spotlightOrder.delivery_instructions && (
                              <div className="mt-1 text-indigo-700">
                                <strong>Note:</strong> {spotlightOrder.delivery_instructions}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* All Orders Switcher */}
                    {orders.length > 1 && (
                      <div className="rounded-2xl border border-indigo-100 bg-white p-4 text-xs shadow-sm">
                        <div className="mb-3 flex items-center justify-between">
                          <h3 className="font-extrabold text-slate-900">
                            All Orders ({orders.length})
                          </h3>
                          <span className="text-[11px] text-slate-500">
                            Select any order to inspect its route map &amp; receipt
                          </span>
                        </div>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          {orders.map((ord) => {
                            const selected = ord.order_id === spotlightOrder.order_id;
                            const activeOrderFlag =
                              ord.status !== "DELIVERED" && ord.status !== "CANCELLED";
                            return (
                              <div
                                key={ord.order_id}
                                role="button"
                                tabIndex={0}
                                onClick={() => setSelectedTrackOrderId(ord.order_id)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    setSelectedTrackOrderId(ord.order_id);
                                  }
                                }}
                                className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 transition ${
                                  selected
                                    ? "border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-200"
                                    : "border-slate-200 bg-[#FAFBFD] hover:border-indigo-300"
                                }`}
                              >
                                <div className="flex min-w-0 items-center gap-2.5">
                                  {ord.items[0]?.image_url && (
                                    <img
                                      src={ord.items[0].image_url}
                                      alt={ord.items[0].dish_name}
                                      className="h-11 w-12 shrink-0 rounded-lg object-cover"
                                    />
                                  )}
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span className="truncate font-extrabold text-slate-900">
                                        {ord.restaurant_name}
                                      </span>
                                      {activeOrderFlag && (
                                        <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-teal-500" />
                                      )}
                                    </div>
                                    <div className="mt-0.5 truncate text-[11px] text-slate-500">
                                      {ord.items.map((i) => `${i.quantity}× ${i.dish_name}`).join(", ")}
                                    </div>
                                    <div className="mt-1 flex items-center gap-2 text-[10px]">
                                      <span className="font-mono font-bold text-indigo-700">
                                        {ord.status.replace(/_/g, " ")}
                                      </span>
                                      <span className="font-bold text-slate-900">
                                        · ₹{ord.total_amount}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleReorder(ord);
                                  }}
                                  title="Reorder"
                                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-indigo-700 hover:bg-indigo-50"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  Reorder
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ==================== TAB 4: SUPPORT TEAM (TWIGGY CARE) ==================== */}
            {activeTab === "support" && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-indigo-100 bg-white p-5 text-xs shadow-sm">
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-white">
                        <Headphones className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-sm font-extrabold text-slate-900">
                          Twiggy Care · 24×7 Support Team
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Live order tracking help, allergy safety escalations,
                          delivery instructions &amp; instant refund desk.
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-teal-50 px-2.5 py-1 text-[10px] font-bold text-teal-700">
                      SLA &lt; 2 mins
                    </span>
                  </div>

                  <form onSubmit={handleCreateSupportTicket} className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block font-semibold text-slate-600">
                          Related Order
                        </label>
                        <select
                          value={supportOrderId || orders[0]?.order_id || ""}
                          onChange={(e) => setSupportOrderId(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900"
                        >
                          {orders.length === 0 ? (
                            <option value="">General Inquiry (No order yet)</option>
                          ) : (
                            orders.map((o) => (
                              <option key={o.order_id} value={o.order_id}>
                                #{o.order_id.slice(-8)} · {o.restaurant_name} (₹
                                {o.total_amount} · {o.status})
                              </option>
                            ))
                          )}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold text-slate-600">
                          Issue Category
                        </label>
                        <select
                          value={supportCategory}
                          onChange={(e) => setSupportCategory(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900"
                        >
                          {SUPPORT_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block font-semibold text-slate-600">
                        Describe your request for the Support Team
                      </label>
                      <textarea
                        rows={3}
                        value={supportMessage}
                        onChange={(e) => setSupportMessage(e.target.value)}
                        required
                        placeholder="e.g. Please ask the delivery partner to call at the security gate, or check where my rider has reached."
                        className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="submit"
                        disabled={supportBusy || !supportMessage.trim()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                      >
                        <Headphones className="h-3.5 w-3.5" />
                        {supportBusy ? "Submitting..." : "Send to Support Team"}
                      </button>
                      <button
                        type="button"
                        disabled={supportBusy || orders.length === 0}
                        onClick={() => void handleQuickRefundCheck()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-teal-300 bg-teal-50 px-4 py-2.5 font-bold text-teal-800 hover:bg-teal-100 disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Instant Refund / Cancel Check
                      </button>
                    </div>
                  </form>
                </div>

                {/* Support Ticket History */}
                <div className="rounded-2xl border border-indigo-100 bg-white p-4 text-xs shadow-sm">
                  <div className="mb-2.5 font-extrabold text-slate-900">
                    Your Support Tickets ({supportTickets.length})
                  </div>
                  {supportTickets.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 py-6 text-center text-slate-500">
                      No support tickets yet. Submit a query above to connect with
                      Twiggy Care.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {supportTickets.map((t) => (
                        <div
                          key={t.id}
                          className="rounded-xl border border-indigo-100 bg-[#F5F7FF] p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-slate-900">
                              {t.category}
                              {t.orderId ? ` · Order #${t.orderId.slice(-8)}` : ""}
                            </span>
                            <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-extrabold text-teal-800">
                              {t.status}
                            </span>
                          </div>
                          <div className="mt-1 text-slate-600">
                            <strong>You:</strong> {t.message}
                          </div>
                          <div className="mt-1.5 rounded-lg bg-white px-2.5 py-2 text-indigo-900 border border-indigo-100">
                            <strong>Twiggy Care:</strong> {t.resolution}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* DEDICATED SLIDE-OVER CART & CHECKOUT DRAWER (Triggered from Top Header Cart Button) */}
      {cartOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/55 backdrop-blur-[2px]"
          onClick={() => setCartOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Your Cart and Checkout"
        >
          <aside
            className="flex h-full w-full max-w-md flex-col border-l border-indigo-100 bg-white text-xs shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 px-4 py-3.5">
              <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <ShoppingBag className="h-4 w-4 text-indigo-600" />
                <span>
                  Your Cart{" "}
                  {totalCartItems > 0 ? `(${totalCartItems})` : ""}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {cart && cart.items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleClearCart()}
                    className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[10px] font-bold text-rose-700 hover:bg-rose-100"
                  >
                    Clear Cart
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleShareGroup}
                  className="inline-flex items-center gap-1 rounded-full border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                >
                  <Users className="h-3.5 w-3.5" />
                  {cart?.share_code ? "Group Active" : "Share Group"}
                </button>
                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                  aria-label="Close Cart Drawer"
                  className="rounded-full border border-slate-200 bg-slate-100 p-1.5 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4">

              {groupUrl && (
                <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-[11px]">
                  <span className="truncate font-mono font-semibold text-teal-800">
                    {groupUrl}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(groupUrl);
                        setCopiedLink(true);
                        setTimeout(() => setCopiedLink(false), 2000);
                      }}
                      className="rounded-lg bg-white p-1 text-teal-700 shadow-sm"
                      title="Copy Group Link"
                    >
                      {copiedLink ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <a
                      href={`/group/${cart!.share_code}`}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg bg-white p-1 text-teal-700 shadow-sm"
                      title="Open Friend Tab"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleRotateGroupLink()}
                      className="rounded-lg bg-white p-1 text-indigo-700 shadow-sm"
                      title="Rotate Group Link (invalidate old URL)"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRevokeGroupLink()}
                      className="rounded-lg bg-white p-1 text-rose-700 shadow-sm"
                      title="Revoke Group Link"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {cart && (
                <div className="mb-3 rounded-xl border border-indigo-100 bg-[#F5F7FF] p-2.5 text-[11px]">
                  <div className="mb-1 flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-600">
                      Active Safety Lock:
                    </span>
                    <span className="rounded-full bg-teal-100 px-2 py-0.5 font-extrabold uppercase text-teal-800">
                      {cart.effective_group_constraints.diet}
                    </span>
                    {cart.effective_group_constraints.allergens.map((a) => (
                      <span
                        key={a}
                        className="rounded-full bg-rose-100 px-2 py-0.5 font-bold text-rose-700"
                      >
                        no-{a}
                      </span>
                    ))}
                  </div>
                  <div className="text-slate-500">
                    Members:{" "}
                    {cart.effective_group_constraints.participants
                      .map((p) => `${p.guest_name} (${p.diet})`)
                      .join(" · ")}
                  </div>
                </div>
              )}

              {cart?.has_group_conflicts && (
                <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-2.5 text-[11px] text-rose-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <div>
                    <strong>Checkout Locked:</strong> A joining friend tightened
                    diet/allergen rules. Remove flagged items below first.
                  </div>
                </div>
              )}

              {!cart || cart.items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 px-4 py-10 text-center text-slate-500">
                  <div>Your cart is empty. Add items from Food Delivery or ask Genie AI!</div>
                  <button
                    type="button"
                    onClick={() => {
                      setCartOpen(false);
                      setActiveTab("delivery");
                    }}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700"
                  >
                    <Store className="h-3.5 w-3.5" />
                    Explore Restaurants
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {cart.restaurant && (
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                      <span>{cart.restaurant.name}</span>
                      <span className="text-teal-700">
                        ETA {cart.delivery_eta_minutes ?? "—"} mins
                      </span>
                    </div>
                  )}

                  {cart.items.map((item) => (
                    <div
                      key={item.item_id}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2.5 ${
                        item.conflict_reason
                          ? "border-rose-300 bg-rose-50"
                          : "border-indigo-100 bg-[#F5F7FF]"
                      }`}
                    >
                      {item.image_url && (
                        <img
                          src={item.image_url}
                          alt={item.name}
                          className="h-12 w-14 shrink-0 rounded-lg border border-indigo-100 object-cover"
                        />
                      )}
                      <div className="min-w-[140px] flex-1">
                        <div className="truncate font-bold text-slate-900">
                          {item.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          <span className="whitespace-nowrap">
                            ₹{item.unit_price} × {item.quantity} = ₹
                            {item.line_total}
                          </span>
                          <span className="whitespace-nowrap rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                            by {item.added_by}
                          </span>
                        </div>
                        {item.conflict_reason && (
                          <div className="mt-1 space-y-1">
                            <div className="text-[10px] font-bold text-rose-700">
                              {item.conflict_reason}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void handleFindSubstitutes(
                                  item.dish_id,
                                  item.name,
                                  item.added_by
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-white px-2 py-0.5 text-[10px] font-bold text-indigo-700 hover:bg-indigo-50"
                            >
                              <Sparkles className="h-2.5 w-2.5" />
                              Find Safe Substitute
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Find safe substitute for ${item.name}`}
                          title="Find safe substitute in same city"
                          onClick={() =>
                            void handleFindSubstitutes(
                              item.dish_id,
                              item.name,
                              item.added_by
                            )
                          }
                          className="rounded-lg border border-indigo-200 bg-white p-1.5 text-indigo-600 hover:bg-indigo-50"
                        >
                          <RefreshCw className="h-3 w-3" />
                        </button>
                        {!item.conflict_reason && (
                          <>
                            <button
                              type="button"
                              aria-label={`Decrease quantity of ${item.name}`}
                              onClick={() =>
                                handleCartQty(
                                  item.dish_id,
                                  item.quantity - 1,
                                  item.added_by
                                )
                              }
                              className="h-6 w-6 rounded-lg border border-slate-300 bg-white font-bold text-slate-700 hover:bg-slate-100"
                            >
                              -
                            </button>
                            <button
                              type="button"
                              aria-label={`Increase quantity of ${item.name}`}
                              onClick={() =>
                                handleCartQty(
                                  item.dish_id,
                                  item.quantity + 1,
                                  item.added_by
                                )
                              }
                              className="flex h-6 w-6 items-center justify-center rounded-lg border border-teal-300 bg-white font-bold text-teal-700 hover:bg-teal-50"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          aria-label={`Remove ${item.name}`}
                          onClick={() =>
                            handleCartQty(item.dish_id, 0, item.added_by)
                          }
                          className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50"
                          title="Remove Item"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}

                  {/* Select Delivery Address */}
                  <div className="space-y-2 rounded-xl border border-indigo-100 bg-[#F5F7FF] p-3">
                    <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-slate-900">
                      <MapPin className="h-3.5 w-3.5 text-indigo-600" />
                      Select Delivery Address ({user.city})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {cityPresets.map((preset) => {
                        const active = user.address === preset.address;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            disabled={savingAddress}
                            onClick={() =>
                              void handleUpdateDeliveryAddress(preset.address)
                            }
                            className={`rounded-full border px-2.5 py-1 text-[10px] font-bold transition ${
                              active
                                ? "border-indigo-600 bg-indigo-600 text-white"
                                : "border-indigo-200 bg-white text-slate-700 hover:border-indigo-400"
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        value={customAddress}
                        onChange={(e) => setCustomAddress(e.target.value)}
                        placeholder="Enter custom delivery address..."
                        className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] text-slate-900 focus:border-indigo-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={savingAddress || !customAddress.trim()}
                        onClick={() =>
                          void handleUpdateDeliveryAddress(customAddress)
                        }
                        className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                      >
                        {savingAddress ? "..." : "Set"}
                      </button>
                    </div>
                  </div>

                  {/* Sustainable EV Delivery, Instructions & Eco Cutlery Toggle */}
                  <div className="space-y-2 rounded-xl border border-indigo-100 bg-[#F5F7FF] p-3 text-[11px]">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1 font-extrabold text-slate-900">
                        <Leaf className="h-3.5 w-3.5 text-teal-600" />
                        Sustainable Delivery
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={prefsBusy}
                          onClick={() =>
                            void handleUpdateCartPreferences({
                              prefer_ev_delivery: !preferEv,
                            })
                          }
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            preferEv
                              ? "bg-teal-600 text-white"
                              : "border border-slate-300 bg-white text-slate-600"
                          }`}
                        >
                          {preferEv ? "EV Scooter ✓" : "Any Rider"}
                        </button>
                        <button
                          type="button"
                          disabled={prefsBusy}
                          onClick={() =>
                            void handleUpdateCartPreferences({
                              no_cutlery_default: !noCutlery,
                            })
                          }
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            noCutlery
                              ? "bg-teal-600 text-white"
                              : "border border-slate-300 bg-white text-slate-600"
                          }`}
                        >
                          {noCutlery ? "No Cutlery ✓" : "Send Cutlery"}
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-semibold text-teal-800">
                      <span>
                        Est. CO2 saved:{" "}
                        <strong>
                          {cart.sustainability?.estimated_co2_saved_grams ??
                            (preferEv ? 180 : 0) + (noCutlery ? 45 : 0)}
                          g CO2e
                        </strong>
                      </span>
                      {cart.nutrition_summary && (
                        <span className="text-indigo-700">
                          Cart Nutrition: {cart.nutrition_summary.total_calories_kcal} kcal ·{" "}
                          {cart.nutrition_summary.total_protein_g}g protein
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {["Leave at door", "Call on arrival", "Don't ring bell"].map(
                        (opt) => (
                          <button
                            key={opt}
                            type="button"
                            disabled={prefsBusy}
                            onClick={() =>
                              void handleUpdateCartPreferences({
                                delivery_instructions: opt,
                              })
                            }
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              deliveryInstruction === opt
                                ? "border-indigo-600 bg-indigo-600 text-white"
                                : "border-indigo-200 bg-white text-slate-600 hover:border-indigo-400"
                            }`}
                          >
                            {opt}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  {/* Explicit Budget Overrun Authorization Banner */}
                  {budgetPrompt && (
                    <div className="mb-3 space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                      <div className="flex items-start justify-between gap-2 font-bold">
                        <span>
                          Budget Limit Exceeded: ₹{budgetPrompt.projectedTotal} incl. GST/del
                          (+₹{budgetPrompt.overBy} over ₹{budgetPrompt.activeBudget})
                        </span>
                        <button
                          type="button"
                          onClick={() => setBudgetPrompt(null)}
                          className="text-amber-700 hover:text-amber-900"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {budgetPrompt.alternatives.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-amber-800">
                            Safe within-budget options:
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {budgetPrompt.alternatives.map((alt) => (
                              <button
                                key={alt.dish_id}
                                type="button"
                                onClick={() => {
                                  setBudgetPrompt(null);
                                  void handleDirectAddDish(alt.dish_id);
                                }}
                                className="rounded-lg border border-amber-300 bg-white px-2 py-1 text-[10px] font-bold text-slate-800 hover:bg-amber-100"
                              >
                                {alt.name} (~₹{alt.estimated_total})
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleAuthorizeAndRetryBudget()}
                        className="w-full rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-indigo-700"
                      >
                        Explicitly Authorize ₹{budgetPrompt.projectedTotal} for This Cart
                      </button>
                    </div>
                  )}

                  {/* GST-Inclusive Budget Meter & Alert */}
                  {cart.budget_status && cart.budget_status.budget > 0 && (
                    <div
                      className={`rounded-xl border p-2.5 text-[11px] ${
                        cart.budget_status.within_budget
                          ? "border-teal-200 bg-teal-50/70 text-teal-900"
                          : "border-rose-300 bg-rose-50 text-rose-900"
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span>
                          Budget Guard (incl. GST): ₹{cart.budget_status.total_amount} / ₹
                          {cart.budget_status.budget}
                        </span>
                        <span>
                          {cart.budget_status.within_budget
                            ? "Within Cap"
                            : `Over by ₹${cart.budget_status.over_budget_by}`}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/80">
                        <div
                          className={`h-full rounded-full ${
                            cart.budget_status.within_budget ? "bg-teal-600" : "bg-rose-600"
                          }`}
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round(
                                (cart.budget_status.total_amount /
                                  Math.max(1, cart.budget_status.budget)) *
                                  100
                              )
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Safe Substitute Suggestion Box (if opened) */}
                  {substitutesDrawer && (
                    <div className="space-y-1.5 rounded-xl border border-indigo-200 bg-indigo-50 p-2.5 text-[11px]">
                      <div className="flex items-center justify-between font-bold text-indigo-900">
                        <span>Safe substitutes for {substitutesDrawer.originalName}</span>
                        <button
                          type="button"
                          onClick={() => setSubstitutesDrawer(null)}
                          className="text-indigo-600 hover:underline"
                        >
                          Close
                        </button>
                      </div>
                      {substitutesDrawer.items.length === 0 ? (
                        <div className="text-slate-600">
                          No safe alternatives found inside this kitchen; remove the conflicting dish instead.
                        </div>
                      ) : (
                        substitutesDrawer.items.map((sub) => (
                          <div
                            key={sub.dish_id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-bold text-slate-900">
                                {sub.name} · ₹{sub.price}
                              </div>
                              <div className="truncate text-[10px] text-slate-500">
                                {sub.reason}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleSwapWithSubstitute(sub.dish_id)}
                              className="shrink-0 rounded-lg bg-teal-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-teal-700"
                            >
                              Swap
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {/* Smart Group Bill Split Toggle */}
                  {cart.group_split && cart.group_split.member_count > 1 && (
                    <div className="rounded-xl border border-indigo-100 bg-[#F5F7FF] p-2.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setShowBillSplit((v) => !v)}
                        className="flex w-full items-center justify-between font-bold text-slate-800"
                      >
                        <span>
                          Smart Bill Split ({cart.group_split.member_count} members · Equal ≈ ₹
                          {cart.group_split.equal_share_estimate})
                        </span>
                        {showBillSplit ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                      {showBillSplit && (
                        <div className="mt-2 space-y-1">
                          {cart.group_split.member_shares.map((ms) => (
                            <div
                              key={ms.member}
                              className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1"
                            >
                              <span className="truncate font-semibold text-slate-700">
                                {ms.display_name}
                              </span>
                              <span className="font-bold text-slate-900">
                                Itemized ₹{ms.itemized_total}{" "}
                                <span className="font-normal text-slate-500">
                                  (Equal ₹{ms.equal_total})
                                </span>
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Full Bill Details with GST (CGST + SGST) */}
                  <div className="space-y-1.5 rounded-xl border border-indigo-100 bg-[#F5F7FF] p-3 text-[11px]">
                    <div className="mb-1 flex items-center justify-between font-extrabold text-slate-900">
                      <span className="inline-flex items-center gap-1.5">
                        <Receipt className="h-3.5 w-3.5 text-teal-600" />
                        Bill Summary (with GST)
                      </span>
                      {cart.pricing.deliveryFee === 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-teal-100 px-2 py-0.5 text-[9px] font-bold text-teal-800">
                          <Ticket className="h-2.5 w-2.5" />
                          FREE DEL APPLIED
                        </span>
                      )}
                    </div>
                    <div className="flex justify-between text-slate-700">
                      <span>Item Total</span>
                      <span>₹{cart.pricing.subtotal}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Delivery Partner Fee</span>
                      <span
                        className={
                          cart.pricing.deliveryFee === 0
                            ? "font-bold text-teal-700"
                            : ""
                        }
                      >
                        {cart.pricing.deliveryFee === 0
                          ? "FREE"
                          : `₹${cart.pricing.deliveryFee}`}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-500">
                      <span>CGST (2.5%)</span>
                      <span>₹{cart.pricing.cgst}</span>
                    </div>
                    <div className="flex justify-between text-slate-500">
                      <span>SGST (2.5%)</span>
                      <span>₹{cart.pricing.sgst}</span>
                    </div>
                    {cart.loyalty &&
                      (cart.loyalty.potential_discount_inr > 0 ||
                        cart.loyalty.redeem_enabled) && (
                        <div className="flex items-center justify-between rounded-lg border border-teal-200 bg-teal-50/70 px-2 py-1 text-[10px]">
                          <span className="font-bold text-teal-900">
                            Redeem Loyalty ({cart.loyalty.user_points} pts → up to ₹
                            {cart.loyalty.potential_discount_inr} off)
                          </span>
                          <button
                            type="button"
                            disabled={prefsBusy}
                            onClick={() =>
                              void handleUpdateCartPreferences({
                                redeem_loyalty_points: !cart.loyalty!.redeem_enabled,
                              })
                            }
                            className={`rounded-full px-2 py-0.5 font-extrabold ${
                              cart.loyalty.redeem_enabled
                                ? "bg-teal-600 text-white"
                                : "border border-teal-300 bg-white text-teal-700"
                            }`}
                          >
                            {cart.loyalty.redeem_enabled
                              ? `Applied -₹${cart.loyalty.loyalty_discount}`
                              : "Apply Pts"}
                          </button>
                        </div>
                      )}
                    {(cart.pricing.loyaltyDiscount ?? 0) > 0 && (
                      <div className="flex justify-between font-bold text-teal-700">
                        <span>Loyalty Points Discount</span>
                        <span>-₹{cart.pricing.loyaltyDiscount}</span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-indigo-200/70 pt-1.5 text-sm font-extrabold text-slate-900">
                      <span>Total Bill (incl. GST)</span>
                      <span>₹{cart.pricing.totalAmount}</span>
                    </div>
                    {cart.loyalty && (
                      <div className="text-right text-[10px] font-bold text-indigo-700">
                        +Earn {cart.loyalty.points_to_earn} Loyalty Points on delivery
                      </div>
                    )}
                  </div>

                  {/* Friendly Dietary & Allergy Guarantee Badge */}
                  {cart.safety_report && (
                    <div className="rounded-xl border border-indigo-100 bg-[#F5F7FF] p-2.5 text-[11px]">
                      <div className="flex items-center justify-between font-bold text-slate-800">
                        <span className="inline-flex items-center gap-1">
                          <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
                          Dietary &amp; Allergy Verified
                        </span>
                        <span
                          className={
                            cart.safety_report.overall_status === "FAIL"
                              ? "text-rose-700"
                              : "text-teal-700"
                          }
                        >
                          {cart.safety_report.overall_status === "FAIL" ? "ACTION NEEDED" : "SAFE"}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
                        <span className="rounded-full bg-teal-100/70 px-2 py-0.5 font-semibold uppercase text-teal-800">
                          {cart.effective_group_constraints.diet}
                        </span>
                        {cart.effective_group_constraints.allergens.map((a) => (
                          <span
                            key={a}
                            className="rounded-full bg-teal-100/70 px-2 py-0.5 font-semibold text-teal-800"
                          >
                            No {a}
                          </span>
                        ))}
                        {cart.restaurant?.is_open && (
                          <span className="rounded-full bg-teal-100/70 px-2 py-0.5 font-semibold text-teal-800">
                            Kitchen Open
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {!previewInfo ? (
                    <button
                      type="button"
                      disabled={cart.has_group_conflicts}
                      onClick={handlePreviewOrder}
                      className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-40"
                    >
                      Review &amp; Confirm Order
                    </button>
                  ) : (
                    <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50 p-3 text-xs">
                      <div className="flex items-center justify-between font-bold text-teal-900">
                        <span>Ready for Checkout</span>
                        <span className="rounded-full bg-teal-600 px-2 py-0.5 text-[10px] text-white">
                          Price Verified
                        </span>
                      </div>
                      <div className="text-slate-700">
                        Delivering to: <strong>{user.address}</strong>
                      </div>
                      {previewInfo.requires_high_value_confirmation && (
                        <div className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-[11px] font-semibold text-amber-900">
                          {highValueStage === "SECOND_STEP"
                            ? `Step 2 of 2: Click below to record your separate explicit approval for ₹${previewInfo.total_amount} (> ₹2,000) and place the order.`
                            : `High-Value Safeguard (> ₹2,000): Order total ₹${previewInfo.total_amount} requires two separate confirmation clicks before checkout.`}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDirectPlaceOrder()}
                        className={`w-full rounded-xl py-2.5 text-sm font-extrabold text-white shadow-sm ${
                          previewInfo.requires_high_value_confirmation &&
                          highValueStage === "SECOND_STEP"
                            ? "bg-indigo-700 hover:bg-indigo-800"
                            : "bg-teal-600 hover:bg-teal-700"
                        }`}
                      >
                        {previewInfo.requires_high_value_confirmation
                          ? highValueStage === "SECOND_STEP"
                            ? `Final High-Value Confirm & Place (₹${previewInfo.total_amount})`
                            : `Review High-Value Safeguard (₹${previewInfo.total_amount} > ₹2,000)`
                          : `Place Order (₹${previewInfo.total_amount})`}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Floating Bottom-Right Genie AI Assistant Launcher & Popup Drawer */}
      <div
        className={`fixed right-4 z-50 sm:right-6 ${
          totalCartItems > 0 && !cartOpen ? "bottom-20 lg:bottom-6" : "bottom-5 lg:bottom-6"
        } ${
          cartOpen || (!showFloatingGenie && activeTab === "chat")
            ? "hidden"
            : ""
        }`}
      >
        {showFloatingGenie && (
          <div className="mb-3 flex h-[min(74vh,540px)] w-[min(92vw,400px)] flex-col overflow-hidden rounded-3xl border border-indigo-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-[#312E81] via-[#4F46E5] to-[#0D9488] px-4 py-3 text-white">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20">
                  <svg
                    viewBox="0 0 24 24"
                    className="h-5 w-5 fill-none stroke-white"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M21 12a8.5 8.5 0 0 1-8.5 8.5H6l-3 2v-5.5A8.5 8.5 0 1 1 21 12Z" />
                    <path d="M8 12v-1m3 2v-4m3 4v-2m3 1v-1" />
                  </svg>
                </div>
                <div>
                  <div className="text-sm font-extrabold leading-tight">
                    Twiggy Genie AI
                  </div>
                  <div className="text-[10px] font-medium text-indigo-100">
                    {user.city} · {user.diet.toUpperCase()} Safe Mode
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setVoiceReplies((v) => {
                      const next = !v;
                      voiceRepliesRef.current = next;
                      if (next) {
                        unlockSpeechSynthesis();
                      } else if (typeof window !== "undefined" && "speechSynthesis" in window) {
                        window.speechSynthesis.cancel();
                      }
                      return next;
                    });
                  }}
                  title={voiceReplies ? "Mute voice replies" : "Read replies aloud"}
                  aria-label={voiceReplies ? "Mute floating voice replies" : "Enable floating voice replies"}
                  className={`rounded-lg p-1.5 ${
                    voiceReplies ? "bg-white/25 text-white" : "text-white/80 hover:bg-white/20 hover:text-white"
                  }`}
                >
                  {voiceReplies ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => void handleNewChat()}
                  title="New conversation"
                  aria-label="New Genie chat"
                  className="rounded-lg p-1.5 text-white/85 hover:bg-white/20 hover:text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("chat");
                    setShowFloatingGenie(false);
                  }}
                  title="Expand to full Genie workspace"
                  aria-label="Expand Genie chat"
                  className="rounded-lg p-1.5 text-white/85 hover:bg-white/20 hover:text-white"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowFloatingGenie(false)}
                  title="Close Genie Assistant"
                  aria-label="Close Genie Assistant"
                  className="rounded-lg p-1.5 text-white/85 hover:bg-white/20 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Language Pills inside Floating Drawer */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-indigo-100 bg-[#F5F7FF] px-3 py-2 text-[10px]">
              <span className="font-semibold text-slate-600">
                Safe budget: ₹{user.budget}
              </span>
              <div className="flex items-center gap-1">
                {(["en", "hi", "te"] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setChatLang(lang)}
                    className={`rounded-full px-2 py-0.5 font-extrabold uppercase ${
                      chatLang === lang
                        ? "bg-indigo-600 text-white"
                        : "border border-indigo-200 bg-white text-slate-600"
                    }`}
                  >
                    {lang === "en" ? "EN" : lang === "hi" ? "Hinglish" : "Telugu"}
                  </button>
                ))}
              </div>
            </div>

            {/* Floating Chat Messages */}
            <div className="flex-1 space-y-3 overflow-y-auto bg-[#FAFBFD] p-3 text-xs">
              {messages.length === 0 && (
                <div className="rounded-2xl border border-indigo-100 bg-white p-3 text-slate-600">
                  Hi <strong>{user.name.split(" ")[0]}</strong>! Tell me what
                  you&apos;re craving in{" "}
                  <strong>{user.city}</strong> — or tap a suggestion below to order
                  hands-free.
                </div>
              )}
              {messages.map((m) => {
                const toolParts = m.parts.filter(isToolUIPart);
                const toolOutputs = toolParts.map((part) => ({
                  toolName: getToolOrDynamicToolName(part),
                  output: "output" in part ? part.output : undefined,
                }));
                return (
                  <div
                    key={`float-${m.id}`}
                    className={`flex flex-col ${
                      m.role === "user" ? "items-end" : "items-start"
                    }`}
                  >
                    <div
                      className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-sm ${
                        m.role === "user"
                          ? "bg-indigo-600 font-semibold text-white"
                          : "border border-indigo-100 bg-white text-slate-900"
                      }`}
                    >
                      {m.parts.map((part, idx) =>
                        part.type === "text" ? (
                          <ChatMessageBody
                            key={idx}
                            text={part.text}
                            isUser={m.role === "user"}
                            toolOutputs={toolOutputs}
                            onQuickAddDish={(dishId) =>
                              void handleDirectAddDish(dishId)
                            }
                            onApplyMealPlan={(items) =>
                              void handleApplyMealPlan(items)
                            }
                          />
                        ) : null
                      )}
                    </div>
                  </div>
                );
              })}
              <div ref={floatingChatEndRef} />
            </div>

            {/* Quick Prompt Chips */}
            <div className="flex flex-wrap gap-1 border-t border-indigo-100 bg-white px-3 pt-2 text-[10px]">
              {computeDynamicChips(messages, chatLang, orders.length, true).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void handleSendPrompt(prompt, true)}
                  className="rounded-full border border-indigo-200 bg-[#F5F7FF] px-2.5 py-0.5 font-semibold text-indigo-700 hover:bg-indigo-50"
                >
                  {prompt}
                </button>
              ))}
            </div>

            {/* Floating Voice Status Banner */}
            {(voiceListening || voiceTranscribing || voiceStatus) && (
              <div
                className={`flex items-center justify-between gap-2 border-t px-3 py-1 text-[10px] font-semibold ${
                  voiceListening || voiceTranscribing
                    ? "border-teal-200 bg-teal-50 text-teal-800"
                    : "border-indigo-100 bg-[#F5F7FF] text-slate-600"
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  {voiceListening && (
                    <div className="flex h-2.5 w-8 shrink-0 items-center overflow-hidden rounded-full bg-teal-200/70 p-0.5">
                      <div
                        className="h-full rounded-full bg-teal-600 transition-all duration-100"
                        style={{ width: `${Math.max(12, voiceLevel)}%` }}
                      />
                    </div>
                  )}
                  <span className="truncate">{voiceStatus}</span>
                </div>
                {chatLang === "en" && (
                  <button
                    type="button"
                    onClick={() => setVoiceDialect((d) => (d === "en-IN" ? "en-US" : "en-IN"))}
                    className="shrink-0 rounded border border-indigo-200 bg-white px-1 py-0.5 text-[9px] font-bold text-indigo-700"
                  >
                    {voiceDialect}
                  </button>
                )}
              </div>
            )}

            {/* Floating Chat Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendPrompt(chatInput, true);
              }}
              className="flex items-center gap-1.5 bg-white p-2.5"
            >
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask anything..."
                className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-indigo-600 focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                disabled={voiceTranscribing}
                onClick={() => handleToggleVoice(true)}
                aria-label="Floating voice order microphone"
                title={
                  voiceTranscribing
                    ? "Transcribing audio..."
                    : voiceListening
                      ? "Stop recording and send"
                      : `Speak in ${chatLang === "hi" ? "Hindi/Hinglish" : chatLang === "te" ? "Telugu" : "English"}`
                }
                className={`inline-flex shrink-0 items-center justify-center rounded-xl border p-2 transition disabled:opacity-50 ${
                  voiceListening
                    ? "border-rose-500 bg-rose-50 text-rose-600 animate-pulse"
                    : "border-indigo-200 bg-[#F5F7FF] text-indigo-700 hover:border-indigo-600"
                }`}
              >
                {voiceListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              {isChatBusy ? (
                <button
                  type="button"
                  onClick={() => stop()}
                  aria-label="Stop Genie response"
                  className="inline-flex shrink-0 items-center justify-center rounded-xl bg-rose-600 p-2 text-white shadow-sm hover:bg-rose-700"
                >
                  <Square className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!chatInput.trim()}
                  aria-label="Send message to Genie"
                  className="inline-flex shrink-0 items-center justify-center rounded-xl bg-indigo-600 p-2 text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                </button>
              )}
            </form>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setShowFloatingGenie((v) => !v)}
            aria-label={showFloatingGenie ? "Close Twiggy Genie AI" : "Open Twiggy Genie AI"}
            title="Ask Twiggy Genie AI"
            className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-indigo-600 to-teal-600 text-white shadow-xl ring-4 ring-white/80 transition hover:scale-105 active:scale-95"
          >
            {showFloatingGenie ? (
              <X className="h-6 w-6" />
            ) : (
              <svg
                viewBox="0 0 24 24"
                className="h-7 w-7 fill-none stroke-white"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 12a8.5 8.5 0 0 1-8.5 8.5H6l-3 2v-5.5A8.5 8.5 0 1 1 21 12Z" />
                <path d="M8 12v-1m3 2v-4m3 4v-2m3 1v-1" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Mobile Sticky Bottom Cart Bar (opens Cart Drawer) */}
      {totalCartItems > 0 && cart && !cartOpen && (
        <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-indigo-200 bg-white px-4 py-2.5 shadow-lg lg:hidden">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <div>
              <div className="text-xs font-extrabold text-slate-900">
                {totalCartItems} {totalCartItems === 1 ? "item" : "items"} · ₹
                {cart.pricing.totalAmount}
              </div>
              <div className="text-[11px] text-slate-500">
                Incl. ₹{cart.pricing.taxes} GST · ETA {cart.delivery_eta_minutes ?? "—"}m
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="rounded-xl bg-teal-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-teal-700"
            >
              View Cart &amp; Confirm
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
