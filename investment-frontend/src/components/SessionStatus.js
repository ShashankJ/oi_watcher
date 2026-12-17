import React from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Chip,
  CircularProgress,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';

function pipelineColor(status) {
  switch (status) {
    case 'COMPLETED':
      return 'success';
    case 'RUNNING':
    case 'QUEUED':
      return 'info';
    case 'PARTIAL':
      return 'warning';
    case 'FAILED':
      return 'error';
    default:
      return 'default';
  }
}

function regimeColor(activeRegime) {
  switch (activeRegime) {
    case 'BULL_CALM':
      return 'success';
    case 'SIDEWAYS_CHOP':
      return 'info';
    case 'VOLATILE_CORRECTION':
      return 'warning';
    case 'BEAR_STRESS':
      return 'error';
    default:
      return 'default';
  }
}

export default function SessionStatus({
  pipeline,
  regime,
  portfolioSummary,
  watchlist,
  snapshotTrust,
  refreshing,
  lastFetchedAt,
  onRefresh,
}) {
  const pipelineStatus = pipeline?.status || 'NOT_RUN';
  const tradingDate = pipeline?.trading_date || 'Unavailable';
  const cachedStatus = pipeline?.cached_status || null;
  const lastSuccessfulDate =
    portfolioSummary?.as_of || regime?.date || (pipelineStatus === 'COMPLETED' ? tradingDate : null);

  const totalSymbols = portfolioSummary?.total_symbols ?? 0;
  const pricedCount = portfolioSummary?.priced_count ?? 0;
  const unpricedSymbols = portfolioSummary?.unpriced_symbols || [];
  const watchlistUnpriced = (watchlist || []).filter((item) => !item.priced).map((item) => item.symbol);

  const trustSeverity =
    snapshotTrust.level === 'failed'
      ? 'error'
      : snapshotTrust.level === 'mixed' || snapshotTrust.level === 'stale'
      ? 'warning'
      : snapshotTrust.level === 'running' || snapshotTrust.level === 'empty'
      ? 'info'
      : null;

  return (
    <Box sx={{ mb: 3 }}>
      <Paper sx={{ p: 2, mb: trustSeverity ? 1.5 : 0 }}>
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={2}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', md: 'center' }}
        >
          <Box>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <Typography variant="subtitle1" fontWeight={700}>
                IST Session: {tradingDate}
              </Typography>
              <Chip
                size="small"
                label={`Pipeline: ${pipelineStatus}`}
                color={pipelineColor(pipelineStatus)}
              />
              {regime?.active_regime ? (
                <Chip
                  size="small"
                  label={`Regime: ${regime.active_regime}`}
                  color={regimeColor(regime.active_regime)}
                  variant={regime.stale ? 'outlined' : 'filled'}
                />
              ) : (
                <Chip size="small" label="Regime: Unconfirmed" variant="outlined" />
              )}
              {snapshotTrust.level === 'stale' || snapshotTrust.level === 'mixed' ? (
                <Chip size="small" color="warning" label={snapshotTrust.level === 'mixed' ? 'Mixed Dates' : 'Stale'} />
              ) : null}
              {snapshotTrust.level === 'fresh' && (
                <Chip size="small" color="success" variant="outlined" label="Fresh Snapshot" />
              )}
            </Stack>

            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
              Last successful date: {lastSuccessfulDate || 'None'} · Portfolio coverage:{' '}
              {totalSymbols > 0 ? `${pricedCount}/${totalSymbols} priced` : 'No holdings'} · Watchlist:{' '}
              {watchlist?.length || 0} item(s)
              {regime?.candidate_regime && regime.candidate_regime !== regime.active_regime
                ? ` · Candidate regime: ${regime.candidate_regime} (${regime.candidate_days || 0}/2 days)`
                : ''}
              {lastFetchedAt ? ` · Refreshed ${new Date(lastFetchedAt).toLocaleTimeString('en-IN')}` : ''}
            </Typography>

            {(unpricedSymbols.length > 0 || watchlistUnpriced.length > 0) && (
              <Typography variant="caption" color="warning.dark" sx={{ display: 'block', mt: 0.5 }}>
                Missing prices —{' '}
                {unpricedSymbols.length > 0 ? `Portfolio: ${unpricedSymbols.join(', ')}` : ''}
                {unpricedSymbols.length > 0 && watchlistUnpriced.length > 0 ? ' | ' : ''}
                {watchlistUnpriced.length > 0 ? `Watchlist: ${watchlistUnpriced.join(', ')}` : ''}
              </Typography>
            )}
          </Box>

          <Button
            size="small"
            variant="outlined"
            startIcon={refreshing ? <CircularProgress size={16} /> : <RefreshIcon />}
            onClick={onRefresh}
            disabled={refreshing}
          >
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </Button>
        </Stack>
      </Paper>

      {trustSeverity && (
        <Alert severity={trustSeverity}>
          <AlertTitle>
            {snapshotTrust.level === 'failed'
              ? 'EOD Snapshot Issue'
              : snapshotTrust.level === 'mixed'
              ? 'Mixed Snapshot Dates'
              : snapshotTrust.level === 'running'
              ? 'EOD Pipeline Running'
              : snapshotTrust.level === 'empty'
              ? 'No Equity Data Yet'
              : 'Stale or Partial Snapshot'}
          </AlertTitle>
          {snapshotTrust.level === 'empty' ? (
            <Typography variant="body2">
              Add holdings or watchlist symbols (or run the EOD pipeline) to populate valuations and research signals.
            </Typography>
          ) : (
            <Box>
              {snapshotTrust.reasons.map((reason) => (
                <Typography key={reason} variant="body2">
                  • {reason}
                </Typography>
              ))}
              {cachedStatus?.error_message && (
                <Typography variant="body2" sx={{ mt: 0.5 }}>
                  Pipeline detail: {cachedStatus.error_message}
                </Typography>
              )}
              {snapshotTrust.suppressActionable && (
                <Typography variant="caption" sx={{ display: 'block', mt: 0.5, fontWeight: 600 }}>
                  Actionable BUY/SELL styling is muted until all snapshots align cleanly.
                </Typography>
              )}
            </Box>
          )}
        </Alert>
      )}
    </Box>
  );
}
