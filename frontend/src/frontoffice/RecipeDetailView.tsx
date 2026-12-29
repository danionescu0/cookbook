import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BASE_URL } from "../api/client";
import { useLanguage } from "../i18n/LanguageContext";
import { isSectionHeader, stripSectionHeader } from "./recipeSections";
import { scaleIngredientQuantity } from "./ingredientScaling";
import { useSeoMeta } from "../seo/useSeoMeta";
import { ImageSlider } from "./ImageSlider";
import { NutritionPanel } from "./NutritionPanel";
import { QrCode } from "./QrCode";
import { hostnameOf } from "../ui/hostnameOf";
import type { Nutrition, Recipe } from "../types";

export interface RecipeDetailSeo {
  // Absolute URL of the canonical (language-prefixed, slug) page for this recipe — omitted when
  // the recipe isn't public (nothing to canonicalize to). Per-language hreflang alternates are
  // deliberately left to sitemap.xml rather than duplicated here (see api/app/routers/sitemap.py)
  // — search engines only need one consistent hreflang source, and the sitemap already has every
  // translation's slug at hand without an extra request.
  canonical?: string;
}

interface RecipeDetailViewProps {
  recipe: Recipe;
  nutrition: Nutrition | null;
  isAuthenticated: boolean;
  isFavorited: boolean;
  onToggleFavorite: () => void;
  backTo: string;
  seo: RecipeDetailSeo;
  // Omitted (not just falsy) hides the button entirely — SharePage.tsx deliberately doesn't pass
  // this on the pre-copy recipient view, since re-sharing only makes sense once they own a copy.
  onSend?: () => void;
}

