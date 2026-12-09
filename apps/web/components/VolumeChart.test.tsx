import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { TransferRow } from "@/lib/api";
import { VolumeChart } from "./VolumeChart";

let capturedChartData: { date: string; volume: number }[] = [];

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: ReactNode }) => (
    <div data-testid="responsive-container">{children}</div>
  ),
  BarChart: ({
    data,
    children
  }: {
    data: { date: string; volume: number }[];
    children: ReactNode;
  }) => {
    capturedChartData = data;
    return (
      <div data-testid="bar-chart" data-points={JSON.stringify(data)}>
        {children}
      </div>
    );
  },
  CartesianGrid: () => <div data-testid="cartesian-grid" />,
  XAxis: ({ dataKey }: { dataKey: string }) => <div data-testid="x-axis" data-key={dataKey} />,
  YAxis: () => <div data-testid="y-axis" />,
  Tooltip: () => <div data-testid="tooltip" />,
  Bar: ({ dataKey }: { dataKey: string }) => <div data-testid="bar" data-key={dataKey} />
}));

function makeTransfer(overrides: Partial<TransferRow> = {}): TransferRow {
  return {
    id: 1,
    contractId: 10,
    ledger: 1000,
    txHash: "a".repeat(64),
    from: "GAAA",
    to: "GBBB",
    asset: "USDC",
    amount: "100",
    createdAt: "2026-05-01T12:00:00.000Z",
    ...overrides
  };
}

describe("VolumeChart", () => {
  it("renders the empty state without crashing when there are zero transfers", () => {
    capturedChartData = [];
    render(<VolumeChart transfers={[]} />);

    expect(screen.getByText("No transfer volume yet")).toBeInTheDocument();
    expect(
      screen.getByText("Volume will appear here once transfers are indexed for this contract.")
    ).toBeInTheDocument();
    expect(screen.queryByTestId("bar-chart")).not.toBeInTheDocument();
  });

  it("renders a single day bucket for a single transfer data point", () => {
    capturedChartData = [];
    render(
      <VolumeChart
        transfers={[
          makeTransfer({ id: 1, asset: "USDC", amount: "250", createdAt: "2026-05-10T08:30:00.000Z" })
        ]}
      />
    );

    expect(screen.getByTestId("responsive-container")).toBeInTheDocument();
    expect(screen.getByTestId("bar-chart")).toBeInTheDocument();
    expect(screen.getByTestId("x-axis")).toHaveAttribute("data-key", "date");
    expect(screen.getByTestId("bar")).toHaveAttribute("data-key", "volume");
    expect(capturedChartData).toEqual([{ date: "2026-05-10", volume: 250 }]);
  });

  it("aggregates volume across multiple assets per day and sorts dates chronologically", () => {
    capturedChartData = [];
    const transfers: TransferRow[] = [
      makeTransfer({ id: 1, asset: "USDC", amount: "300", createdAt: "2026-05-03T15:00:00.000Z" }),
      makeTransfer({ id: 2, asset: "XLM", amount: "150", createdAt: "2026-05-01T09:00:00.000Z" }),
      makeTransfer({ id: 3, asset: "EURC", amount: "50", createdAt: "2026-05-01T21:45:00.000Z" }),
      makeTransfer({ id: 4, asset: "XLM", amount: "700", createdAt: "2026-05-02T00:01:00.000Z" }),
      makeTransfer({ id: 5, asset: "USDC", amount: "200", createdAt: "2026-05-03T01:00:00.000Z" })
    ];

    render(<VolumeChart transfers={transfers} />);

    expect(screen.getByTestId("bar-chart")).toBeInTheDocument();
    expect(capturedChartData).toEqual([
      { date: "2026-05-01", volume: 200 },
      { date: "2026-05-02", volume: 700 },
      { date: "2026-05-03", volume: 500 }
    ]);
  });
});
