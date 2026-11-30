"use client";

import { Store } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Field, inputClass } from "@/components/ui";
import type { Settings } from "@/lib/types";
import { SectionCard } from "./section-card";
import { useSaveSettings } from "./use-save";

export function RestaurantSection({ settings }: { settings: Settings }) {
  const [name, setName] = useState(settings.restaurantName);
  const [address, setAddress] = useState(settings.address);
  const [gstin, setGstin] = useState(settings.gstin);
  const { save, saving } = useSaveSettings();

  useEffect(() => {
    setName(settings.restaurantName);
    setAddress(settings.address);
    setGstin(settings.gstin);
  }, [settings.restaurantName, settings.address, settings.gstin]);

  const dirty = name !== settings.restaurantName || address !== settings.address || gstin !== settings.gstin;
  const valid = name.trim().length >= 2;

  return (
    <SectionCard
      title="Restaurant"
      description="Printed on bills and shown in the header."
      icon={<Store className="size-4" />}
      footer={
        <Button
          disabled={!dirty || !valid}
          loading={saving}
          onClick={() => save({ restaurantName: name.trim(), address: address.trim(), gstin: gstin.trim().toUpperCase() }, "Restaurant details saved")}
        >
          Save
        </Button>
      }
    >
      <div className="grid gap-3">
        <Field label="Restaurant name" hint={valid ? undefined : "At least 2 characters"}>
          <input className={inputClass} value={name} maxLength={60} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="Address">
          <textarea
            className={`${inputClass} h-auto min-h-16 py-2`}
            value={address}
            maxLength={200}
            rows={2}
            onChange={(event) => setAddress(event.target.value)}
          />
        </Field>
        <Field label="GSTIN">
          <input className={`${inputClass} uppercase`} value={gstin} maxLength={20} onChange={(event) => setGstin(event.target.value)} />
        </Field>
      </div>
    </SectionCard>
  );
}
