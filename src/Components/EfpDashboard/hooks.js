import { useEffect, useState } from "react";

/** value, settled after `delay` ms without change. */
export const useDebounced = (value, delay) => {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
};

/**
 * A chart's own date range. It follows the page-level range until the user picks one for
 * the chart, and changing the page-level range resets it again.
 */
export const useChartRange = (globalRange) => {
  const [own, setOwn] = useState({ base: globalRange, value: globalRange });
  const range = own.base === globalRange ? own.value : globalRange;
  const setRange = (value) => setOwn({ base: globalRange, value });
  return [range, setRange];
};

/**
 * fetcher(params) whenever params (or refreshKey) change; params null = don't fetch.
 * Keeps the last data while the next request runs; only the newest request lands.
 */
export const useRemote = (fetcher, params, refreshKey = 0) => {
  const key = params ? JSON.stringify([params, refreshKey]) : null;
  const [state, setState] = useState({ key: null, data: null });

  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    const [requestParams] = JSON.parse(key);
    fetcher(requestParams)
      .then((data) => live && setState({ key, data }))
      .catch(() => live && setState({ key, data: null }));
    return () => {
      live = false;
    };
  }, [fetcher, key]);

  return { data: state.data, loading: key !== null && state.key !== key };
};
