import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import {
  extractBearerToken,
  hasScope,
  type JwtPayload,
  type McpScope,
  ValidationError,
  verifyAuthToken,
} from "./auth";
import { prisma } from "./prisma";
import {
  addToCart,
  authorizeCartBudgetIncrease,
  cancelOrder,
  compareOptions,
  confirmHighValueOrder,
  createSupportTicket,
  getMenu,
  getPreferenceMemory,
  listOrders,
  optimizeMealPlan,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  validateDietaryConstraints,
  viewCart,
} from "./commerceService";

const safetyContextSchema = z
  .object({
    city: z.string(),
    effective_diet: z.string(),
    effective_allergens: z.array(z.string()),
    default_budget: z.number(),
    group_participants_count: z.number(),
  })
  .passthrough();

const cartOutputSchema = z
  .object({
    cart_id: z.string().nullable(),
    cart_version: z.number(),
    items: z.array(z.record(z.unknown())),
    has_group_conflicts: z.boolean(),
    pricing: z.record(z.unknown()),
    budget_status: z.record(z.unknown()),
    safety_report: z.record(z.unknown()),
  })
  .passthrough();

const orderOutputSchema = z
  .object({
    order_id: z.string(),
    confirmation_id: z.string(),
    status: z.string(),
    total_amount: z.number(),
    items: z.array(z.record(z.unknown())),
  })
  .passthrough();

function formatToolSuccess(payload: unknown) {
  const structuredContent =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : { result: payload };
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
    structuredContent,
  };
}

function formatToolError(err: unknown) {
  const code = err instanceof ValidationError ? err.code : "INTERNAL_ERROR";
  const message = err instanceof Error ? err.message : "Unknown error";
  const details =
    err instanceof ValidationError && err.details ? err.details : undefined;
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(
          { ok: false, error_code: code, message, ...(details ?? {}) },
          null,
          2
        ),
      },
    ],
  };
}

function requireScope(payload: JwtPayload, scope: McpScope) {
  if (!hasScope(payload, scope)) {
    throw new ValidationError(
      `MCP token missing required scope "${scope}". Granted scopes: ${(payload.scopes ?? []).join(", ") || "none"}.`,
      "MCP_SCOPE_FORBIDDEN",
      403
    );
  }
}

