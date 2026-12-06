import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../lib/apiClient";
import {
  statusPagesApi,
  type PublicStatusPayload,
} from "../lib/statusPagesApi";

interface PublicStatusState {
  slug: string;
  payload: PublicStatusPayload | null;
  loading: boolean;
  notFound: boolean;
  error: string;
  updatedAt: Date | null;
}

export function usePublicStatus(slug: string) {
  const [state, setState] = useState<PublicStatusState>({
    slug,
    payload: null,
    loading: true,
    notFound: false,
    error: "",
    updatedAt: null,
  });
  const [refreshVersion, setRefreshVersion] = useState(0);
  const activeSlug = useRef(slug);
  const refresh = useCallback(
    () => setRefreshVersion((version) => version + 1),
    [],
  );

  useEffect(() => {
    let active = true;
    let requestInFlight = false;
    const controller = new AbortController();
    const firstForSlug = activeSlug.current !== slug;
    if (firstForSlug) {
      activeSlug.current = slug;
      setState({
        slug,
        payload: null,
        loading: true,
        notFound: false,
        error: "",
        updatedAt: null,
      });
    }

    const load = async () => {
      if (document.visibilityState === "hidden" || requestInFlight) {
        return;
      }
      requestInFlight = true;
      setState((current) => ({
        ...current,
        slug,
        loading: current.slug !== slug || !current.payload,
        error: "",
        notFound: false,
      }));
      try {
        const payload = await statusPagesApi.getPublic(
          slug,
          controller.signal,
        );
        if (active && !controller.signal.aborted) {
          setState({
            slug,
            payload,
            loading: false,
            notFound: false,
            error: "",
            updatedAt: new Date(),
          });
        }
      } catch (loadError: unknown) {
        if (active) {
          if (loadError instanceof ApiError && loadError.status === 404) {
            setState({
              slug,
              payload: null,
              loading: false,
              notFound: true,
              error: "",
              updatedAt: null,
            });
          } else {
            setState((current) => ({
              ...current,
              slug,
              payload: current.slug === slug ? current.payload : null,
              loading: false,
              notFound: false,
              error: "Status temporarily unavailable, try again shortly.",
            }));
          }
        }
      } finally {
        requestInFlight = false;
      }
    };

    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      active = false;
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [slug, refreshVersion]);

  const visibleState =
    state.slug === slug
      ? state
      : {
          slug,
          payload: null,
          loading: true,
          notFound: false,
          error: "",
          updatedAt: null,
        };
  return { ...visibleState, refresh };
}
