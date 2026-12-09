import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ContractStats } from "@/lib/api";
import { StatsCards } from "./StatsCards";

const sampleStats: ContractStats = {
  transferCount: 1234,
  uniqueSenders: 42,
  uniqueReceivers: 89,
  volumeByAsset: [
    { asset: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC", volume: "500000000" },
    { asset: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75", volume: "12500000" }
  ]
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("StatsCards", () => {
  it("renders transfer counts, unique participants, and volume by asset", () => {
    render(<StatsCards stats={sampleStats} />);

    expect(screen.getByText("Transfers")).toBeInTheDocument();
    expect(screen.getByText((1234).toLocaleString())).toBeInTheDocument();
    expect(screen.getByText("Unique senders")).toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();
    expect(screen.getByText("Unique receivers")).toBeInTheDocument();
    expect(screen.getByText("89")).toBeInTheDocument();

    expect(screen.getByText("Volume by asset")).toBeInTheDocument();
    expect(
      screen.getByText("CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC")
    ).toBeInTheDocument();
    expect(screen.getByText("500000000")).toBeInTheDocument();
    expect(
      screen.getByText("CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75")
    ).toBeInTheDocument();
    expect(screen.getByText("12500000")).toBeInTheDocument();
  });

  it("renders empty volume message when volumeByAsset is empty", () => {
    const emptyStats: ContractStats = {
      transferCount: 0,
      uniqueSenders: 0,
      uniqueReceivers: 0,
      volumeByAsset: []
    };

    render(<StatsCards stats={emptyStats} />);

    expect(screen.getAllByText("0")).toHaveLength(3);
    expect(screen.getByText("No transfer volume yet.")).toBeInTheDocument();
  });

  it("shows loading state when loading is true and stats are absent", () => {
    const { container } = render(<StatsCards loading />);

    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(screen.getByText(/loading contract stats/i)).toBeInTheDocument();
  });

  it("refreshes stats from the API when Refresh is clicked and displays errors on failure", async () => {
    const updatedStats: ContractStats = {
      transferCount: 2000,
      uniqueSenders: 50,
      uniqueReceivers: 95,
      volumeByAsset: [{ asset: "XLM", volume: "99999" }]
    };

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify(updatedStats), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        })
      )
      .mockResolvedValueOnce(new Response("error", { status: 503 }));

    render(<StatsCards stats={sampleStats} contractId={7} />);

    const refreshBtn = screen.getByRole("button", { name: /refresh contract stats/i });
    await userEvent.click(refreshBtn);

    await waitFor(() => {
      expect(screen.getByText((2000).toLocaleString())).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/contracts/7/stats", { cache: "no-store" });
    expect(screen.getByText("XLM")).toBeInTheDocument();

    await userEvent.click(refreshBtn);
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/request failed with 503/i);
    });
  });
});
