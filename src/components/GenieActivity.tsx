const labels: Record<string, string> = {
  search_restaurants: "Restaurant search", search_dishes: "Dish search",
  get_menu: "Menu lookup", validate_dietary_constraints: "Diet and allergen check",
  compare_options: "Dish comparison", optimize_meal: "Meal suggestions",
  add_to_cart: "Cart update", remove_from_cart: "Item removal",
  update_quantity: "Quantity change", view_cart: "Cart review",
  authorize_budget_increase: "Budget approval", preview_order: "Total and checkout review",
  confirm_high_value_order: "Additional approval", place_order: "Order placement",
  track_order: "Order tracking", cancel_order: "Order cancellation",
  get_order_history: "Order history", create_support_ticket: "Support request",
};

type Step = {toolName: string; output?: unknown; state: string};

// Render only known action labels and result states. Tool arguments, identifiers,
// addresses and raw responses never appear in the activity panel.
export function GenieActivity({steps}: {steps: Step[]}) {
  if (!steps.length) return null;
  return (
    <details className="mt-3 border-t border-indigo-100 pt-2 text-xs text-slate-600">
      <summary className="cursor-pointer font-semibold text-indigo-700">
        Genie activity ({steps.length})
      </summary>
      <ol className="mt-2 space-y-1.5">
        {steps.map(({toolName, output, state}, i) => {
          const result = output as {isError?: boolean; error_code?: string; ok?: boolean} | undefined;
          const failed = state === "output-error" || state === "output-denied" ||
            result?.isError || result?.error_code || result?.ok === false;
          const done = state === "output-available" && output != null;
          return (
            <li key={i} className="flex justify-between gap-3">
              <span>{labels[toolName] ?? "Service request"}</span>
              <span className={failed ? "text-rose-700" : "text-teal-700"}>
                {failed ? "Blocked or failed" : done ? "Complete" : "In progress"}
              </span>
            </li>
          );
        })}
      </ol>
    </details>
  );
}
