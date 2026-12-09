import type { Metadata } from "next";
import { AddContractForm } from "@/components/AddContractForm";
import { ContractsTable } from "@/components/ContractsTable";
import { ContractsOnboarding } from "@/components/ContractsOnboarding";
import { EmptyState } from "@/components/ui/EmptyState";
import { listContracts, listEvents, type Contract } from "@/lib/api";
import { getSession } from "@/lib/session-server";

export const metadata: Metadata = {
  title: "Contracts"
};

async function attachLastIndexedAt(contracts: Contract[]): Promise<Contract[]> {
  return Promise.all(
    contracts.map(async (contract) => {
      if (contract.lastIndexedAt !== undefined) {
        return contract;
      }
      try {
        const events = await listEvents(contract.id, { limit: 1 });
        const latest = events.data[0]?.createdAt ?? null;
        return { ...contract, lastIndexedAt: latest };
      } catch {
        return { ...contract, lastIndexedAt: null };
      }
    })
  );
}

export default async function ContractsPage() {
  const [page, session] = await Promise.all([listContracts(), getSession()]);
  const contracts = await attachLastIndexedAt(page.data);
  const authenticated = Boolean(session);

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-2xl font-bold">Contracts</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Registered Soroban contracts being indexed.</p>
      </div>

      {page.data.length === 0 ? (
        authenticated ? (
          <ContractsOnboarding />
        ) : (
          <EmptyState title="No contracts registered yet" />
        )
      ) : (
        <>
          <ContractsTable
            initialContracts={contracts}
            initialNextCursor={page.nextCursor}
          />

          {authenticated && (
            <div>
              <h2 className="mb-3 text-lg font-semibold">Add contract</h2>
              <AddContractForm />
            </div>
          )}
        </>
      )}
    </div>
  );
}