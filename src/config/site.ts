const env = (import.meta.env ?? {}) as Record<string, string | boolean | undefined>;

const buildEnv =
  env.PUBLIC_BUILD_ENV !== undefined
    ? env.PUBLIC_BUILD_ENV
    : env.NEXT_PUBLIC_BUILD_ENV;

/**
 * Production-only gate for measurement tags.
 * When PUBLIC_BUILD_ENV / NEXT_PUBLIC_BUILD_ENV is defined it must be exactly
 * "production"; otherwise fall back to Astro/Vite's build-time PROD flag.
 */
export const isProductionBuild =
  buildEnv !== undefined ? buildEnv === "production" : Boolean(env.PROD);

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
  cloudflare: "b755f072bc2e4bae8ab368f725d6389f",
  plausible: {
    src: "https://plausible.shipsolo.io/js/script.js",
    domain: "steelgratingcalculator.com",
  },
};

export const siteConfig = {
  analyticsTags,
};
