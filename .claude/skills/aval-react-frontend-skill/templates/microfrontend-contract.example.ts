// Conceptual example only. Adapt to the Module Federation plugin already used by the repository.

export const federationDesign = {
  host: {
    responsibilities: [
      "global navigation",
      "session orchestration",
      "global layout",
      "remote loading and fallbacks",
      "cross-cutting observability",
    ],
  },
  remotes: {
    portfolio: {
      routeNamespace: "/portfolios/*",
      exposes: ["./PortfolioApp"],
    },
    transactions: {
      routeNamespace: "/transactions/*",
      exposes: ["./TransactionsApp"],
    },
  },
  shared: [
    "react",
    "react-dom",
    "official-design-system",
    "stable-contracts-package",
  ],
} as const;
