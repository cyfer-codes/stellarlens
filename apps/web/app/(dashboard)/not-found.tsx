import Link from "next/link";

export default function DashboardNotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center rounded-lg border border-dashed border-gray-300 dark:border-gray-700 px-6 py-12 text-center">
      <p className="text-xs font-semibold uppercase tracking-widest text-gray-500 dark:text-gray-400">
        404 · StellarLens
      </p>
      <h1 className="mt-2 text-2xl font-bold text-gray-900 dark:text-gray-100">
        Page not found
      </h1>
      <p className="mt-2 max-w-md text-sm text-gray-600 dark:text-gray-400">
        The dashboard route or contract you requested doesn&apos;t exist or may have been removed.
      </p>
      <div className="mt-6">
        <Link
          href="/contracts"
          className="inline-flex items-center rounded bg-gray-900 dark:bg-gray-100 px-4 py-2 text-sm font-medium text-white dark:text-gray-900 hover:bg-gray-800 dark:hover:bg-gray-200 transition-colors"
        >
          Back to Contracts
        </Link>
      </div>
    </div>
  );
}
