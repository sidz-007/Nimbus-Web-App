import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "NimbusLab | Cloud Resource Console",
  description: "A simulated IaaS console for provisioning, metering, and managing virtual machines.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark">
      <body>{children}</body>
    </html>
  );
}
