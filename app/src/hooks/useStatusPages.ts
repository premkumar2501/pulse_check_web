import { useCallback, useEffect, useState } from "react";
import { statusPagesApi, type StatusPage, type StatusPageListItem } from "../lib/statusPagesApi";

interface StatusPagesState {
  items: StatusPageListItem[];
  loading: boolean;
  error: string;
  refresh: () => void;
}

export function useStatusPages(): StatusPagesState {
  const [items, setItems] = useState<StatusPageListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const refresh = useCallback(
    () => setRefreshVersion((version) => version + 1),
    [],
  );

  useEffect(() => {
    let active = true;
    statusPagesApi
      .list()
      .then((pages) => {
        if (active) {
          setItems(pages);
          setError("");
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Could not load your status pages.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshVersion]);

  return { items, loading, error, refresh };
}

export interface StatusPageDetailState {
  page: StatusPage | null;
  loading: boolean;
  error: string;
  notFound: boolean;
  refresh: () => void;
}

export function useStatusPage(id: string): StatusPageDetailState {
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [result, setResult] = useState<{
    id: string;
    version: number;
    page: StatusPage | null;
    error: string;
    notFound: boolean;
  }>({
    id,
    version: -1,
    page: null,
    error: "",
    notFound: false,
  });
  const refresh = useCallback(
    () => setRefreshVersion((version) => version + 1),
    [],
  );

  useEffect(() => {
    let active = true;
    if (!id) return;
    statusPagesApi
      .get(id)
      .then((page) => {
        if (active) {
          setResult({
            id,
            version: refreshVersion,
            page,
            error: "",
            notFound: false,
          });
        }
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        const notFound =
          typeof loadError === "object" &&
          loadError !== null &&
          "status" in loadError &&
          loadError.status === 404;
        setResult({
          id,
          version: refreshVersion,
          page: null,
          error:
            notFound
              ? ""
              : loadError instanceof Error
                ? loadError.message
                : "Could not load this status page.",
          notFound,
        });
      });
    return () => {
      active = false;
    };
  }, [id, refreshVersion]);

  if (!id) return { page: null, loading: false, error: "", notFound: false, refresh };
  const sameRequest = result.id === id;
  const completed = sameRequest && result.version === refreshVersion;
  return {
    page: sameRequest ? result.page : null,
    loading: !completed,
    error: completed ? result.error : "",
    notFound: completed ? result.notFound : false,
    refresh,
  };
}
