"use client";

import { useState } from "react";
import { useToast } from "@/components/providers";
import { api } from "@/lib/api";

export function useSaveSettings() {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const save = async (patch: Record<string, unknown>, successMessage: string) => {
    setSaving(true);
    try {
      await api("/api/settings", { method: "PATCH", body: patch });
      toast(successMessage, "success");
      return true;
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save settings", "error");
      return false;
    } finally {
      setSaving(false);
    }
  };
  return { save, saving };
}
