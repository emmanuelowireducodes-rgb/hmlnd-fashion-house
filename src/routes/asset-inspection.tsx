import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

export const Route = createFileRoute("/asset-inspection")({
  component: AssetInspectionRoute,
});

function AssetInspectionRoute() {
  const [View, setView] = useState<React.ComponentType | null>(null);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    let active = true;
    void import("@/features/customised/AssetInspectionView").then((module) => {
      if (active) setView(() => module.AssetInspectionView);
    });
    return () => {
      active = false;
    };
  }, []);
  if (!import.meta.env.DEV) return <main>Not found</main>;
  if (!View) return <main style={{ padding: 32 }}>Loading garment inspection view…</main>;
  return <View />;
}
