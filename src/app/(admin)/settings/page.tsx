"use client";

import useSWR from "swr";
import { PaymentSection } from "@/components/settings/payment-section";
import { ProvidersCard } from "@/components/settings/providers-card";
import { RestaurantSection } from "@/components/settings/restaurant-section";
import { TablesSection } from "@/components/settings/tables-section";
import { TaxSection } from "@/components/settings/tax-section";
import { ErrorState, Spinner } from "@/components/ui";
import type { Settings } from "@/lib/types";

export default function SettingsPage() {
  const { data: settings, error, isLoading, mutate } = useSWR<Settings>("/api/settings");

  if (error && !settings) return <ErrorState error={error} retry={() => mutate()} />;
  if (isLoading || !settings) return <Spinner label="Loading settings" />;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-4">
      <div>
        <h1 className="text-xl font-semibold">Settings</h1>
        <p className="text-sm text-muted">Restaurant details, billing rules, tables and voice providers.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <RestaurantSection settings={settings} />
          <TaxSection settings={settings} />
          <PaymentSection settings={settings} />
        </div>
        <div className="flex flex-col gap-4">
          <TablesSection />
          <ProvidersCard />
        </div>
      </div>
    </div>
  );
}
