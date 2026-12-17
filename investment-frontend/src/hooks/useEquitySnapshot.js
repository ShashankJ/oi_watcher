import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { equityClient } from '../api/equityClient';

const ACTIVE_PIPELINE_STATES = new Set(['QUEUED', 'RUNNING']);
const POLL_INTERVAL_MS = 5000;

const INITIAL_STATE = {
  loading: true,
  refreshing: false,
  authLost: false,
  error: null,
  endpointErrors: {},
  pipeline: null,
  pipelineMeta: null,
  regime: null,
  regimeMeta: null,
  portfolioSummary: null,
  holdings: [],
  portfolioMeta: null,
  watchlist: [],
  watchlistMeta: null,
  signals: [],
  signalsMeta: null,
  lastFetchedAt: null,
};

export function evaluateSnapshotTrust({
  pipeline,
  regime,
  regimeMeta,
  portfolioSummary,
  portfolioMeta,
  watchlist,
  watchlistMeta,
  signals,
  signalsMeta,
  endpointErrors,
}) {
  const reasons = [];
  const errorKeys = Object.keys(endpointErrors || {});
  if (errorKeys.length > 0) {
    reasons.push(`Partial API failure (${errorKeys.join(', ')})`);
  }

  const pipelineStatus = pipeline?.status || 'NOT_RUN';
  const expectedDate = pipeline?.trading_date || null;

  if (ACTIVE_PIPELINE_STATES.has(pipelineStatus)) {
    reasons.push(`EOD pipeline is currently ${pipelineStatus} for ${expectedDate || 'latest session'}`);
  } else if (pipelineStatus === 'FAILED' || pipelineStatus === 'PARTIAL') {
    reasons.push(`EOD pipeline reported ${pipelineStatus} for ${expectedDate || 'latest session'}`);
  } else if (pipelineStatus === 'NOT_RUN') {
    reasons.push(`EOD pipeline has not completed yet for ${expectedDate || 'latest session'}`);
  }

  if (!regime || !regime.active_regime) {
    reasons.push('Market regime is unconfirmed or unavailable');
  } else if (regime.stale || regimeMeta?.stale) {
    reasons.push(`Regime snapshot (${regime.date || 'unknown date'}) is stale`);
  }

  if (portfolioSummary && !portfolioSummary.coverage_complete && portfolioSummary.total_symbols > 0) {
    reasons.push(
      `Missing prices for ${portfolioSummary.unpriced_count} holding(s): ${(portfolioSummary.unpriced_symbols || []).join(', ')}`
    );
  } else if (portfolioMeta?.stale && (portfolioSummary?.total_symbols || 0) > 0) {
    reasons.push('Portfolio valuation contains stale symbol prices');
  }

  if (watchlistMeta?.stale && (watchlist?.length || 0) > 0) {
    reasons.push('Watchlist contains missing or stale prices');
  }

  if (signalsMeta?.stale && (signals?.length || 0) > 0) {
    reasons.push('Signals snapshot date lags the expected trading session');
  }

  const observedDates = [
    regime?.date,
    portfolioMeta?.as_of,
    watchlistMeta?.as_of,
    signalsMeta?.as_of,
  ].filter(Boolean);
  const distinctDates = Array.from(new Set(observedDates));
  if (distinctDates.length > 1) {
    reasons.push(`Cross-endpoint date mismatch detected (${distinctDates.join(' vs ')})`);
  } else if (expectedDate && distinctDates.length === 1 && distinctDates[0] !== expectedDate) {
    reasons.push(`Snapshot as-of ${distinctDates[0]} differs from expected session ${expectedDate}`);
  }

  const isEmpty =
    (portfolioSummary?.total_symbols || 0) === 0 &&
    (watchlist?.length || 0) === 0 &&
    (signals?.length || 0) === 0;

  let level = 'fresh';
  if (pipelineStatus === 'FAILED' || errorKeys.length > 0) {
    level = 'failed';
  } else if (ACTIVE_PIPELINE_STATES.has(pipelineStatus)) {
    level = 'running';
  } else if (distinctDates.length > 1) {
    level = 'mixed';
  } else if (isEmpty && !regime?.active_regime) {
    level = 'empty';
  } else if (reasons.length > 0) {
    level = 'stale';
  }

  const suppressActionable =
    level === 'failed' || level === 'mixed' || level === 'stale' || !regime?.active_regime;

  return {
    level,
    reasons,
    suppressActionable,
    expectedDate,
    distinctDates,
  };
}

