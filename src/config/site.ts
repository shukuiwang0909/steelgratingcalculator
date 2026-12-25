const env = (import.meta.env ?? {}) as Record<string, string | boolean | undefined>;

/**
 * Production-only gate for measurement tags: Astro/Vite's build-time PROD flag.
 */
export const isProductionBuild = Boolean(env.PROD);

export interface AnalyticsTagsConfig {
  ga4?: string;
  gtm?: string;
  clarity?: string;
  cloudflare?: string;
  plausible?: {
    src?: string;
    domain?: string;
  };
}

export const analyticsTags: AnalyticsTagsConfig = {
  ga4: "G-CLQ8Q8ES9P",
  gtm: "GTM-PCJBQNN3",
  clarity: "zv9ef92rji",
  cloudflare: "b755f072bc2e4bae8ab368f725d6389f",
  plausible: {
    src: "https://plausible.shipsolo.io/js/script.js",
    domain: "steelgratingcalculator.com",
  },
};

export const siteConfig = {
  analyticsTags,
};
