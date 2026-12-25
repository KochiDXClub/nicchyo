import { useCategorizedShops } from "@/lib/categories/CategoryContext";
import { useEffect, useState } from "react";
import type { Shop } from "@/app/(public)/map/data/shops";
import type { ShopProfile } from "@/app/(public)/map/types/shopData";
import { shopsApiUrl } from "@/lib/i18n/config";
import { useLocale } from "@/lib/i18n/LocaleContext";

type ShopsResponse = { shops?: Shop[]; profiles?: ShopProfile[] };

export function useShops(enabled = true) {
  const locale = useLocale();
  const [shops, setShops] = useState<Shop[]>([]);
  const [profiles, setProfiles] = useState<ShopProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!enabled) {
      setShops([]);
      setProfiles([]);
      setIsLoading(false);
      setError(null);
      return;
    }
    let cancelled = false;
    const load = async () => {
      try {
        setIsLoading(true);
        setError(null);
        const response = await fetch(shopsApiUrl(locale));
        if (!response.ok) {
          throw new Error(`Failed to load shops: ${response.status}`);
        }
        const payload = (await response.json()) as ShopsResponse;
        if (!cancelled) {
          setShops(Array.isArray(payload.shops) ? payload.shops : []);
          setProfiles(Array.isArray(payload.profiles) ? payload.profiles : Array.isArray(payload.shops) ? payload.shops : []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err as Error);
          setShops([]);
          setProfiles([]);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [locale, enabled]);

  return { shops: useCategorizedShops(shops), profiles: useCategorizedShops(profiles), isLoading, error };
}
