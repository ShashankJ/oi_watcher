import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Chip,
  CircularProgress,
  Grid,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { equityClient } from '../api/equityClient';
import {
  formatINR,
  formatNum,
  formatPct,
  formatPoints,
  formatSignedINR,
  getPnlColor,
} from '../utils/formatters';

const ACTIVE_STATES = new Set(['QUEUED', 'RUNNING']);
const BACKOFF_DELAYS_MS = [2000, 3000, 5000, 8000, 10000];

function SeriesMetricRow({ label, metrics }) {
  const unavailable = metrics?.unavailable_reasons || {};
  const metricCell = (val, fmt, key) => {
    if (val === null || val === undefined) {
      return (
        <Tooltip title={unavailable[key] || 'Metric unavailable for this window'}>
          <Typography variant="caption" color="text.secondary" sx={{ textDecoration: 'underline dotted' }}>
            Unavailable
          </Typography>
        </Tooltip>
      );
    }
    return fmt(val);
  };

  return (
    <TableRow>
      <TableCell sx={{ fontWeight: 700 }}>{label}</TableCell>
      <TableCell align="right">{formatINR(metrics?.ending_value)}</TableCell>
      <TableCell align="right" sx={{ color: getPnlColor(metrics?.net_pnl_inr) }}>
        {formatSignedINR(metrics?.net_pnl_inr)}
      </TableCell>
      <TableCell align="right" sx={{ color: getPnlColor(metrics?.return_pct) }}>
        {formatPct(metrics?.return_pct, { signed: true })}
      </TableCell>
      <TableCell align="right">{metricCell(metrics?.cagr_pct, (v) => formatPct(v, { signed: true }), 'cagr_pct')}</TableCell>
      <TableCell align="right">{formatPct(metrics?.max_drawdown_pct)}</TableCell>
      <TableCell align="right">
        {metricCell(metrics?.annualized_volatility_pct, (v) => formatPct(v), 'annualized_volatility_pct')}
      </TableCell>
      <TableCell align="right">{metricCell(metrics?.sharpe, (v) => formatNum(v, 2), 'sharpe')}</TableCell>
      <TableCell align="right">{metricCell(metrics?.sortino, (v) => formatNum(v, 2), 'sortino')}</TableCell>
      <TableCell align="right">{metricCell(metrics?.calmar, (v) => formatNum(v, 2), 'calmar')}</TableCell>
    </TableRow>
  );
}

