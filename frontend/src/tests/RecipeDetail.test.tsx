import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RecipeDetail } from "../frontoffice/RecipeDetail";
import { AuthProvider, AUTH_STORAGE_KEY } from "../auth/AuthContext";
import { LanguageProvider } from "../i18n/LanguageContext";
import { api } from "../api/client";
import type { Nutrition, Recipe } from "../types";

vi.mock("../api/client", () => ({
  api: {
    getRecipe: vi.fn(),
    getNutrition: vi.fn(),
    me: vi.fn(),
    listFavorites: vi.fn(),
    favoriteRecipe: vi.fn(),
    unfavoriteRecipe: vi.fn(),
    listRecipeShares: vi.fn(),
  },
  BASE_URL: "http://localhost:8000",
  setAuthToken: vi.fn(),
  setUnauthorizedHandler: vi.fn(),
}));

const mockedApi = vi.mocked(api);

const cake: Recipe = {
  id: 1,
  title: "Cake",
  slug: "cake",
  description: "A rich chocolate cake.",
  ingredients: ["flour", "sugar"],
  steps: ["Mix", "Bake"],
  tips: ["Let it cool before frosting"],
  images: ["/images/cake.jpg"],
  language: "en",
  category_id: 1,
  source_url: "https://example.com/cake",
  status: "approved",
  added_at: "2026-07-23T00:00:00Z",
  approved_at: "2026-07-23T00:00:00Z",
  available_languages: ["en"],
  processing_status: null,
  owner_user_id: 1,
  owner_email: null,
  is_shared: false,
  import_reviewed_at: "2026-07-23T00:00:00Z",
  shared_from_recipe_id: null,
};

beforeEach(() => {
  vi.resetAllMocks();
  // Not localStorage.clear() — that would also wipe the language key the global test setup
  // seeds in its own beforeEach (see src/tests/setup.ts), which runs before this one.
  window.localStorage.removeItem(AUTH_STORAGE_KEY);
  // Not under test here (see NutritionPanel.test.tsx) — just needs to resolve so RecipeDetail's
  // best-effort fetch doesn't reject.
  mockedApi.getNutrition.mockResolvedValue({
    status: "not_enriched",
    error: null,
    estimated_servings: null,
    total_grams: null,
    totals: null,
    per_serving: null,
    per_ingredient: [],
  });
});

