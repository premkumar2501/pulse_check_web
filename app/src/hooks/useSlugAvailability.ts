import { useEffect, useState } from "react";
import { statusPagesApi } from "../lib/statusPagesApi";
import { isValidStatusSlug } from "../lib/statusPageHelpers";

export type SlugAvailability =
  | "empty"
  | "invalid"
  | "checking"
  | "available"
  | "taken"
  | "error";

export function useSlugAvailability(
  slug: string,
  originalSlug?: string,
): SlugAvailability {
  const [result, setResult] = useState<{
    slug: string;
    status: Exclude<SlugAvailability, "empty" | "invalid" | "checking">;
  } | null>(null);

  useEffect(() => {
    if (!slug || !isValidStatusSlug(slug) || slug === originalSlug) return;

    let active = true;
    const timer = window.setTimeout(() => {
      statusPagesApi
        .slugAvailable(slug)
        .then(({ available }) => {
          if (active) {
            setResult({ slug, status: available ? "available" : "taken" });
          }
        })
        .catch(() => {
          if (active) setResult({ slug, status: "error" });
        });
    }, 400);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [originalSlug, slug]);

  if (!slug) return "empty";
  if (!isValidStatusSlug(slug)) return "invalid";
  if (slug === originalSlug) return "available";
  return result?.slug === slug ? result.status : "checking";
}
