import type { Metadata } from "next";
import AnalyticsDashboard from "@/features/analytics/analytics-dashboard";

export const metadata: Metadata = {
  title: "My analytics",
  robots: { index: false, follow: false },
};

export default function AnalyticsPage() {
  return <AnalyticsDashboard />;
}
