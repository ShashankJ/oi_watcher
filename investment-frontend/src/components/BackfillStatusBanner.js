import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Chip, Stack, Typography } from '@mui/material';
import { equityClient } from '../api/equityClient';

const ACTIVE_BACKFILL_STATES = new Set(['QUEUED', 'RUNNING']);

function badgeColor(state) {
  switch (state) {
    case 'COMPLETED':
    case 'AVAILABLE':
      return 'success';
    case 'QUEUED':
    case 'RUNNING':
    case 'PENDING':
      return 'info';
    case 'PARTIAL':
    case 'SKIPPED':
      return 'warning';
    case 'FAILED':
      return 'error';
    default:
      return 'default';
  }
}

export default function BackfillStatusBanner({ symbol, initialBackfill, onBackfillSettled, onAuthError }) {
  const [status, setStatus] = useState(initialBackfill || null);
  const [checking, setChecking] = useState(false);
  const abortRef = useRef(null);

  useEffect(() => {
    setStatus(initialBackfill || null);
  }, [symbol, initialBackfill]);

  const checkStatus = useCallback(async () => {
    if (!symbol) return;
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setChecking(true);
    try {
      const res = await equityClient.getBackfillStatus(symbol, controller.signal);
      if (!controller.signal.aborted) {
        const next = res.data;
        setStatus(next);
        if (
          onBackfillSettled &&
          next &&
          (next.state === 'COMPLETED' || next.state === 'PARTIAL')
        ) {
          onBackfillSettled();
        }
      }
    } catch (err) {
      if (err?.isCanceled) return;
      if (err?.isAuthError && onAuthError) {
        onAuthError(err);
      }
    } finally {
      if (!controller.signal.aborted) {
        setChecking(false);
      }
    }
  }, [symbol, onBackfillSettled, onAuthError]);

  const state = status?.state;
  useEffect(() => {
    if (!symbol || !ACTIVE_BACKFILL_STATES.has(state)) {
      return undefined;
    }
    let timerId = null;
    const poll = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      timerId = setTimeout(checkStatus, 4000);
    };
    poll();
    return () => {
      if (timerId) clearTimeout(timerId);
    };
  }, [symbol, state, checkStatus]);

  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  if (!symbol || !status) return null;

  return (
    <Alert
      severity={
        state === 'FAILED'
          ? 'error'
          : state === 'UNKNOWN' || state === 'PARTIAL' || state === 'PENDING'
          ? 'warning'
          : 'info'
      }
      sx={{ mt: 1.5 }}
    >
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        <Typography variant="body2" fontWeight={600}>
          {symbol} history readiness:
        </Typography>
        <Chip size="small" label={state} color={badgeColor(state)} />
        {status.bars_fetched != null && (
          <Typography variant="caption">Bars fetched: {status.bars_fetched}</Typography>
        )}
        <Button size="small" onClick={checkStatus} disabled={checking}>
          {checking ? 'Checking...' : 'Check Status'}
        </Button>
      </Stack>
      <Typography variant="caption" sx={{ display: 'block', mt: 0.5 }}>
        {state === 'UNKNOWN'
          ? 'Cached backfill progress is unavailable or expired (24h TTL). Refresh portfolio valuations to verify pricing.'
          : state === 'QUEUED' || state === 'RUNNING'
          ? 'Saved entry is durable. Worker is fetching historical daily candles; valuations update once complete.'
          : state === 'PENDING'
          ? `History sync is pending (${status.reason || 'enqueuer unavailable'}). Run reconciliation or worker later.`
          : state === 'FAILED'
          ? status.error_message || status.error || 'Backfill failed.'
          : 'Historical coverage ready.'}
      </Typography>
    </Alert>
  );
}