function renderDetail(id = "1") {
  return render(
    <LanguageProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={[`/recipes/${id}`]}>
          <Routes>
            <Route path="/recipes/:id" element={<RecipeDetail />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </LanguageProvider>
  );
}

describe("RecipeDetail", () => {
  it("shows the recipe's full details once loaded", async () => {
    mockedApi.getRecipe.mockResolvedValue(cake);

    renderDetail();

    expect(await screen.findByRole("heading", { name: "Cake" })).toBeInTheDocument();
    expect(screen.getByText("A rich chocolate cake.")).toBeInTheDocument();
    expect(screen.getByText("flour")).toBeInTheDocument();
    expect(screen.getByText("Mix")).toBeInTheDocument();
    expect(screen.getByText("Let it cool before frosting")).toBeInTheDocument();
    expect(screen.getByAltText("Cake")).toHaveAttribute(
      "src",
      "http://localhost:8000/images/cake.jpg"
    );
    expect(mockedApi.getRecipe).toHaveBeenCalledWith(1, "en");
  });

  it("shows a link to the original source that opens in a new tab", async () => {
    mockedApi.getRecipe.mockResolvedValue(cake);

    renderDetail();

    const link = await screen.findByRole("link", { name: "View original recipe on example.com ↗" });
    expect(link).toHaveAttribute("href", "https://example.com/cake");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("does not show a source link for a manually-added recipe", async () => {
    mockedApi.getRecipe.mockResolvedValue({ ...cake, source_url: null });

    renderDetail();

    await screen.findByRole("heading", { name: "Cake" });
    expect(screen.queryByRole("link", { name: /View original recipe/ })).not.toBeInTheDocument();
  });

  it("shows a not-published message for an unapproved recipe", async () => {
    mockedApi.getRecipe.mockResolvedValue({ ...cake, status: "unapproved" });

    renderDetail();

    expect(await screen.findByText("This recipe isn't published yet.")).toBeInTheDocument();
    expect(screen.queryByText("flour")).not.toBeInTheDocument();
  });

  it("shows an error when the recipe fails to load", async () => {
    mockedApi.getRecipe.mockRejectedValue(new Error("boom"));

    renderDetail();

    expect(await screen.findByRole("alert")).toHaveTextContent("boom");
  });

  it("shows a favorite toggle when logged in and saves via the API", async () => {
    window.localStorage.setItem(AUTH_STORAGE_KEY, "a-token");
    mockedApi.me.mockResolvedValue({
      id: 1,
      email: "someone@example.com",
      is_admin: false,
      is_super_admin: false,
      imported_recipes_count: 0,
    });
    mockedApi.listFavorites.mockResolvedValue([]);
    mockedApi.favoriteRecipe.mockResolvedValue(undefined);
    mockedApi.getRecipe.mockResolvedValue(cake);
    const user = userEvent.setup();

    renderDetail();
    await screen.findByRole("heading", { name: "Cake" });

    const favoriteButton = await screen.findByRole("button", { name: "Save recipe" });
    await user.click(favoriteButton);

    await waitFor(() => expect(mockedApi.favoriteRecipe).toHaveBeenCalledWith(1));
  });

  it("does not show a favorite toggle when logged out", async () => {
    mockedApi.getRecipe.mockResolvedValue(cake);

    renderDetail();

    await screen.findByRole("heading", { name: "Cake" });
    expect(screen.queryByRole("button", { name: "Save recipe" })).not.toBeInTheDocument();
  });

  it("opens the send-to-a-friend dialog from the detail page", async () => {
    mockedApi.getRecipe.mockResolvedValue(cake);
    mockedApi.listRecipeShares.mockResolvedValue([]);
    const user = userEvent.setup();

    renderDetail();
    await screen.findByRole("heading", { name: "Cake" });

    await user.click(screen.getByRole("button", { name: "Send to a friend" }));

    expect(await screen.findByRole("button", { name: "Create a link" })).toBeInTheDocument();
    expect(mockedApi.listRecipeShares).toHaveBeenCalledWith(1);
  });

  it("renders a '### ' sub-group label as a heading, not a bullet/numbered item", async () => {
    mockedApi.getRecipe.mockResolvedValue({
      ...cake,
      ingredients: ["### For the cake", "flour", "sugar"],
      steps: ["### For the cake", "Mix", "Bake"],
    });

    renderDetail();
    await screen.findByRole("heading", { name: "Cake" });

    // Two headings with this text: the ingredients group label and the steps group label.
    const labels = screen.getAllByText("For the cake");
    expect(labels).toHaveLength(2);
    expect(screen.queryByText("### For the cake")).not.toBeInTheDocument();

    // Step numbering is unaffected by the header occupying the first array slot.
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.queryByText("3")).not.toBeInTheDocument();
  });

  describe("printing", () => {
    it("triggers the browser's print dialog from the print button", async () => {
      mockedApi.getRecipe.mockResolvedValue(cake);
      const printSpy = vi.fn();
      window.print = printSpy;
      const user = userEvent.setup();

      renderDetail();
      await screen.findByRole("heading", { name: "Cake" });

      await user.click(screen.getByRole("button", { name: "Print recipe" }));

      expect(printSpy).toHaveBeenCalledTimes(1);
    });

    it("shows a QR code and the canonical URL for a public recipe", async () => {
      mockedApi.getRecipe.mockResolvedValue({ ...cake, is_shared: true });

      renderDetail();
      await screen.findByRole("heading", { name: "Cake" });

      const canonical = `${window.location.origin}/en/recipes/1-cake`;
      expect(screen.getByText("Scan or visit this recipe online:")).toBeInTheDocument();
      expect(screen.getByText(canonical)).toBeInTheDocument();
      expect(screen.getByRole("img", { name: canonical })).toBeInTheDocument();
    });

    it("doesn't show a QR code/URL for a private recipe", async () => {
      mockedApi.getRecipe.mockResolvedValue(cake); // is_shared: false in the shared fixture

      renderDetail();
      await screen.findByRole("heading", { name: "Cake" });

      expect(screen.queryByText(/Scan or visit/)).not.toBeInTheDocument();
    });
  });

  describe("portions stepper", () => {
    const nutritionWithServings: Nutrition = {
      status: "done",
      error: null,
      estimated_servings: 4,
      total_grams: 600,
      totals: { calories: 800, protein_g: 40, carbs_g: 100, sugars_g: 20, fat_g: 24 },
      per_serving: { calories: 200, protein_g: 10, carbs_g: 25, sugars_g: 5, fat_g: 6 },
      per_ingredient: [
        { index: 0, estimated_grams: 100, grams_source: "claude_estimate" },
        { index: 1, estimated_grams: 50, grams_source: "claude_estimate" },
      ],
    };

    it("shows the recipe's base portion count, per-portion weight, and per-ingredient weights", async () => {
      mockedApi.getRecipe.mockResolvedValue({ ...cake, ingredients: ["400 g flour", "100 g sugar"] });
      mockedApi.getNutrition.mockResolvedValue(nutritionWithServings);

      renderDetail();

      expect(await screen.findByText("Portions: 4 (150g)")).toBeInTheDocument();
      const ingredientsSection = screen
        .getByRole("heading", { name: "Ingredients" })
        .closest("section");
      expect(ingredientsSection?.textContent).toContain("400 g flour (100g)");
      expect(ingredientsSection?.textContent).toContain("100 g sugar (50g)");
    });

    it("scales both the ingredients' own quantities and their gram annotations, and adds a nutrition batch total, when portions is increased — leaving per-serving figures untouched", async () => {
      mockedApi.getRecipe.mockResolvedValue({ ...cake, ingredients: ["400 g flour", "100 g sugar"] });
      mockedApi.getNutrition.mockResolvedValue(nutritionWithServings);
      const user = userEvent.setup();

      renderDetail();
      await screen.findByText("Portions: 4 (150g)");

      await user.click(screen.getByRole("button", { name: "Increase portions" }));

      // Per-portion weight is constant; only the count changes.
      expect(await screen.findByText("Portions: 5 (150g)")).toBeInTheDocument();
      const ingredientsSection = screen
        .getByRole("heading", { name: "Ingredients" })
        .closest("section");
      // Both the written quantity (400 -> 500, 100 -> 125) and the independently-computed gram
      // annotation (100 -> 125, 50 -> 63) scale by the same 5/4 ratio — they no longer disagree
      // the way they did before ingredientScaling.ts rewrote the leading quantity too.
      expect(ingredientsSection?.textContent).toContain("500 g flour (125g)");
      expect(ingredientsSection?.textContent).toContain("125 g sugar (63g)");

      // Per-serving nutrition tiles are unaffected by the stepper.
      expect(screen.getByText("Per serving")).toBeInTheDocument();
      expect(screen.getByText("200")).toBeInTheDocument(); // per-serving calories

      // Whole-batch figures scale with the new portion count.
      expect(screen.getByText("Serves ~5")).toBeInTheDocument();
      expect(screen.getByText("~750 g total")).toBeInTheDocument();
      expect(screen.getByText("Total for 5 portions")).toBeInTheDocument();
      expect(screen.getByText("1000")).toBeInTheDocument(); // batch total calories
    });

    it("doesn't let portions drop below 1", async () => {
      mockedApi.getRecipe.mockResolvedValue(cake);
      mockedApi.getNutrition.mockResolvedValue({ ...nutritionWithServings, estimated_servings: 1 });

      renderDetail();

      await screen.findByText("Portions: 1 (600g)");
      expect(screen.getByRole("button", { name: "Decrease portions" })).toBeDisabled();
    });

    it("doesn't show the portions control when there's no servings estimate", async () => {
      mockedApi.getRecipe.mockResolvedValue(cake);
      mockedApi.getNutrition.mockResolvedValue({
        ...nutritionWithServings,
        estimated_servings: null,
        per_serving: null,
      });

      renderDetail();

      await screen.findByRole("heading", { name: "Cake" });
      expect(screen.queryByText(/^Portions:/)).not.toBeInTheDocument();
    });
  });
});
