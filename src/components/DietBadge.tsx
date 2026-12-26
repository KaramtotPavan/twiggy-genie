"use client";

export function DietBadge({
  vegType,
  jainFriendly,
}: {
  vegType: string;
  jainFriendly?: boolean;
}) {
  const lower = vegType.toLowerCase();
  const isVeg = lower === "veg";
  const isEgg = lower === "egg";

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={`inline-flex h-4 w-4 items-center justify-center rounded-[4px] border-2 ${
          isVeg
            ? "border-[#0F8A65]"
            : isEgg
            ? "border-amber-500"
            : "border-[#E43B4F]"
        }`}
        title={isVeg ? "Vegetarian" : isEgg ? "Eggetarian" : "Non-Vegetarian"}
      >
        {isVeg ? (
          <span className="h-2 w-2 rounded-full bg-[#0F8A65]" />
        ) : isEgg ? (
          <span className="h-2 w-2 rounded-full bg-amber-500" />
        ) : (
          <span
            className="h-0 w-0 border-x-[4px] border-b-[7px] border-x-transparent border-b-[#E43B4F]"
          />
        )}
      </span>
      {jainFriendly && (
        <span className="rounded-full bg-[#EAFDE8] px-1.5 py-0.5 text-[10px] font-bold text-[#0F8A65]">
          JAIN
        </span>
      )}
    </span>
  );
}
