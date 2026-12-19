export const SYSTEM_CONFIG = {
  hostCount: 4,
  physicalCoresPerHost: 16,
  ramGbPerHost: 32,
  cpuOvercommit: 1.5,
  vcpuPerHost: 24,
  defaultPlacementPolicy: "best_fit" as const,
  billingInrPerVcpuHour: 3,
  billingInrPerGbRamHour: 0.5,
  simulatedHostPowerKw: 0.25,
  imageCatalogue: [
    { slug: "ubuntu-lts", name: "Ubuntu LTS", family: "Linux" },
    { slug: "debian", name: "Debian", family: "Linux" },
    { slug: "rocky-linux", name: "Rocky Linux", family: "Linux" },
    { slug: "alpine", name: "Alpine Linux", family: "Linux" },
  ],
} as const;

export const DEMO_TENANTS = [
  { id: "10000000-0000-0000-0000-000000000001", slug: "robotics-club", name: "Robotics Club" },
  { id: "10000000-0000-0000-0000-000000000002", slug: "coding-club", name: "Coding Club" },
] as const;

export const HOST_CODES = ["H-01", "H-02", "H-03", "H-04"] as const;

export const HOST_ID_CODES: Record<string, string> = {
  "20000000-0000-0000-0000-000000000001": "H-01",
  "20000000-0000-0000-0000-000000000002": "H-02",
  "20000000-0000-0000-0000-000000000003": "H-03",
  "20000000-0000-0000-0000-000000000004": "H-04",
};