export function useEquitySnapshot() {
  const [state, setState] = useState(INITIAL_STATE);
  const abortRef = useRef(null);
  const mountedRef = useRef(true);

  const clearSensitiveState = useCallback((error) => {
    setState({
      ...INITIAL_STATE,
      loading: false,
      refreshing: false,
      authLost: true,
      error,
    });
  }, []);

  const fetchSnapshot = useCallback(
    async ({ background = false } = {}) => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      setState((prev) => ({
        ...prev,
        loading: prev.lastFetchedAt === null && !background,
        refreshing: prev.lastFetchedAt !== null || background,
      }));

      const calls = [
        ['pipeline', equityClient.getPipelineStatus(undefined, controller.signal)],
        ['regime', equityClient.getRegime(controller.signal)],
        ['portfolio', equityClient.getPortfolioAll(controller.signal)],
        ['watchlist', equityClient.getWatchlistAll(controller.signal)],
        ['signals', equityClient.getSignalsAll({ signal: controller.signal })],
      ];

      const settled = await Promise.allSettled(calls.map(([, p]) => p));
      if (!mountedRef.current || controller.signal.aborted) {
        return;
      }

      const authFailure = settled.find(
        (res) => res.status === 'rejected' && res.reason?.isAuthError
      );
      if (authFailure) {
        clearSensitiveState(authFailure.reason);
        return;
      }

      const endpointErrors = {};
      const byKey = {};
      settled.forEach((res, idx) => {
        const key = calls[idx][0];
        if (res.status === 'fulfilled') {
          byKey[key] = res.value;
        } else if (!res.reason?.isCanceled) {
          endpointErrors[key] = res.reason?.message || 'Request failed';
        }
      });

      const allFailed = Object.keys(byKey).length === 0 && Object.keys(endpointErrors).length > 0;
      if (allFailed) {
        setState((prev) => ({
          ...prev,
          loading: false,
          refreshing: false,
          error: settled[0]?.status === 'rejected' ? settled[0].reason : null,
          endpointErrors,
        }));
        return;
      }

      setState((prev) => ({
        loading: false,
        refreshing: false,
        authLost: false,
        error: null,
        endpointErrors,
        pipeline: byKey.pipeline ? byKey.pipeline.data : prev.pipeline,
        pipelineMeta: byKey.pipeline ? byKey.pipeline.meta : prev.pipelineMeta,
        regime: byKey.regime ? byKey.regime.data?.regime || null : prev.regime,
        regimeMeta: byKey.regime ? byKey.regime.meta : prev.regimeMeta,
        portfolioSummary: byKey.portfolio ? byKey.portfolio.data?.summary || null : prev.portfolioSummary,
        holdings: byKey.portfolio ? byKey.portfolio.data?.holdings || [] : prev.holdings,
        portfolioMeta: byKey.portfolio ? byKey.portfolio.meta : prev.portfolioMeta,
        watchlist: byKey.watchlist ? byKey.watchlist.data?.items || [] : prev.watchlist,
        watchlistMeta: byKey.watchlist ? byKey.watchlist.meta : prev.watchlistMeta,
        signals: byKey.signals ? byKey.signals.data?.signals || [] : prev.signals,
        signalsMeta: byKey.signals ? byKey.signals.meta : prev.signalsMeta,
        lastFetchedAt: new Date().toISOString(),
      }));
    },
    [clearSensitiveState]
  );

  useEffect(() => {
    mountedRef.current = true;
    fetchSnapshot();
    return () => {
      mountedRef.current = false;
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [fetchSnapshot]);

  // Poll only while background EOD pipeline is actively QUEUED or RUNNING and tab is visible.
  const pipelineStatus = state.pipeline?.status;
  useEffect(() => {
    if (state.authLost || !ACTIVE_PIPELINE_STATES.has(pipelineStatus)) {
      return undefined;
    }

    let timerId = null;
    const schedule = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      timerId = setTimeout(async () => {
        await fetchSnapshot({ background: true });
      }, POLL_INTERVAL_MS);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchSnapshot({ background: true });
      } else if (timerId) {
        clearTimeout(timerId);
        timerId = null;
      }
    };

    schedule();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (timerId) clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [pipelineStatus, state.authLost, fetchSnapshot]);

  const signalsBySymbol = useMemo(() => {
    const grouped = {};
    for (const sig of state.signals) {
      if (!sig?.symbol) continue;
      if (!grouped[sig.symbol]) grouped[sig.symbol] = [];
      grouped[sig.symbol].push(sig);
    }
    return grouped;
  }, [state.signals]);

  const snapshotTrust = useMemo(() => evaluateSnapshotTrust(state), [state]);

  return {
    ...state,
    signalsBySymbol,
    snapshotTrust,
    refresh: () => fetchSnapshot({ background: false }),
    clearSensitiveState,
  };
}
