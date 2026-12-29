import { useLanguage } from "../i18n/LanguageContext";
import {
  DropletIcon,
  DrumstickIcon,
  FlameIcon,
  ScaleIcon,
  ServingsIcon,
  SugarCubesIcon,
  WheatIcon,
} from "../ui/nutritionIcons";
import type { Nutrition } from "../types";

interface NutritionPanelProps {
  nutrition: Nutrition;
  // The reader's current pick from the portions stepper near the ingredients list — omitted (or
  // equal to estimated_servings) renders exactly as the recipe was originally sized for. Per-
  // serving figures below are deliberately NOT rescaled by this: one serving's content doesn't
  // change just because you make more or fewer of them. Only the whole-batch figures (total
  // weight, and the extra "total for N portions" row) scale with it.
  portions?: number | null;
}

// "g" isn't meaningfully more readable than "kg" for a several-kilogram pot of soup — same
// threshold a kitchen scale's own display would switch at.
function formatWeight(grams: number): string {
  return grams >= 1000 ? `${(grams / 1000).toFixed(1)} kg` : `${Math.round(grams)} g`;
}

export function NutritionPanel({ nutrition, portions }: NutritionPanelProps) {
  const { t } = useLanguage();

  if (nutrition.status !== "done" || !nutrition.totals) {
    return null;
  }

  // Per serving is the more meaningful number for a reader deciding what to eat; total-recipe
  // figures are shown as a fallback only when there's no servings estimate to divide by.
  const values = nutrition.per_serving ?? nutrition.totals;
  const isPerServing = nutrition.per_serving !== null;
  const displayedServings = portions ?? nutrition.estimated_servings;

  const tiles = [
    { Icon: FlameIcon, value: Math.round(values.calories), unit: "kcal", label: t.nutrition.calories },
    { Icon: DrumstickIcon, value: Math.round(values.protein_g), unit: "g", label: t.nutrition.protein },
    { Icon: WheatIcon, value: Math.round(values.carbs_g), unit: "g", label: t.nutrition.carbs },
    { Icon: SugarCubesIcon, value: Math.round(values.sugars_g), unit: "g", label: t.nutrition.sugars },
    { Icon: DropletIcon, value: Math.round(values.fat_g), unit: "g", label: t.nutrition.fat },
  ];

  const ratio =
    portions && nutrition.estimated_servings ? portions / nutrition.estimated_servings : 1;
  const scaledTotalGrams = nutrition.total_grams !== null ? nutrition.total_grams * ratio : null;
  // Only once the reader has actually moved the stepper away from how the recipe's ingredients
  // were originally sized — otherwise this would just repeat the per-serving tiles above.
  const showBatchTotal = isPerServing && ratio !== 1;
  const batchTiles = showBatchTotal
    ? [
        {
          Icon: FlameIcon,
          value: Math.round(nutrition.totals.calories * ratio),
          unit: "kcal",
          label: t.nutrition.calories,
        },
        {
          Icon: DrumstickIcon,
          value: Math.round(nutrition.totals.protein_g * ratio),
          unit: "g",
          label: t.nutrition.protein,
        },
        {
          Icon: WheatIcon,
          value: Math.round(nutrition.totals.carbs_g * ratio),
          unit: "g",
          label: t.nutrition.carbs,
        },
        {
          Icon: SugarCubesIcon,
          value: Math.round(nutrition.totals.sugars_g * ratio),
          unit: "g",
          label: t.nutrition.sugars,
        },
        {
          Icon: DropletIcon,
          value: Math.round(nutrition.totals.fat_g * ratio),
          unit: "g",
          label: t.nutrition.fat,
        },
      ]
    : [];

  return (
    <section
      aria-labelledby="nutrition-heading"
      className="mt-8 rounded-lg bg-cream-card p-5 ring-1 ring-black/5 print:mt-3 print:p-2 print:ring-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="nutrition-heading"
          className="font-serif text-xl font-semibold text-ink print:text-base"
        >
          {t.nutrition.heading}
        </h2>
        <div className="flex flex-wrap items-center gap-2 print:text-xs">
          {displayedServings && (
            <span className="flex items-center gap-1.5 rounded-full bg-olive-light px-3 py-1 text-sm text-ink/80 print:bg-transparent print:px-0 print:py-0">
              <ServingsIcon className="h-4 w-4 text-olive print:hidden" />
              {t.nutrition.servesEstimate.replace("{count}", String(displayedServings))}
            </span>
          )}
          {scaledTotalGrams && (
            <span className="flex items-center gap-1.5 rounded-full bg-olive-light px-3 py-1 text-sm text-ink/80 print:bg-transparent print:px-0 print:py-0">
              <ScaleIcon className="h-4 w-4 text-olive print:hidden" />
              {t.nutrition.totalWeight.replace("{amount}", formatWeight(scaledTotalGrams))}
            </span>
          )}
        </div>
      </div>

      <p className="mt-1 text-xs text-ink/50">
        <span>{isPerServing ? t.nutrition.perServing : t.nutrition.wholeRecipe}</span>
        <span className="print:hidden">
          {" · "}
          {t.nutrition.estimateNote}
        </span>
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5 print:mt-2 print:gap-1">
        {tiles.map(({ Icon, value, unit, label }) => (
          <div
            key={label}
            className="flex flex-col items-center gap-1 rounded-md bg-white/70 p-3 text-center ring-1 ring-black/5 print:gap-0 print:bg-transparent print:p-1 print:ring-0"
          >
            <Icon className="h-6 w-6 text-terracotta print:hidden" />
            <span className="font-serif text-xl font-semibold text-ink print:text-sm">
              {value}
              <span className="ml-0.5 text-xs font-normal text-ink/50">{unit}</span>
            </span>
            <span className="text-xs text-ink/60">{label}</span>
          </div>
        ))}
      </div>

      {showBatchTotal && (
        <>
          <p className="mt-4 text-xs font-semibold text-ink/60 print:mt-2">
            {t.nutrition.totalForPortions.replace("{count}", String(portions))}
          </p>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-5 print:mt-1 print:gap-1">
            {batchTiles.map(({ Icon, value, unit, label }) => (
              <div
                key={label}
                className="flex flex-col items-center gap-1 rounded-md bg-white/70 p-3 text-center ring-1 ring-black/5 print:gap-0 print:bg-transparent print:p-1 print:ring-0"
              >
                <Icon className="h-6 w-6 text-olive print:hidden" />
                <span className="font-serif text-xl font-semibold text-ink print:text-sm">
                  {value}
                  <span className="ml-0.5 text-xs font-normal text-ink/50">{unit}</span>
                </span>
                <span className="text-xs text-ink/60">{label}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
