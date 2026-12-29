import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { QrCode } from "../frontoffice/QrCode";

describe("QrCode", () => {
  it("renders an accessible SVG with dark modules for the given value", () => {
    render(<QrCode value="https://example.com/recipes/1-cake" />);

    const svg = screen.getByRole("img", { name: "https://example.com/recipes/1-cake" });
    expect(svg.tagName.toLowerCase()).toBe("svg");
    expect(svg.querySelectorAll("rect[fill='#000']").length).toBeGreaterThan(0);
  });

  it("produces a different module pattern for different values", () => {
    const { container: a } = render(<QrCode value="https://example.com/a" />);
    const { container: b } = render(<QrCode value="https://example.com/b" />);

    expect(a.innerHTML).not.toBe(b.innerHTML);
  });
});
