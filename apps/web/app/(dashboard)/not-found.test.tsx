import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import DashboardNotFound from "./not-found";

describe("DashboardNotFound", () => {
  it("renders a branded 404 heading and explanation", () => {
    render(<DashboardNotFound />);

    expect(screen.getByText(/404/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /page not found/i })).toBeInTheDocument();
    expect(screen.getByText(/doesn't exist or may have been removed/i)).toBeInTheDocument();
  });

  it("includes a link back to the Contracts page", () => {
    render(<DashboardNotFound />);

    const link = screen.getByRole("link", { name: /back to contracts/i });
    expect(link).toHaveAttribute("href", "/contracts");
  });
});