export function RecipeDetailView({
  recipe,
  nutrition,
  isAuthenticated,
  isFavorited,
  onToggleFavorite,
  backTo,
  seo,
  onSend,
}: RecipeDetailViewProps) {
  const { t } = useLanguage();
  const imageUrl = recipe.images[0] ? `${BASE_URL}${recipe.images[0]}` : undefined;
  const allImageUrls = recipe.images.map((image) => `${BASE_URL}${image}`);
  // Only a manually-added, approved, owner-opted-in-to-share recipe is actually public — see
  // routers/recipes.py's visibility rule. Everything else (private, or shared but still pending
  // moderation) must never get indexing signals or structured data, even though its owner can
  // still view this same page.
  const isPublic = recipe.status === "approved" && recipe.is_shared;

  useSeoMeta({
    title: `${recipe.title} — ${t.brand}`,
    description: recipe.description || undefined,
    image: imageUrl,
    canonical: isPublic ? seo.canonical : undefined,
    noindex: !isPublic,
  });

  const gramsByIndex = new Map(
    (nutrition?.per_ingredient ?? []).map((item) => [item.index, item.estimated_grams])
  );

  // How many portions the recipe's ingredients were originally sized for — the base the
  // stepper below scales away from. Null until nutrition has been estimated (or forever, for a
  // recipe nutrition couldn't make sense of), in which case the portions control doesn't render.
  const baseServings = nutrition?.estimated_servings ?? null;
  const [portions, setPortions] = useState<number | null>(baseServings);

  // Resets the stepper to the recipe's own serving count whenever that becomes known (nutrition
  // loads asynchronously, after this component's first render) or changes underneath the reader
  // (navigating to a different recipe, or a nutrition recalculation landing a new estimate).
  useEffect(() => {
    setPortions(baseServings);
  }, [recipe.id, baseServings]);

  // Drives three independent things as the stepper moves: the per-ingredient grams annotation
  // (already-structured, already-numeric — straightforward), the nutrition totals in
  // NutritionPanel, and — via scaleIngredientQuantity — the leading quantity of each
  // ingredient's own free-text line ("400 g lentils" -> "1200 g lentils" at ratio 3). That last
  // one is pattern-matching on text, not a real amount/unit/name model, so it only catches the
  // common "NUMBER unit ..." shapes (see ingredientScaling.ts); a line with no recognizable
  // leading quantity is left exactly as written rather than guessed at.
  const portionRatio = baseServings && portions ? portions / baseServings : 1;
  // Constant regardless of the stepper — each portion is the same size; scaling up just means
  // making more of them. Shown next to the portions count as a "how big is one serving" cue.
  const perPortionGrams =
    nutrition?.total_grams && baseServings ? nutrition.total_grams / baseServings : null;
  const portionsLabel =
    portions === null
      ? null
      : perPortionGrams !== null
        ? t.detail.portionsWithWeight
            .replace("{count}", String(portions))
            .replace("{grams}", String(Math.round(perPortionGrams)))
        : t.detail.portions.replace("{count}", String(portions));

  // Computed once and shared by the ingredients <ul> below: the plain-string scaling/section-
  // header logic doesn't need to be inlined at the call site.
  const ingredientLines = recipe.ingredients.map((ingredient, index) => {
    if (isSectionHeader(ingredient)) {
      return { type: "header" as const, text: stripSectionHeader(ingredient) };
    }
    const grams = gramsByIndex.get(index);
    return {
      type: "ingredient" as const,
      text: scaleIngredientQuantity(ingredient, portionRatio),
      grams: grams !== undefined ? grams * portionRatio : undefined,
    };
  });
  const stepLines = (() => {
    let stepNumber = 0;
    return recipe.steps.map((step) => {
      if (isSectionHeader(step)) {
        return { type: "header" as const, text: stripSectionHeader(step) };
      }
      stepNumber += 1;
      return { type: "step" as const, number: stepNumber, text: step };
    });
  })();

  return (
    <article className="mx-auto max-w-3xl print:max-w-none">
      {isPublic && (
        <script type="application/ld+json">
          {JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Recipe",
            name: recipe.title,
            ...(allImageUrls.length > 0 ? { image: allImageUrls } : {}),
            ...(recipe.description ? { description: recipe.description } : {}),
            recipeIngredient: recipe.ingredients.map(stripSectionHeader),
            recipeInstructions: recipe.steps.map(stripSectionHeader),
            inLanguage: recipe.language,
            ...(recipe.approved_at ? { datePublished: recipe.approved_at } : {}),
            ...(nutrition?.estimated_servings
              ? { recipeYield: `${nutrition.estimated_servings}` }
              : {}),
            // Deliberately per-serving, matching recipeYield above — schema.org's
            // NutritionInformation is documented as being scoped to one serving of the recipe,
            // not the whole dish's totals (see README Design Decisions, "Recipe structured data").
            ...(nutrition?.per_serving
              ? {
                  nutrition: {
                    "@type": "NutritionInformation",
                    calories: `${Math.round(nutrition.per_serving.calories)} calories`,
                    proteinContent: `${Math.round(nutrition.per_serving.protein_g)} g`,
                    carbohydrateContent: `${Math.round(nutrition.per_serving.carbs_g)} g`,
                    sugarContent: `${Math.round(nutrition.per_serving.sugars_g)} g`,
                    fatContent: `${Math.round(nutrition.per_serving.fat_g)} g`,
                  },
                }
              : {}),
          })}
        </script>
      )}

      <Link to={backTo} className="text-sm text-terracotta hover:underline print:hidden">
        {t.detail.back}
      </Link>

      <div className="mt-2 flex flex-wrap items-center gap-3 print:mt-0">
        <h1 className="font-serif text-3xl font-semibold text-ink sm:text-4xl print:text-xl">
          {recipe.title}
        </h1>
        {isAuthenticated && (
          <button
            type="button"
            onClick={onToggleFavorite}
            aria-pressed={isFavorited}
            className={
              "flex h-9 w-9 items-center justify-center rounded-full text-xl ring-1 ring-black/5 transition-colors print:hidden " +
              (isFavorited
                ? "bg-terracotta text-white"
                : "bg-cream-card text-ink/60 hover:text-terracotta")
            }
          >
            <span aria-hidden="true">{isFavorited ? "♥" : "♡"}</span>
            <span className="sr-only">
              {isFavorited ? t.detail.removeFavorite : t.detail.addFavorite}
            </span>
          </button>
        )}
        {onSend && (
          <button
            type="button"
            onClick={onSend}
            aria-label={t.sharing.sendAction}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-cream-card text-ink/60 ring-1 ring-black/5 transition-colors hover:text-terracotta print:hidden"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4"
              aria-hidden="true"
            >
              <circle cx="18" cy="5" r="3" />
              <circle cx="6" cy="12" r="3" />
              <circle cx="18" cy="19" r="3" />
              <line x1="8.59" y1="10.51" x2="15.42" y2="6.49" />
              <line x1="8.59" y1="13.49" x2="15.42" y2="17.51" />
            </svg>
          </button>
        )}
        <button
          type="button"
          onClick={() => window.print()}
          aria-label={t.detail.print}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-cream-card text-ink/60 ring-1 ring-black/5 transition-colors hover:text-terracotta print:hidden"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-4 w-4"
            aria-hidden="true"
          >
            <polyline points="6 9 6 2 18 2 18 9" />
            <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
            <rect x="6" y="14" width="12" height="8" />
          </svg>
        </button>
      </div>

      {/* No pictures in a printout — see Design Decisions, "Printable recipe". */}
      <div className="print:hidden">
        <ImageSlider images={recipe.images} alt={recipe.title} />
      </div>

      {recipe.description && (
        <p className="mt-4 text-lg text-ink/80 print:mt-1 print:text-sm">{recipe.description}</p>
      )}

      <div className="mt-8 grid gap-8 sm:grid-cols-[1fr_2fr] print:mt-3 print:gap-4">
        {recipe.ingredients.length > 0 && (
          <section aria-labelledby="ingredients-heading">
            <h2
              id="ingredients-heading"
              className="font-serif text-xl font-semibold text-ink print:text-base"
            >
              {t.detail.ingredients}
            </h2>
            {portionsLabel !== null && (
              <div className="mt-2 flex items-center gap-3 print:mt-0.5">
                <span className="text-sm text-ink/70 print:text-xs">{portionsLabel}</span>
                <div className="flex items-center gap-1 print:hidden">
                  <button
                    type="button"
                    onClick={() => setPortions((current) => Math.max(1, (current ?? 1) - 1))}
                    disabled={(portions ?? 1) <= 1}
                    aria-label={t.detail.decreasePortions}
                    className="flex h-6 w-6 items-center justify-center rounded-full bg-cream-card text-ink/70 ring-1 ring-black/10 transition-colors hover:text-terracotta focus-visible:outline disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    onClick={() => setPortions((current) => (current ?? 1) + 1)}
                    aria-label={t.detail.increasePortions}
                    className="flex h-6 w-6 items-center justify-center rounded-full bg-cream-card text-ink/70 ring-1 ring-black/10 transition-colors hover:text-terracotta focus-visible:outline"
                  >
                    +
                  </button>
                </div>
              </div>
            )}
            <ul className="mt-3 space-y-2 print:mt-1 print:space-y-0.5 print:text-sm">
              {ingredientLines.map((line, index) =>
                line.type === "header" ? (
                  <li
                    key={index}
                    className="mt-4 font-serif font-semibold text-ink first:mt-0 print:mt-2"
                  >
                    {line.text}
                  </li>
                ) : (
                  <li key={index} className="flex gap-2 text-ink/90">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-terracotta print:hidden" />
                    <span>
                      {line.text}
                      {line.grams !== undefined && (
                        <span className="text-ink/50"> ({Math.round(line.grams)}g)</span>
                      )}
                    </span>
                  </li>
                )
              )}
            </ul>
          </section>
        )}

        {recipe.steps.length > 0 && (
          <section aria-labelledby="steps-heading">
            <h2
              id="steps-heading"
              className="font-serif text-xl font-semibold text-ink print:text-base"
            >
              {t.detail.steps}
            </h2>
            <ol className="mt-3 space-y-4 print:mt-1 print:space-y-1 print:text-sm">
              {stepLines.map((line, index) =>
                line.type === "header" ? (
                  <li
                    key={index}
                    className="mt-2 font-serif font-semibold text-ink first:mt-0 print:mt-2"
                  >
                    {line.text}
                  </li>
                ) : (
                  <li key={index} className="flex gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-terracotta text-sm font-semibold text-white print:h-5 print:w-5 print:bg-transparent print:text-xs print:text-ink">
                      {line.number}
                    </span>
                    <span className="text-ink/90">{line.text}</span>
                  </li>
                )
              )}
            </ol>
          </section>
        )}
      </div>

      {recipe.tips.length > 0 && (
        <section
          aria-labelledby="tips-heading"
          className="mt-8 rounded-lg bg-olive-light p-4 print:mt-3 print:bg-transparent print:p-0"
        >
          <h2
            id="tips-heading"
            className="font-serif text-xl font-semibold text-ink print:text-base"
          >
            {t.detail.tips}
          </h2>
          <ul className="mt-3 space-y-2 print:mt-1 print:space-y-0.5 print:text-sm">
            {recipe.tips.map((tip) => (
              <li key={tip} className="text-ink/90">
                {tip}
              </li>
            ))}
          </ul>
        </section>
      )}

      {nutrition && <NutritionPanel nutrition={nutrition} portions={portions} />}

      {recipe.source_url && (
        <p className="mt-8 border-t border-black/10 pt-4 text-sm print:hidden">
          <a
            href={recipe.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-terracotta hover:underline"
          >
            {t.detail.sourceLink.replace("{domain}", hostnameOf(recipe.source_url))}
          </a>
        </p>
      )}

      {/* Print-only, and purely additive (nothing else in the page says this) — a printed page
          has no address bar, so this is the only way a reader gets back to the live, scalable
          version. Omitted for a private recipe: there's no public URL to point a QR code at. */}
      {isPublic && seo.canonical && (
        <div className="mt-3 hidden items-center gap-3 border-t border-ink/20 pt-2 print:flex">
          <QrCode value={seo.canonical} size={56} />
          <div className="text-xs text-ink/70">
            <p>{t.detail.printUrlLabel}</p>
            <p className="break-all font-mono">{seo.canonical}</p>
          </div>
        </div>
      )}
    </article>
  );
}
