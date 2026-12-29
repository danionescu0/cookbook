import { describe, expect, it } from "vitest";
import { scaleIngredientQuantity } from "../frontoffice/ingredientScaling";

describe("scaleIngredientQuantity", () => {
  it("returns the text unchanged at ratio 1, without reformatting its number", () => {
    expect(scaleIngredientQuantity("400 g linte verde", 1)).toBe("400 g linte verde");
  });

  it("scales a plain integer quantity", () => {
    expect(scaleIngredientQuantity("400 g linte verde", 3)).toBe("1200 g linte verde");
    expect(scaleIngredientQuantity("1 morcov tăiat felii", 3)).toBe("3 morcov tăiat felii");
  });

  it("scales a decimal quantity", () => {
    expect(scaleIngredientQuantity("0.5 g oregano", 2)).toBe("1 g oregano");
    expect(scaleIngredientQuantity("1.5 teaspoon vanilla extract", 2)).toBe(
      "3 teaspoon vanilla extract"
    );
  });

  it("rounds to at most 2 decimal places with no trailing zeros", () => {
    expect(scaleIngredientQuantity("1 carrot, sliced", 1.25)).toBe("1.25 carrot, sliced");
    expect(scaleIngredientQuantity("1 egg", 1 / 3)).toBe("0.33 egg");
  });

  it("scales a bare unicode vulgar fraction", () => {
    expect(scaleIngredientQuantity("½ cup Medjool dates, soaked", 2)).toBe("1 cup Medjool dates, soaked");
    expect(scaleIngredientQuantity("¾ cup raw cacao powder", 2)).toBe("1.5 cup raw cacao powder");
  });

  it("scales a mixed number written as digit+unicode fraction", () => {
    expect(scaleIngredientQuantity("1½ cups mashed avocado", 2)).toBe("3 cups mashed avocado");
  });

  it("scales a mixed number written as 'whole numerator/denominator'", () => {
    expect(scaleIngredientQuantity("1 1/2 cups flour", 2)).toBe("3 cups flour");
  });

  it("scales a bare ascii fraction", () => {
    expect(scaleIngredientQuantity("1/2 cup water", 2)).toBe("1 cup water");
  });

  it("scales both ends of a range", () => {
    expect(scaleIngredientQuantity("2-3 tablespoons honey", 2)).toBe("4-6 tablespoons honey");
  });

  it("leaves a line with no leading quantity unchanged", () => {
    expect(scaleIngredientQuantity("sare", 3)).toBe("sare");
    expect(scaleIngredientQuantity("red beans & red pepper (optional)", 3)).toBe(
      "red beans & red pepper (optional)"
    );
  });

  it("leaves a non-numeric lead-in unchanged even if a number appears later in the line", () => {
    expect(scaleIngredientQuantity("Pentru 10 portii: 2 kg de burtă de vacă", 2)).toBe(
      "Pentru 10 portii: 2 kg de burtă de vacă"
    );
  });
});