function RegimeAttributionTable({ title, subtitle, breakdown }) {
  const entries = Object.entries(breakdown || {});
  return (
    <Paper variant="outlined" sx={{ p: 2, height: '100%' }}>
      <Typography variant="subtitle2" fontWeight={700}>
        {title}
      </Typography>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
        {subtitle}
      </Typography>
      {entries.length === 0 ? (
        <Typography variant="caption" color="text.secondary">
          No regime attribution entries.
        </Typography>
      ) : (
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Regime</TableCell>
              <TableCell align="right">Sessions</TableCell>
              <TableCell align="right">Entries</TableCell>
              <TableCell align="right">Exits</TableCell>
              <TableCell align="right">Realized P&L</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {entries.map(([regimeName, stats]) => (
              <TableRow key={regimeName}>
                <TableCell>{regimeName}</TableCell>
                <TableCell align="right">{stats.sessions ?? 0}</TableCell>
                <TableCell align="right">{stats.entry_count ?? 0}</TableCell>
                <TableCell align="right">{stats.exit_count ?? 0}</TableCell>
                <TableCell align="right" sx={{ color: getPnlColor(stats.realized_pnl_inr) }}>
                  {formatSignedINR(stats.realized_pnl_inr)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Paper>
  );
}

export default function BacktestResult({ runId, onLookupRunId, onAuthError }) {
  const [lookupInput, setLookupInput] = useState(runId || '');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [chartMode, setChartMode] = useState('inr');
  const [tradeSeriesFilter, setTradeSeriesFilter] = useState('ALL');
  const [curveLimit, setCurveLimit] = useState(2000);
  const [tradesLimit, setTradesLimit] = useState(1000);
  const abortRef = useRef(null);
  const attemptRef = useRef(0);

  useEffect(() => {
    setLookupInput(runId || '');
    setCurveLimit(2000);
    setTradesLimit(1000);
    attemptRef.current = 0;
  }, [runId]);

  const fetchRun = useCallback(
    async (cLimit, tLimit) => {
      if (!runId) {
        setResult(null);
        setError(null);
        return;
      }
      if (abortRef.current) abortRef.current.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      setError(null);

      try {
        const res = await equityClient.getBacktestRun(runId, {
          curveLimit: cLimit,
          tradesLimit: tLimit,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        const payload = res.data;
        const limits = payload?.limits || {};
        if (
          (limits.curve_truncated && cLimit < 5000) ||
          (limits.trades_truncated && tLimit < 5000)
        ) {
          const nextCurve = limits.curve_truncated ? 5000 : cLimit;
          const nextTrades = limits.trades_truncated ? 5000 : tLimit;
          setCurveLimit(nextCurve);
          setTradesLimit(nextTrades);
          const expanded = await equityClient.getBacktestRun(runId, {
            curveLimit: nextCurve,
            tradesLimit: nextTrades,
            signal: controller.signal,
          });
          if (!controller.signal.aborted) {
            setResult(expanded.data);
          }
        } else {
          setResult(payload);
        }
      } catch (err) {
        if (err?.isCanceled) return;
        if (err?.isAuthError && onAuthError) {
          onAuthError(err);
          return;
        }
        setError(err?.message || 'Failed to load backtest run');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [runId, onAuthError]
  );

  useEffect(() => {
    fetchRun(curveLimit, tradesLimit);
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, [fetchRun, curveLimit, tradesLimit]);

  const status = result?.status;
  useEffect(() => {
    if (!runId || !ACTIVE_STATES.has(status)) {
      return undefined;
    }

    let timerId = null;
    const schedule = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      const delay = BACKOFF_DELAYS_MS[Math.min(attemptRef.current, BACKOFF_DELAYS_MS.length - 1)];
      attemptRef.current += 1;
      timerId = setTimeout(() => fetchRun(curveLimit, tradesLimit), delay);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchRun(curveLimit, tradesLimit);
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
  }, [runId, status, curveLimit, tradesLimit, fetchRun]);

  const chartData = useMemo(() => {
    const curve = result?.equity_curve || [];
    const cap = Number(result?.initial_capital || 0);
    if (chartMode === 'normalized' && cap > 0) {
      return curve.map((pt) => ({
        ...pt,
        strategy_val: Number(((pt.strategy / cap) * 100).toFixed(2)),
        buy_and_hold_val: Number(((pt.buy_and_hold / cap) * 100).toFixed(2)),
        nifty_50_val: Number(((pt.nifty_50 / cap) * 100).toFixed(2)),
      }));
    }
    return curve.map((pt) => ({
      ...pt,
      strategy_val: pt.strategy,
      buy_and_hold_val: pt.buy_and_hold,
      nifty_50_val: pt.nifty_50,
    }));
  }, [result, chartMode]);

  const handleLookupSubmit = (e) => {
    e.preventDefault();
    const cleaned = lookupInput.trim();
    if (cleaned) {
      onLookupRunId(cleaned);
    }
  };

  const tradeStats = result?.strategy?.trade_stats || {};
  const bhData = result?.buy_and_hold || {};
  const comparison = result?.comparison || {};
  const limits = result?.limits || {};
  const openPositions = [
    ...(result?.open_positions?.strategy || []),
    ...(result?.open_positions?.buy_and_hold || []),
  ];
  const allTrades = result?.trades || [];
  const visibleTrades =
    tradeSeriesFilter === 'ALL'
      ? allTrades
      : allTrades.filter((t) => t.series === tradeSeriesFilter);

  return (
    <Paper sx={{ p: 2 }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'stretch', sm: 'center' }}
        spacing={1.5}
        sx={{ mb: 2 }}
      >
        <Typography variant="h6">Backtest Results & Attribution</Typography>
        <Box component="form" onSubmit={handleLookupSubmit} sx={{ display: 'flex', gap: 1 }}>
          <TextField
            size="small"
            label="Lookup Run ID (UUID)"
            value={lookupInput}
            onChange={(e) => setLookupInput(e.target.value)}
            sx={{ minWidth: { xs: 200, sm: 320 } }}
          />
          <Button type="submit" variant="outlined" size="small">
            Load
          </Button>
        </Box>
      </Stack>

      {!runId ? (
        <Alert severity="info">
          Submit a backtest above or paste an existing Run ID (UUID) to inspect persisted comparison curves and trades.
        </Alert>
      ) : error ? (
        <Alert severity="error">{error}</Alert>
      ) : !result && loading ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 3 }}>
          <CircularProgress size={24} />
          <Typography>Loading backtest run {runId}...</Typography>
        </Box>
      ) : result ? (
        <>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
            <Chip label={`Run: ${result.run_id}`} size="small" variant="outlined" />
            <Chip label={`Strategy: ${result.strategy_name}`} size="small" />
            <Chip
              size="small"
              label={`Status: ${result.status}`}
              color={
                result.status === 'COMPLETED'
                  ? 'success'
                  : result.status === 'FAILED'
                  ? 'error'
                  : 'info'
              }
            />
            {ACTIVE_STATES.has(result.status) && <CircularProgress size={16} />}
            <Button size="small" onClick={() => fetchRun(curveLimit, tradesLimit)} disabled={loading}>
              Refresh
            </Button>
          </Stack>

          {result.status === 'FAILED' && (
            <Alert severity="error" sx={{ mb: 2 }}>
              <AlertTitle>Backtest Failed</AlertTitle>
              {result.error_message || 'Simulation failed without an error message.'}
            </Alert>
          )}

          {ACTIVE_STATES.has(result.status) && (
            <Alert severity="info" sx={{ mb: 2 }}>
              Simulation is {result.status}. Polling automatically with backoff; safe to bookmark or reload via URL hash.
            </Alert>
          )}

          {result.status === 'COMPLETED' && (
            <>
              {(limits.curve_truncated || limits.trades_truncated) && (
                <Alert severity="warning" sx={{ mb: 2 }}>
                  Response truncated at the maximum API limit (5,000): showing{' '}
                  {limits.returned_curve_points}/{limits.total_curve_points} curve points and{' '}
                  {limits.returned_trades}/{limits.total_trades} trades.
                </Alert>
              )}

              {(result.warnings || []).length > 0 && (
                <Alert severity="warning" sx={{ mb: 2 }}>
                  <AlertTitle>Methodology Caveats & Warnings</AlertTitle>
                  {(result.warnings || []).map((w) => (
                    <Typography key={w} variant="body2">
                      • {w}
                    </Typography>
                  ))}
                </Alert>
              )}

              <Paper variant="outlined" sx={{ p: 1.5, mb: 2 }}>
                <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                  <Typography variant="caption">
                    <strong>Requested Window:</strong> {result.requested_window?.start_date} →{' '}
                    {result.requested_window?.end_date}
                  </Typography>
                  <Typography variant="caption">
                    <strong>Effective Window:</strong> {result.effective_window?.start_date} →{' '}
                    {result.effective_window?.end_date} ({result.effective_window?.sessions} sessions,{' '}
                    {result.effective_window?.warmup_sessions} warm-up)
                  </Typography>
                  <Typography variant="caption">
                    <strong>Initial Capital:</strong> {formatINR(result.initial_capital)}
                  </Typography>
                  <Typography variant="caption">
                    <strong>Costs:</strong> Slip {result.config?.slippage_bps} bps · Brok{' '}
                    {result.config?.brokerage_bps} bps · Tax {result.config?.taxes_bps} bps
                  </Typography>
                </Stack>
              </Paper>

              <Grid container spacing={2} sx={{ mb: 2 }}>
                <Grid item xs={12} sm={6} md={3}>
                  <Paper variant="outlined" sx={{ p: 1.5 }}>
                    <Typography variant="caption" color="text.secondary">
                      Excess Return vs Buy & Hold
                    </Typography>
                    <Typography variant="h6" fontWeight={700} color={getPnlColor(comparison.vs_buy_and_hold_pp)}>
                      {formatPoints(comparison.vs_buy_and_hold_pp)}
                    </Typography>
                    <Typography variant="caption" color={getPnlColor(comparison.value_added_inr)}>
                      Value Added: {formatSignedINR(comparison.value_added_inr)}
                    </Typography>
                  </Paper>
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <Paper variant="outlined" sx={{ p: 1.5 }}>
                    <Typography variant="caption" color="text.secondary">
                      Excess Return vs NIFTY 50
                    </Typography>
                    <Typography variant="h6" fontWeight={700} color={getPnlColor(comparison.vs_nifty_50_pp)}>
                      {formatPoints(comparison.vs_nifty_50_pp)}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      B&H vs NIFTY: {formatPoints(comparison.passive_vs_nifty_pp)}
                    </Typography>
                  </Paper>
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <Paper variant="outlined" sx={{ p: 1.5 }}>
                    <Typography variant="caption" color="text.secondary">
                      Drawdown Reduction vs B&H
                    </Typography>
                    <Typography variant="h6" fontWeight={700} color={getPnlColor(comparison.drawdown_reduction_pp)}>
                      {formatPoints(comparison.drawdown_reduction_pp)}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Positive = smaller strategy drawdown
                    </Typography>
                  </Paper>
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <Paper variant="outlined" sx={{ p: 1.5 }}>
                    <Typography variant="caption" color="text.secondary">
                      Execution & Cash
                    </Typography>
                    <Typography variant="body2" fontWeight={600}>
                      Closed: {tradeStats.closed_trade_count ?? 0} · Open: {tradeStats.open_positions_count ?? 0}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                      Fees: {formatINR(tradeStats.total_fees_inr)} · Strategy Cash: {formatINR(result.strategy?.ending_cash_inr)}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                      B&H Fees: {formatINR(bhData.total_fees_inr)} · Residual Cash: {formatINR(bhData.residual_cash_inr)}
                    </Typography>
                  </Paper>
                </Grid>
              </Grid>

              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Typography variant="subtitle1" fontWeight={700}>
                  Aligned Portfolio Comparison Curve
                </Typography>
                <ToggleButtonGroup
                  size="small"
                  exclusive
                  value={chartMode}
                  onChange={(_, v) => v && setChartMode(v)}
                >
                  <ToggleButton value="inr">INR Value</ToggleButton>
                  <ToggleButton value="normalized">Normalized (100)</ToggleButton>
                </ToggleButtonGroup>
              </Stack>

              <Box sx={{ width: '100%', height: 320, mb: 2 }}>
                <ResponsiveContainer>
                  <LineChart data={chartData} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" minTickGap={24} />
                    <YAxis domain={['auto', 'auto']} />
                    <RechartsTooltip
                      formatter={(val, name) => [
                        chartMode === 'normalized' ? formatNum(val, 2) : formatINR(val),
                        name,
                      ]}
                    />
                    <Legend />
                    <Line type="monotone" dataKey="strategy_val" name="Active Strategy" stroke="#1976d2" dot={false} strokeWidth={2} />
                    <Line type="monotone" dataKey="buy_and_hold_val" name="Same-Stock Buy & Hold" stroke="#2e7d32" dot={false} strokeWidth={2} />
                    <Line type="monotone" dataKey="nifty_50_val" name="NIFTY 50 (Gross Index)" stroke="#ed6c02" dot={false} strokeDasharray="4 4" />
                  </LineChart>
                </ResponsiveContainer>
              </Box>

              <Typography variant="subtitle2" gutterBottom>
                Aligned Drawdown (%)
              </Typography>
              <Box sx={{ width: '100%', height: 220, mb: 3 }}>
                <ResponsiveContainer>
                  <LineChart data={result.equity_curve || []} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" minTickGap={24} />
                    <YAxis />
                    <RechartsTooltip formatter={(val, name) => [formatPct(val), name]} />
                    <Legend />
                    <Line type="monotone" dataKey="strategy_drawdown_pct" name="Strategy DD %" stroke="#1976d2" dot={false} />
                    <Line type="monotone" dataKey="buy_and_hold_drawdown_pct" name="Buy & Hold DD %" stroke="#2e7d32" dot={false} />
                    <Line type="monotone" dataKey="nifty_50_drawdown_pct" name="NIFTY 50 DD %" stroke="#ed6c02" dot={false} strokeDasharray="4 4" />
                  </LineChart>
                </ResponsiveContainer>
              </Box>

              <TableContainer component={Paper} variant="outlined" sx={{ mb: 2 }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Series</TableCell>
                      <TableCell align="right">Ending Value</TableCell>
                      <TableCell align="right">Net P&L</TableCell>
                      <TableCell align="right">Total Return</TableCell>
                      <TableCell align="right">CAGR</TableCell>
                      <TableCell align="right">Max DD</TableCell>
                      <TableCell align="right">Ann. Vol</TableCell>
                      <TableCell align="right">Sharpe</TableCell>
                      <TableCell align="right">Sortino</TableCell>
                      <TableCell align="right">Calmar</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    <SeriesMetricRow label="Active Strategy" metrics={result.strategy} />
                    <SeriesMetricRow label="Buy & Hold" metrics={result.buy_and_hold} />
                    <SeriesMetricRow label="NIFTY 50 (Gross)" metrics={result.nifty_50} />
                  </TableBody>
                </Table>
              </TableContainer>

              <Grid container spacing={2} sx={{ mb: 2 }}>
                <Grid item xs={12} md={6}>
                  <RegimeAttributionTable
                    title="Decision-Time Regime Attribution (Prior Signal Regime)"
                    subtitle="Groups fills by the active regime known at the prior session close when the signal was generated."
                    breakdown={tradeStats.decision_regime_breakdown}
                  />
                </Grid>
                <Grid item xs={12} md={6}>
                  <RegimeAttributionTable
                    title="Fill-Date Closing Regime Attribution"
                    subtitle="Groups fills using the closing regime on the fill date itself (may differ if regime switched on fill day)."
                    breakdown={tradeStats.regime_breakdown}
                  />
                </Grid>
              </Grid>

              <Typography variant="subtitle1" fontWeight={700} gutterBottom>
                Open Positions at Final Close ({openPositions.length})
              </Typography>
              {openPositions.length === 0 ? (
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  No open positions remaining at the end of the simulation window.
                </Typography>
              ) : (
                <TableContainer component={Paper} variant="outlined" sx={{ mb: 2 }}>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Series</TableCell>
                        <TableCell>Symbol</TableCell>
                        <TableCell align="right">Qty</TableCell>
                        <TableCell>Entry Date</TableCell>
                        <TableCell align="right">Entry Price</TableCell>
                        <TableCell align="right">Mark Close</TableCell>
                        <TableCell align="right">Unrealized P&L</TableCell>
                        <TableCell>Decision / Fill Regime</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {openPositions.map((pos) => (
                        <TableRow key={`${pos.series}-${pos.symbol}-${pos.entry_date}`}>
                          <TableCell>{pos.series}</TableCell>
                          <TableCell>{pos.symbol}</TableCell>
                          <TableCell align="right">{pos.qty}</TableCell>
                          <TableCell>{pos.entry_date}</TableCell>
                          <TableCell align="right">{formatINR(pos.avg_entry_price)}</TableCell>
                          <TableCell align="right">{formatINR(pos.mark_price)}</TableCell>
                          <TableCell align="right" sx={{ color: getPnlColor(pos.unrealized_pnl) }}>
                            {formatSignedINR(pos.unrealized_pnl)}
                          </TableCell>
                          <TableCell>
                            {pos.decision_regime || '—'} / {pos.fill_regime || '—'}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}

              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Typography variant="subtitle1" fontWeight={700}>
                  Executed Trades ({visibleTrades.length})
                </Typography>
                <ToggleButtonGroup
                  size="small"
                  exclusive
                  value={tradeSeriesFilter}
                  onChange={(_, v) => v && setTradeSeriesFilter(v)}
                >
                  <ToggleButton value="ALL">All</ToggleButton>
                  <ToggleButton value="strategy">Strategy</ToggleButton>
                  <ToggleButton value="buy_and_hold">Buy & Hold</ToggleButton>
                </ToggleButtonGroup>
              </Stack>

              {visibleTrades.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  Zero executed fills for the selected series filter.
                </Typography>
              ) : (
                <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 360 }}>
                  <Table size="small" stickyHeader>
                    <TableHead>
                      <TableRow>
                        <TableCell>Date</TableCell>
                        <TableCell>Series</TableCell>
                        <TableCell>Symbol</TableCell>
                        <TableCell>Side</TableCell>
                        <TableCell align="right">Qty</TableCell>
                        <TableCell align="right">Exec Price</TableCell>
                        <TableCell align="right">Fees</TableCell>
                        <TableCell align="right">Realized P&L</TableCell>
                        <TableCell>Decision / Fill Regime</TableCell>
                        <TableCell>Reason</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {visibleTrades.map((t, idx) => (
                        <TableRow key={`${t.series}-${t.symbol}-${t.date}-${t.side}-${idx}`}>
                          <TableCell>{t.date}</TableCell>
                          <TableCell>{t.series}</TableCell>
                          <TableCell>{t.symbol}</TableCell>
                          <TableCell>
                            <Chip
                              size="small"
                              label={t.side}
                              color={t.side === 'BUY' ? 'success' : 'error'}
                              variant="outlined"
                            />
                          </TableCell>
                          <TableCell align="right">{t.qty}</TableCell>
                          <TableCell align="right">{formatINR(t.price)}</TableCell>
                          <TableCell align="right">{formatINR(t.fees)}</TableCell>
                          <TableCell align="right" sx={{ color: getPnlColor(t.pnl) }}>
                            {t.pnl === null || t.pnl === undefined ? '—' : formatSignedINR(t.pnl)}
                          </TableCell>
                          <TableCell>
                            {t.decision_regime || t.fill_regime
                              ? `${t.decision_regime || '—'} / ${t.fill_regime || '—'}`
                              : '—'}
                          </TableCell>
                          <TableCell>{t.reason}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </>
          )}
        </>
      ) : null}
    </Paper>
  );
}
