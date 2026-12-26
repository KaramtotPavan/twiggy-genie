export interface UserProfile {
  id: string;
  email?: string;
  name: string;
  city: string;
  address: string;
  diet: "jain" | "veg" | "eggetarian" | "nonveg";
  allergens: string[];
  budget: number;
  loyaltyPoints?: number;
  preferEvDelivery?: boolean;
  noCutleryDefault?: boolean;
  deliveryInstructions?: string;
  isEvalUser?: boolean;
}

export interface CartParticipant {
  guest_name: string;
  diet: "jain" | "veg" | "eggetarian" | "nonveg";
  allergens: string[];
  budget?: number | null;
}

export interface SafetyCheckEntry {
  code: string;
  label: string;
  status: "PASS" | "FAIL" | "UNKNOWN";
  detail: string;
}

export interface SafetyReport {
  policy_version: string;
  overall_status: "PASS" | "FAIL" | "REVIEW_REQUIRED";
  effective_diet: "jain" | "veg" | "eggetarian" | "nonveg";
  blocked_allergens: string[];
  checks: SafetyCheckEntry[];
}

export interface BudgetStatus {
  budget: number;
  subtotal: number;
  total_amount: number;
  gst_and_delivery: number;
  over_budget_by: number;
  within_budget: boolean;
}

export interface GroupSplitSummary {
  member_count: number;
  total_amount: number;
  equal_share_estimate: number;
  member_shares: Array<{
    member: string;
    display_name: string;
    items_subtotal: number;
    shared_taxes_and_delivery: number;
    itemized_total: number;
    equal_total: number;
    budget_cap: number | null;
    over_budget: boolean;
  }>;
}

export interface DishNutrition {
  calories_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  nutrition_tags: string[];
}

export interface CartItemData {
  item_id: string;
  dish_id: string;
  name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  veg_type: string;
  jain_friendly: boolean;
  allergens: string[];
  image_url?: string;
  nutrition?: DishNutrition;
  added_by: string;
  conflict_reason: string | null;
  notes: string;
}

export interface CartData {
  cart_id: string | null;
  cart_version?: number;
  share_code: string | null;
  restaurant: {
    restaurant_id: string;
    name: string;
    city: string;
    is_open: boolean;
  } | null;
  items: CartItemData[];
  conflicting_items: Array<{
    item_id: string;
    dish_id: string;
    dish_name: string;
    added_by: string;
    conflict_reason: string | null;
  }>;
  has_group_conflicts: boolean;
  effective_group_constraints: {
    diet: "jain" | "veg" | "eggetarian" | "nonveg";
    allergens: string[];
    participants: CartParticipant[];
  };
  pricing: {
    subtotal: number;
    deliveryFee: number;
    taxes: number;
    cgst: number;
    sgst: number;
    loyaltyDiscount?: number;
    totalAmount: number;
  };
  loyalty?: {
    user_points: number;
    redeem_enabled: boolean;
    points_redeemed: number;
    loyalty_discount: number;
    potential_discount_inr: number;
    points_to_earn: number;
  };
  sustainability?: {
    prefer_ev_delivery: boolean;
    no_cutlery_default: boolean;
    delivery_instructions: string;
    estimated_co2_saved_grams: number;
  };
  nutrition_summary?: {
    total_calories_kcal: number;
    total_protein_g: number;
    per_person_calories: number;
    per_person_protein_g: number;
  };
  budget_status?: BudgetStatus;
  group_split?: GroupSplitSummary;
  safety_report?: SafetyReport;
  delivery_eta_minutes: number | null;
}

export interface DeliveryPartnerTelemetry {
  partner_name: string;
  vehicle: string;
  rating: number;
  masked_phone: string;
  speed_kmh: number;
  is_simulated?: boolean;
  delay_notice?: string | null;
  progress_pct: number;
  milestone: string;
  total_distance_km: number;
  distance_remaining_km: number;
  eta_remaining_min: number;
  restaurant_lat: number;
  restaurant_lng: number;
  delivery_lat: number;
  delivery_lng: number;
  rider_lat: number;
  rider_lng: number;
  checkpoints: Array<{ label: string; reached: boolean }>;
}

export interface OrderData {
  order_id: string;
  confirmation_id: string;
  status:
    | "PLACED"
    | "ACCEPTED"
    | "PREPARING"
    | "OUT_FOR_DELIVERY"
    | "DELIVERED"
    | "CANCELLED";
  restaurant_id: string;
  restaurant_name: string;
  subtotal: number;
  delivery_fee: number;
  cgst: number;
  sgst: number;
  taxes: number;
  loyalty_discount?: number;
  points_earned?: number;
  points_redeemed?: number;
  co2_saved_grams?: number;
  is_ev_delivery?: boolean;
  no_cutlery?: boolean;
  delivery_instructions?: string;
  total_amount: number;
  delivery_eta_minutes: number;
  delivery_city: string;
  delivery_address: string;
  delivery_otp?: string;
  policy_version?: string;
  safety_report?: SafetyReport;
  cancel_reason: string | null;
  delivery_partner: DeliveryPartnerTelemetry;
  placed_at: string;
  updated_at: string;
  items: Array<{
    dish_id: string;
    dish_name: string;
    quantity: number;
    unit_price: number;
    image_url?: string;
    added_by: string;
  }>;
}

export interface GuardrailEventItem {
  id: string;
  ruleCode: string;
  severity: string;
  details: string;
  createdAt: string;
}

export interface UsualItem {
  dishId: string;
  dishName: string;
  restaurantId: string;
  restaurantName: string;
  count: number;
  lastPrice: number;
}

export interface SupportTicketItem {
  id: string;
  orderId: string | null;
  category: string;
  message: string;
  resolution: string;
  status: string;
  createdAt: string;
}