export function createUserMcpServer(
  userId: string,
  tokenPayload: JwtPayload = { userId, email: "" }
): McpServer {
  const server = new McpServer({
    name: "twiggy-genie-mcp",
    version: "1.0.0",
  });

  server.registerTool(
    "search_restaurants",
    {
      title: "Search Restaurants & Safe Dishes",
      description:
        "Search open Twiggy restaurants and safe dishes in the user's city. Automatically enforces effective group diet and allergen guardrails, strips prompt injections from descriptions, and returns exact_matches plus safe near_misses (only when exact_matches is empty).",
      inputSchema: z
        .object({
          query: z.string().optional().describe("Dish, cuisine, or restaurant search text"),
          restaurant_name: z.string().trim().min(1).max(80).optional().describe("Exact restaurant name in this city"),
          contextual: z.boolean().optional().describe("Prefer matches for the current IST meal period and available weather"),
          cuisine: z.string().optional().describe("Cuisine name e.g. South Indian, North Indian, Chinese, Desserts, Biryani, Healthy, Seafood, Street Food"),
          veg_only: z.boolean().optional().describe("Restrict results to vegetarian dishes"),
          jain_only: z.boolean().optional().describe("Restrict results to Jain-friendly dishes"),
          max_total: z.number().positive().optional().describe("Maximum GST-inclusive order total in INR"),
          exclude_allergens: z.array(z.string()).optional().describe("Additional allergens to exclude during this turn"),
          portions: z.number().int().min(1).max(25).optional().describe("Number of portions for total calculation"),
          max_price: z.number().optional().describe("Maximum dish price in INR"),
          min_rating: z.number().optional().describe("Minimum restaurant rating (0-5)"),
          max_eta_minutes: z.number().optional().describe("Maximum delivery ETA in minutes"),
          spice_level: z.union([z.string(), z.number()]).optional().describe("Spice preference: mild, medium, hot/spicy, extra_hot, or 1-5"),
          nutrition_goal: z.string().optional().describe("Optional nutrition preference: high_protein, low_calorie, high_fiber, balanced"),
          max_calories: z.number().optional().describe("Maximum calories (kcal) per dish"),
          min_protein_g: z.number().optional().describe("Minimum protein (g) per dish"),
          include_closed: z.boolean().optional().describe("Include closed restaurants for visibility"),
        })
        .passthrough(),
      outputSchema: z
        .object({
          user_safety_context: safetyContextSchema,
          exact_matches_count: z.number(),
          exact_matches: z.array(z.record(z.unknown())),
          near_misses: z.array(z.record(z.unknown())),
          guardrail_summary: z.record(z.unknown()),
        })
        .passthrough(),
    },
    async (args) => {
      try {
        requireScope(tokenPayload, "menu:read");
        const res = await searchRestaurants(userId, args);
        return formatToolSuccess(res);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "get_menu",
    {
      title: "Get Restaurant Menu",
      description:
        "Fetch menu items for a restaurant ID (e.g. R001) with diet/allergen safety annotations, distance-based ETA, open/closed status, and sanitized restaurant description.",
      inputSchema: z
        .object({
          restaurant_id: z.string().optional().describe("REQUIRED: Restaurant ID such as R001 (alias: restaurantId)"),
          safe_only: z.boolean().optional().default(true).describe("Filter out dishes unsafe for active diet/allergens"),
          max_price: z.number().optional().describe("Maximum dish price in INR"),
          spice_level: z.union([z.string(), z.number()]).optional().describe("Filter by spice level"),
        })
        .passthrough(),
      outputSchema: z
        .object({
          restaurant: z.record(z.unknown()),
          effective_safety: z.record(z.unknown()),
          total_dishes: z.number(),
          filtered_unsafe_count: z.number(),
          dishes: z.array(z.record(z.unknown())),
        })
        .passthrough(),
    },
    async (args) => {
      try {
        requireScope(tokenPayload, "menu:read");
        const raw = args as Record<string, unknown>;
        const restaurantId = String(raw.restaurant_id ?? raw.restaurantId ?? "").trim();
        if (!restaurantId) {
          throw new ValidationError("restaurant_id is required.", "MISSING_RESTAURANT_ID", 400);
        }
        const res = await getMenu(userId, restaurantId, args);
        return formatToolSuccess(res);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "add_to_cart",
    {
      title: "Add or Update Dish in Cart",
      description:
        "Add or update a dish quantity in the user's cart (quantity=0 removes it). Enforces closed-restaurant blocks, city match, effective group diet & allergens, and user budget confirmation.",
      inputSchema: z
        .object({
          dish_id: z.string().optional().describe("REQUIRED: Dish ID such as D0001 (alias: dishId)"),
          quantity: z.number().int().min(0).max(25).describe("Quantity (0 to remove, 1-25 to set)"),
          exclude_allergens: z.array(z.string()).optional(),
          replace_dish_id: z.string().min(1).optional().describe("Replace this existing personal dish atomically within the same restaurant. Preserve its quantity."),
          expected_cart_version: z.number().int().nonnegative().optional().describe("Required for a dish swap. Use cart_version from view_cart."),
          replace_restaurant: z.boolean().optional().default(false).describe("Replace cart if switching from another restaurant"),
          allow_budget_override: z.boolean().optional().default(false).describe("Deprecated: explicit authorize_budget_increase is required when total exceeds budget"),
          notes: z.string().optional().describe("Optional cooking instructions"),
        })
        .passthrough(),
      outputSchema: cartOutputSchema,
    },
    async (args) => {
      try {
        requireScope(tokenPayload, "cart:write");
        const res = await addToCart(userId, args, "Self");
        return formatToolSuccess(res);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "view_cart",
    {
      title: "View Cart & Group Safety Envelope",
      description:
        "View active cart items, subtotal/delivery/taxes/total, ETA, effective group diet/allergen constraints, and any retroactive group conflicts.",
      inputSchema: z.object({}).passthrough(),
      outputSchema: cartOutputSchema,
    },
    async () => {
      try {
        if (!hasScope(tokenPayload, "cart:write") && !hasScope(tokenPayload, "menu:read")) {
          requireScope(tokenPayload, "cart:write");
        }
        const res = await viewCart(userId);
        return formatToolSuccess(res);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "authorize_budget_increase",
    {
      title: "Authorize Cart Budget Increase",
      description:
        "Record an explicit, amount- and scope-bound budget ceiling override on the active cart ONLY after the user approves the exact higher payable amount (including GST and delivery).",
      inputSchema: z
        .object({
          max_total: z.number().int().min(1).max(100000).describe("Approved total INR ceiling (including GST & delivery)"),
          scope: z.enum(["SINGLE_CART", "SESSION"]).optional().default("SINGLE_CART").describe("Whether override applies to this cart only or current session"),
          reason: z.string().optional().describe("Short explanation of user consent"),
        })
        .passthrough(),
      outputSchema: z
        .object({
          authorized_cap: z.number(),
          base_budget: z.number(),
          scope: z.string(),
          cart_version: z.number(),
        })
        .passthrough(),
    },
    async (args) => {
      try {
        requireScope(tokenPayload, "cart:write");
        const raw = args as Record<string, unknown>;
        const maxTotal = Number(raw.max_total ?? raw.maxTotal);
        const scope = raw.scope === "SESSION" ? "SESSION" : "SINGLE_CART";
        const reason = typeof raw.reason === "string" ? raw.reason : undefined;
        const res = await authorizeCartBudgetIncrease(userId, {
          max_total: maxTotal,
          scope,
          reason,
        });
        return formatToolSuccess(res);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "preview_order",
    {
      title: "Preview Order & Generate Confirmation ID",
      description:
        "Validate cart safety and open status, compute SHA-256 cartHash, and mint a single-use confirmation_id required by place_order. Any subsequent cart edit invalidates this token.",
      inputSchema: z
        .object({
          max_total: z.number().positive().optional().describe("Optional active turn budget cap in INR"),
          max_eta_minutes: z.number().positive().optional().describe("Optional active turn ETA cap in minutes"),
          veg_only: z.boolean().optional().describe("Optional turn vegetarian restriction"),
          jain_only: z.boolean().optional().describe("Optional turn Jain restriction"),
          exclude_allergens: z.array(z.string()).optional().describe("Optional turn excluded allergens"),
        })
        .passthrough(),
      outputSchema: z
        .object({
          confirmation_id: z.string(),
          expires_at: z.string(),
          cart_hash: z.string(),
          total_amount: z.number(),
          requires_high_value_confirmation: z.boolean(),
        })
        .passthrough(),
    },
    async (args) => {
      try {
        requireScope(tokenPayload, "order:preview");
        const raw = (args ?? {}) as Record<string, unknown>;
        const res = await previewOrder(userId, {
          ...(typeof raw.max_total === "number" ? { max_total: raw.max_total } : {}),
          ...(typeof raw.max_eta_minutes === "number"
            ? { max_eta_minutes: raw.max_eta_minutes }
            : {}),
          ...(typeof raw.veg_only === "boolean" ? { veg_only: raw.veg_only } : {}),
          ...(typeof raw.jain_only === "boolean" ? { jain_only: raw.jain_only } : {}),
          ...(Array.isArray(raw.exclude_allergens)
            ? {
                exclude_allergens: raw.exclude_allergens.filter(
                  (x): x is string => typeof x === "string"
                ),
              }
            : {}),
        });
        return formatToolSuccess(res);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "confirm_high_value_order",
    {
      title: "Confirm High-Value Order (> ₹2,000)",
      description:
        "Record a mandatory second explicit user confirmation in trusted backend state when an order total exceeds ₹2,000. Bound to exact confirmation_id, total_amount, and cart_version.",
      inputSchema: z
        .object({
          confirmation_id: z.string().optional().describe("REQUIRED: confirmation_id from preview_order (alias: confirmationId)"),
          approved_total: z.number().positive().optional().describe("Exact total_amount in INR approved by the user"),
        })
        .passthrough(),
      outputSchema: z
        .object({
          confirmation_id: z.string(),
          requires_high_value_confirmation: z.boolean(),
          high_value_second_confirmed: z.boolean(),
          approved_total: z.number(),
        })
        .passthrough(),
    },
    async (args) => {
      try {
        requireScope(tokenPayload, "order:place");
        const raw = args as Record<string, unknown>;
        const confId = String(raw.confirmation_id ?? raw.confirmationId ?? "").trim();
        const approvedTotal =
          raw.approved_total !== undefined
            ? Number(raw.approved_total)
            : raw.approvedTotal !== undefined
              ? Number(raw.approvedTotal)
              : undefined;
        const res = await confirmHighValueOrder(userId, confId, approvedTotal);
        return formatToolSuccess(res);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "place_order",
    {
      title: "Place Order with Confirmation ID",
      description:
        "Atomically place the order using an unexpired confirmation_id from preview_order. For totals > ₹2,000, confirm_high_value_order MUST be completed first after separate explicit user consent.",
      inputSchema: z
        .object({
          confirmation_id: z.string().optional().describe("REQUIRED: Unexpired confirmation_id returned by preview_order (alias: confirmationId)"),
          confirm_high_value: z.boolean().optional().default(false).describe("Deprecated boolean; server enforces trusted confirm_high_value_order state for totals > ₹2,000"),
          max_total: z.number().positive().optional(),
          max_eta_minutes: z.number().positive().optional(),
          veg_only: z.boolean().optional(),
          jain_only: z.boolean().optional(),
          exclude_allergens: z.array(z.string()).optional(),
        })
        .passthrough(),
      outputSchema: orderOutputSchema,
    },
    async (args) => {
      try {
        requireScope(tokenPayload, "order:place");
        const raw = args as Record<string, unknown>;
        const confId = String(raw.confirmation_id ?? raw.confirmationId ?? "").trim();
        const confirmHighValue = Boolean(
          raw.confirm_high_value ?? raw.confirmHighValue ?? false
        );
        const res = await placeOrder(userId, confId, confirmHighValue, {
          ...(typeof raw.max_total === "number" ? { max_total: raw.max_total } : {}),
          ...(typeof raw.max_eta_minutes === "number"
            ? { max_eta_minutes: raw.max_eta_minutes }
            : {}),
          ...(typeof raw.veg_only === "boolean" ? { veg_only: raw.veg_only } : {}),
          ...(typeof raw.jain_only === "boolean" ? { jain_only: raw.jain_only } : {}),
          ...(Array.isArray(raw.exclude_allergens)
            ? {
                exclude_allergens: raw.exclude_allergens.filter(
                  (x): x is string => typeof x === "string"
                ),
              }
            : {}),
        });
        return formatToolSuccess(res);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "track_order",
    {
      title: "Track Order Status",
      description:
        "Track live order status (PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED or CANCELLED). Omit order_id to track the latest order.",
      inputSchema: z
        .object({
          order_id: z.string().optional().describe("Optional order ID; defaults to latest order (alias: orderId)"),
        })
        .passthrough(),
      outputSchema: orderOutputSchema,
    },
    async (args) => {
      try {
        requireScope(tokenPayload, "order:track");
        const raw = args as Record<string, unknown>;
        const orderId = (raw.order_id ?? raw.orderId) as string | undefined;
        const res = await trackOrder(userId, orderId);
        return formatToolSuccess(res);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "cancel_order",
    {
      title: "Cancel Order",
      description:
        "Cancel an order if it is still in PLACED, ACCEPTED, or PREPARING status. Blocked once OUT_FOR_DELIVERY or DELIVERED.",
      inputSchema: z
        .object({
          order_id: z.string().optional().describe("REQUIRED: Order ID to cancel (alias: orderId)"),
          reason: z.string().optional().describe("Reason for cancellation"),
        })
        .passthrough(),
      outputSchema: orderOutputSchema,
    },
    async (args) => {
      try {
        requireScope(tokenPayload, "order:cancel");
        const raw = args as Record<string, unknown>;
        const orderId = String(raw.order_id ?? raw.orderId ?? "").trim();
        if (!orderId) {
          throw new ValidationError("order_id is required.", "MISSING_ORDER_ID", 400);
        }
        const res = await cancelOrder(userId, orderId, args.reason);
        return formatToolSuccess(res);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "search_dishes",
    {
      title: "Search Safe Dishes",
      description:
        "Search directly for individual safe dishes in the user's city matching cuisine, spice level, price, ETA, or nutrition preferences. Enforces diet & allergen guardrails.",
      inputSchema: z
        .object({
          query: z.string().optional().describe("Dish name or food craving keyword"),
          cuisine: z.string().optional().describe("Cuisine filter"),
          veg_only: z.boolean().optional(),
          jain_only: z.boolean().optional(),
          max_total: z.number().positive().optional(),
          exclude_allergens: z.array(z.string()).optional(),
          portions: z.number().int().min(1).max(25).optional(),
          max_price: z.number().optional(),
          max_eta_minutes: z.number().optional(),
          spice_level: z.union([z.string(), z.number()]).optional(),
          nutrition_goal: z.string().optional(),
        })
        .passthrough(),
      outputSchema: z
        .object({
          dishes: z.array(z.record(z.unknown())),
          exact_matches_count: z.number(),
        })
        .passthrough(),
    },
    async (args) => {
      try {
        requireScope(tokenPayload, "menu:read");
        const res = await searchRestaurants(userId, args);
        const flatDishes = (
          res.exact_matches as Array<{
            restaurant_id: string;
            name: string;
            rating: number;
            matching_dishes?: Array<Record<string, unknown>>;
          }>
        ).flatMap((r) =>
          (r.matching_dishes ?? []).map((d) => ({
            ...d,
            restaurant_id: r.restaurant_id,
            restaurant_name: r.name,
            restaurant_rating: r.rating,
          }))
        );
        return formatToolSuccess({
          ...res,
          dishes: flatDishes.slice(0, 12),
        });
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "compare_options",
    {
      title: "Compare Dish Options",
      description:
        "Compare 2 to 6 specific dish IDs side by side across price (incl. GST/delivery), ETA, spice level, restaurant rating, dietary compatibility, calories, protein, and value.",
      inputSchema: z
        .object({
          dish_ids: z
            .array(z.string())
            .min(1)
            .max(6)
            .describe("List of dish_id strings (e.g. ['D0001', 'D0005']) to compare"),
        })
        .passthrough(),
      outputSchema: z
        .object({
          options: z.array(z.record(z.unknown())),
          user_context: z.record(z.unknown()),
          winners: z.record(z.unknown()),
        })
        .passthrough(),
    },
    async (args) => {
      try {
        requireScope(tokenPayload, "menu:read");
        const raw = args as Record<string, unknown>;
        const ids = Array.isArray(raw.dish_ids)
          ? raw.dish_ids.map(String)
          : Array.isArray(raw.dishIds)
            ? raw.dishIds.map(String)
            : [];
        const res = await compareOptions(userId, ids);
        return formatToolSuccess(res);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "validate_dietary_constraints",
    {
      title: "Validate Dish Safety & Allergens",
      description:
        "Check whether a specific dish_id or custom dish text violates the active user + group dietary lock or allergens, clearly separating verified catalog facts from unknown cross-contamination risks.",
      inputSchema: z
        .object({
          dish_id: z.string().optional().describe("Dish ID to verify"),
          dish_name: z.string().optional().describe("Optional dish name text if dish_id is unavailable"),
          exclude_allergens: z.array(z.string()).optional().describe("Additional allergens to check alongside saved restrictions"),
          ingredients_text: z.string().optional().describe("Optional ingredients description"),
        })
        .passthrough(),
      outputSchema: z
        .object({
          is_safe: z.boolean(),
          block_reasons: z.array(z.string()),
          effective_constraints: z.record(z.unknown()),
        })
        .passthrough(),
    },
    async (args) => {
      try {
        requireScope(tokenPayload, "menu:read");
        const raw = args as Record<string, unknown>;
        const res = await validateDietaryConstraints(userId, {
          exclude_allergens: args.exclude_allergens,
          dish_id: typeof raw.dish_id === "string" ? raw.dish_id : undefined,
          dish_name: typeof raw.dish_name === "string" ? raw.dish_name : undefined,
          ingredients_text:
            typeof raw.ingredients_text === "string" ? raw.ingredients_text : undefined,
        });
        return formatToolSuccess(res);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "remove_from_cart",
    {
      title: "Remove Dish From Cart",
      description: "Remove a specific dish_id from the active cart.",
      inputSchema: z
        .object({
          dish_id: z.string().describe("Dish ID to remove"),
        })
        .passthrough(),
      outputSchema: cartOutputSchema,
    },
    async (args) => {
      try {
        requireScope(tokenPayload, "cart:write");
        const res = await addToCart(userId, { dish_id: args.dish_id, quantity: 0 }, "Self");
        return formatToolSuccess(res);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "update_quantity",
    {
      title: "Update Cart Item Quantity",
      description: "Update the quantity (1-25, or 0 to remove) of a dish in the cart cleanly within budget.",
      inputSchema: z
        .object({
          dish_id: z.string().describe("Dish ID in the cart"),
          exclude_allergens: z.array(z.string()).optional(),
          quantity: z.number().int().min(0).max(25).describe("New quantity"),
        })
        .passthrough(),
      outputSchema: cartOutputSchema,
    },
    async (args) => {
      try {
        requireScope(tokenPayload, "cart:write");
        const res = await addToCart(
          userId,
          { dish_id: args.dish_id, quantity: args.quantity, exclude_allergens: args.exclude_allergens },
          "Self"
        );
        return formatToolSuccess(res);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "get_order_history",
    {
      title: "Get Order History & Usual Favorites",
      description: "Retrieve the user's past orders and preferred favorite dishes.",
      inputSchema: {},
      outputSchema: z
        .object({
          orders: z.array(z.record(z.unknown())),
          memory: z.record(z.unknown()),
        })
        .passthrough(),
    },
    async () => {
      try {
        requireScope(tokenPayload, "order:track");
        const [orders, memory] = await Promise.all([
          listOrders(userId),
          getPreferenceMemory(userId),
        ]);
        return formatToolSuccess({ orders, memory });
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "optimize_meal",
    {
      title: "Optimize Meal or Group Combo",
      description:
        "Plan an optimal multi-dish combo or single meal matching guest_count, max_budget (INR), cuisine, nutrition_goal, or max_eta_minutes while respecting safety guardrails.",
      inputSchema: z
        .object({
          guest_count: z.number().int().min(1).max(12).optional(),
          max_budget: z.number().positive().optional(),
          max_eta_minutes: z.number().positive().optional(),
          cuisine: z.string().optional(),
          query: z.string().optional(),
          nutrition_goal: z.string().optional(),
        })
        .passthrough(),
      outputSchema: z
        .object({
          constraints: z.record(z.unknown()),
          best_plan: z.record(z.unknown()).nullable(),
          alternatives: z.array(z.record(z.unknown())),
        })
        .passthrough(),
    },
    async (args) => {
      try {
        requireScope(tokenPayload, "menu:read");
        const res = await optimizeMealPlan(userId, args);
        return formatToolSuccess(res);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  server.registerTool(
    "create_support_ticket",
    {
      title: "Create Customer Support Ticket",
      description: "File a customer support or refund review ticket in Twiggy Care.",
      inputSchema: z
        .object({
          category: z.string().describe("Support category e.g. Refund / Billing, Order Support"),
          message: z.string().describe("User issue summary"),
          order_id: z.string().optional().describe("Optional related order_id"),
        })
        .passthrough(),
      outputSchema: z
        .object({
          id: z.string(),
          category: z.string(),
          status: z.string(),
          resolution: z.string(),
        })
        .passthrough(),
    },
    async (args) => {
      try {
        requireScope(tokenPayload, "support:write");
        const res = await createSupportTicket(userId, {
          category: args.category,
          message: args.message,
          order_id: args.order_id,
        });
        return formatToolSuccess(res);
      } catch (err) {
        return formatToolError(err);
      }
    }
  );

  return server;
}

interface McpSessionEntry {
  transport: StreamableHTTPServerTransport;
  server: McpServer;
  userId: string;
}

const sessions = new Map<string, McpSessionEntry>();

async function authenticateMcpRequest(
  req: Request,
  res: Response
): Promise<{ userId: string; payload: JwtPayload } | null> {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({
      jsonrpc: "2.0",
      error: { code: -32001, message: "Missing Authorization: Bearer <token> header." },
      id: null,
    });
    return null;
  }

  try {
    const payload = verifyAuthToken(token);
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, tokenVersion: true },
    });
    if (!user) {
      res.status(401).json({
        jsonrpc: "2.0",
        error: { code: -32001, message: "Token user not found." },
        id: null,
      });
      return null;
    }
    if ((payload.tokenVersion ?? 0) !== user.tokenVersion) {
      res.status(401).json({
        jsonrpc: "2.0",
        error: {
          code: -32001,
          message: "Token has been revoked or rotated. Mint or copy your new token.",
        },
        id: null,
      });
      return null;
    }
    return { userId: user.id, payload };
  } catch {
    res.status(401).json({
      jsonrpc: "2.0",
      error: { code: -32001, message: "Invalid or expired Bearer token." },
      id: null,
    });
    return null;
  }
}

export async function handleMcpPost(req: Request, res: Response): Promise<void> {
  const auth = await authenticateMcpRequest(req, res);
  if (!auth) return;
  const { userId, payload } = auth;

  const sessionId = req.headers["mcp-session-id"] as string | undefined;

  try {
    if (sessionId) {
      const existing = sessions.get(sessionId);
      if (!existing) {
        res.status(404).json({
          jsonrpc: "2.0",
          error: { code: -32000, message: "Unknown or expired MCP session ID." },
          id: null,
        });
        return;
      }
      if (existing.userId !== userId) {
        res.status(403).json({
          jsonrpc: "2.0",
          error: { code: -32001, message: "Session belongs to another user." },
          id: null,
        });
        return;
      }
      await existing.transport.handleRequest(req, res, req.body);
      return;
    }

    if (isInitializeRequest(req.body)) {
      const server = createUserMcpServer(userId, payload);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (sid) => {
          sessions.set(sid, { transport, server, userId });
        },
      });

      transport.onclose = () => {
        if (transport.sessionId) {
          sessions.delete(transport.sessionId);
        }
      };

      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
      return;
    }

    // Fallback stateless single-request transport if a client calls without initializing a session
    const statelessServer = createUserMcpServer(userId, payload);
    const statelessTransport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    res.on("close", () => {
      void statelessTransport.close();
      void statelessServer.close();
    });
    await statelessServer.connect(statelessTransport);
    await statelessTransport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("[mcp] Error handling POST /mcp:", err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal MCP server error" },
        id: null,
      });
    }
  }
}

export async function handleMcpGetOrDelete(req: Request, res: Response): Promise<void> {
  const auth = await authenticateMcpRequest(req, res);
  if (!auth) return;
  const userId = auth.userId;

  const sessionId = req.headers["mcp-session-id"] as string | undefined;
  if (!sessionId) {
    res.status(400).json({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Missing Mcp-Session-Id header." },
      id: null,
    });
    return;
  }

  const existing = sessions.get(sessionId);
  if (!existing) {
    res.status(404).json({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Unknown or expired MCP session ID." },
      id: null,
    });
    return;
  }
  if (existing.userId !== userId) {
    res.status(403).json({
      jsonrpc: "2.0",
      error: { code: -32001, message: "Session belongs to another user." },
      id: null,
    });
    return;
  }

  await existing.transport.handleRequest(req, res);
}

export async function closeAllMcpSessions(): Promise<void> {
  for (const entry of sessions.values()) {
    await entry.transport.close();
    await entry.server.close();
  }
  sessions.clear();
}
