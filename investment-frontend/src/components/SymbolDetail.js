import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { equityClient } from '../api/equityClient';
import SymbolSearch from './SymbolSearch';
import { formatINR, formatNum } from '../utils/formatters';

function renderMarkerColor(signal) {
  if (signal === 'BUY') return '#2e7d32';
  if (signal === 'SELL') return '#d32f2f';
  return '#ed6c02';
}

export default function SymbolDetail({
  symbol,
  initialStrategy = '',
  strategies = [],
  onChangeSymbol,
  onAuthError,
}) {
  const [strategyFilter, setStrategyFilter] = useState(initialStrategy || '');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [limit, setLimit] = useState(90);
  const [data, setData] = useState(null);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const abortRef = useRef(null);

  useEffect(() => {
    setStrategyFilter(initialStrategy || '');
  }, [initialStrategy, symbol]);

  const loadHistory = useCallback(async () => {
    if (!symbol) return;
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);

    try {
      const res = await equityClient.getSymbolHistory(symbol, {
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        strategy: strategyFilter || undefined,
        limit,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setData(res.data);
        setMeta(res.meta || null);
      }
    } catch (err) {
      if (err?.isCanceled) return;
      if (err?.isAuthError && onAuthError) {
        onAuthError(err);
        return;
      }
      setError(err?.message || 'Failed to load symbol history');
      setData(null);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [symbol, startDate, endDate, strategyFilter, limit, onAuthError]);

  useEffect(() => {
    loadHistory();
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, [loadHistory]);

  const candles = useMemo(() => data?.candles || [], [data]);
  const signals = useMemo(() => data?.signals || [], [data]);

  const signalsByDate = useMemo(() => {
    const map = {};
    for (const sig of signals) {
      if (!sig?.date) continue;
      if (!map[sig.date]) map[sig.date] = [];
      map[sig.date].push(sig);
    }
    return map;
  }, [signals]);

  const chartData = useMemo(() => {
    return candles.map((c) => {
      const daySignals = signalsByDate[c.date] || [];
      return {
        ...c,
        signalSummary:
          daySignals.length > 0
            ? daySignals.map((s) => `${s.strategy_name}: ${s.signal} (${formatNum(s.score, 1)})`).join(' | ')
            : 'No evaluation',
      };
    });
  }, [candles, signalsByDate]);

  const markerDots = useMemo(() => {
    const closeByDate = Object.fromEntries(candles.map((c) => [c.date, c.close]));
    return signals
      .filter((s) => (s.signal === 'BUY' || s.signal === 'SELL') && closeByDate[s.date] !== undefined)
      .map((s) => ({
        key: `${s.date}-${s.strategy_name}-${s.signal}`,
        date: s.date,
        close: closeByDate[s.date],
        signal: s.signal,
        strategy: s.strategy_name,
      }));
  }, [candles, signals]);

  const availableStrategies = Array.from(
    new Set([...(strategies || []).map((s) => s.name), ...signals.map((s) => s.strategy_name)])
  ).filter(Boolean);

  return (
    <Paper sx={{ p: 2, mt: 2 }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1} sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h6">
            Symbol History & Dated Evaluations{symbol ? ` — ${symbol}` : ''}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Bounded by <code>limit</code> (max 365 sessions). Dates without a recorded evaluation indicate missing/insufficient history or unconfirmed regime, never implicit HOLD.
          </Typography>
        </Box>
        {meta && (
          <Chip
            size="small"
            label={`Candles: ${meta.counts?.candles ?? candles.length} / limit ${limit} · Signals: ${meta.counts?.signals ?? signals.length}${meta.stale ? ' (Stale)' : ''}`}
            color={meta.stale ? 'warning' : 'default'}
            variant="outlined"
          />
        )}
      </Stack>

      <Grid container spacing={1.5} sx={{ mb: 2 }} alignItems="center">
        <Grid item xs={12} sm={6} md={3}>
          <SymbolSearch
            value={symbol}
            onChange={(val) => onChangeSymbol(val)}
            label="Inspect Symbol"
            onAuthError={onAuthError}
          />
        </Grid>
        <Grid item xs={6} sm={3} md={2}>
          <FormControl fullWidth size="small">
            <InputLabel>Strategy</InputLabel>
            <Select
              label="Strategy"
              value={strategyFilter}
              onChange={(e) => setStrategyFilter(e.target.value)}
            >
              <MenuItem value="">All Strategies</MenuItem>
              {availableStrategies.map((name) => (
                <MenuItem key={name} value={name}>
                  {name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={6} sm={3} md={2}>
          <FormControl fullWidth size="small">
            <InputLabel>Candle Limit</InputLabel>
            <Select
              label="Candle Limit"
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
            >
              <MenuItem value={30}>30 sessions</MenuItem>
              <MenuItem value={90}>90 sessions</MenuItem>
              <MenuItem value={180}>180 sessions</MenuItem>
              <MenuItem value={365}>365 sessions (max)</MenuItem>
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={6} sm={4} md={2}>
          <TextField
            fullWidth
            size="small"
            type="date"
            label="Start Date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            InputLabelProps={{ shrink: true }}
          />
        </Grid>
        <Grid item xs={6} sm={4} md={2}>
          <TextField
            fullWidth
            size="small"
            type="date"
            label="End Date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            InputLabelProps={{ shrink: true }}
          />
        </Grid>
        <Grid item xs={12} sm={4} md={1}>
          <Button size="small" variant="outlined" fullWidth onClick={loadHistory} disabled={loading || !symbol}>
            {loading ? '...' : 'Go'}
          </Button>
        </Grid>
      </Grid>

      {!symbol ? (
        <Alert severity="info">Select any symbol above or click a symbol row to inspect its daily candles and strategy timeline.</Alert>
      ) : error ? (
        <Alert severity="error">{error}</Alert>
      ) : candles.length === 0 && !loading ? (
        <Alert severity="warning">
          No daily candles stored for <strong>{symbol}</strong> in the requested range. Wait for backfill completion or adjust dates.
        </Alert>
      ) : (
        <>
          <Box sx={{ width: '100%', height: 340, mb: 2 }}>
            <ResponsiveContainer>
              <LineChart data={chartData} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" minTickGap={24} />
                <YAxis domain={['auto', 'auto']} />
                <RechartsTooltip
                  formatter={(value) => [formatINR(value), 'Close']}
                  labelFormatter={(label, payload) => {
                    const row = payload?.[0]?.payload;
                    return row ? `${label} · ${row.signalSummary}` : label;
                  }}
                />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="close"
                  name={`${data?.symbol || symbol} Close (INR)`}
                  stroke="#1976d2"
                  dot={false}
                  strokeWidth={2}
                />
                {markerDots.map((m) => (
                  <ReferenceDot
                    key={m.key}
                    x={m.date}
                    y={m.close}
                    r={5}
                    fill={renderMarkerColor(m.signal)}
                    stroke="#fff"
                    strokeWidth={1.5}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </Box>

          {signals.length === 0 && (
            <Alert severity="info" sx={{ mb: 2 }}>
              Candles exist ({candles.length} sessions), but no strategy evaluations exist for this symbol/filter in the selected window (e.g., fewer than 250 warm-up bars or unconfirmed regime).
            </Alert>
          )}

          <Typography variant="subtitle2" gutterBottom>
            Session Timeline (Newest First — Distinguishing Explicit HOLD vs Missing Evaluation)
          </Typography>
          <TableContainer sx={{ maxHeight: 360 }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell>Date</TableCell>
                  <TableCell align="right">Close</TableCell>
                  <TableCell>Strategy</TableCell>
                  <TableCell>Evaluation</TableCell>
                  <TableCell align="right">Score</TableCell>
                  <TableCell>Regime</TableCell>
                  <TableCell>Entry / Stop / Target</TableCell>
                  <TableCell>Reasons</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {[...candles].reverse().map((candle) => {
                  const daySigs = signalsByDate[candle.date] || [];
                  if (daySigs.length === 0) {
                    return (
                      <TableRow key={candle.date}>
                        <TableCell>{candle.date}</TableCell>
                        <TableCell align="right">{formatINR(candle.close)}</TableCell>
                        <TableCell>—</TableCell>
                        <TableCell>
                          <Chip size="small" variant="outlined" label="Missing Evaluation" />
                        </TableCell>
                        <TableCell align="right">—</TableCell>
                        <TableCell>—</TableCell>
                        <TableCell>—</TableCell>
                        <TableCell>
                          <Typography variant="caption" color="text.secondary">
                            Not scored (insufficient bars, unconfirmed regime, or filtered strategy)
                          </Typography>
                        </TableCell>
                      </TableRow>
                    );
                  }
                  return daySigs.map((sig) => (
                    <TableRow key={`${candle.date}-${sig.strategy_name}`}>
                      <TableCell>{candle.date}</TableCell>
                      <TableCell align="right">{formatINR(candle.close)}</TableCell>
                      <TableCell>{sig.strategy_name}</TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={sig.signal}
                          color={
                            sig.signal === 'BUY'
                              ? 'success'
                              : sig.signal === 'SELL'
                              ? 'error'
                              : 'warning'
                          }
                        />
                      </TableCell>
                      <TableCell align="right">{formatNum(sig.score, 2)}</TableCell>
                      <TableCell>{sig.regime || '—'}</TableCell>
                      <TableCell>
                        <Typography variant="caption">
                          {sig.entry_price != null ? `E: ${formatNum(sig.entry_price, 2)}` : 'E: —'} ·{' '}
                          {sig.stop_loss != null ? `S: ${formatNum(sig.stop_loss, 2)}` : 'S: —'} ·{' '}
                          {sig.target_price != null ? `T: ${formatNum(sig.target_price, 2)}` : 'T: —'}
                        </Typography>
                      </TableCell>
                      <TableCell sx={{ maxWidth: 320 }}>
                        <Typography variant="caption">
                          {(sig.reasons || []).join('; ') || '—'}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  ));
                })}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}
    </Paper>
  );
}
