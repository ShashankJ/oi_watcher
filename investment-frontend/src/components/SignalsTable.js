import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
  FormControl,
  Grid,
  IconButton,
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
  TablePagination,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import TimelineIcon from '@mui/icons-material/Timeline';
import { equityClient } from '../api/equityClient';
import { formatINR, formatNum } from '../utils/formatters';

function signalColor(action, suppressActionable) {
  if (suppressActionable) return 'default';
  if (action === 'BUY') return 'success';
  if (action === 'SELL') return 'error';
  if (action === 'HOLD') return 'warning';
  return 'default';
}

function SignalRow({ row, suppressActionable, onSelectSymbol }) {
  const [open, setOpen] = useState(false);
  const breakdown = row.indicator_breakdown || {};
  const reasons = row.reasons || [];

  return (
    <>
      <TableRow hover>
        <TableCell sx={{ width: 40 }}>
          <IconButton size="small" onClick={() => setOpen((p) => !p)} aria-label="Expand signal details">
            {open ? <KeyboardArrowUpIcon /> : <KeyboardArrowDownIcon />}
          </IconButton>
        </TableCell>
        <TableCell>
          <Button
            size="small"
            variant="text"
            onClick={() => onSelectSymbol(row.symbol, row.strategy_name)}
            sx={{ p: 0, minWidth: 0, fontWeight: 700 }}
          >
            {row.symbol}
          </Button>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
            {row.date}
          </Typography>
        </TableCell>
        <TableCell>{row.strategy_name}</TableCell>
        <TableCell>
          <Chip
            size="small"
            label={`${row.signal} (Research)`}
            color={signalColor(row.signal, suppressActionable)}
            variant={suppressActionable ? 'outlined' : 'filled'}
          />
        </TableCell>
        <TableCell align="right">{formatNum(row.score, 2)}</TableCell>
        <TableCell>{row.regime || 'Unavailable'}</TableCell>
        <TableCell align="right">{formatINR(row.entry_price)}</TableCell>
        <TableCell align="right">{formatINR(row.stop_loss)}</TableCell>
        <TableCell align="right">{formatINR(row.target_price)}</TableCell>
        <TableCell align="right">{formatNum(row.reward_risk, 2)}</TableCell>
        <TableCell>{row.config_version || '—'}</TableCell>
        <TableCell align="right">
          <Tooltip title="Inspect symbol price & signal history">
            <IconButton size="small" onClick={() => onSelectSymbol(row.symbol, row.strategy_name)}>
              <TimelineIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </TableCell>
      </TableRow>
      <TableRow>
        <TableCell colSpan={12} sx={{ py: 0, bgcolor: '#fafbfd' }}>
          <Collapse in={open} timeout="auto" unmountOnExit>
            <Box sx={{ py: 1.5, px: 2 }}>
              <Grid container spacing={2}>
                <Grid item xs={12} md={6}>
                  <Typography variant="subtitle2" gutterBottom>
                    Evaluation Reasons
                  </Typography>
                  {reasons.length === 0 ? (
                    <Typography variant="caption" color="text.secondary">
                      No discrete reason entries recorded.
                    </Typography>
                  ) : (
                    reasons.map((r, idx) => (
                      <Typography key={`${idx}-${r}`} variant="body2">
                        • {r}
                      </Typography>
                    ))
                  )}
                </Grid>
                <Grid item xs={12} md={6}>
                  <Typography variant="subtitle2" gutterBottom>
                    Indicator Breakdown
                  </Typography>
                  {Object.keys(breakdown).length === 0 ? (
                    <Typography variant="caption" color="text.secondary">
                      No indicator breakdown recorded.
                    </Typography>
                  ) : (
                    <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                      {Object.entries(breakdown).map(([k, v]) => (
                        <Chip
                          key={k}
                          size="small"
                          variant="outlined"
                          label={`${k}: ${typeof v === 'number' ? formatNum(v, 3) : typeof v === 'object' ? JSON.stringify(v) : String(v)}`}
                        />
                      ))}
                    </Stack>
                  )}
                </Grid>
              </Grid>
            </Box>
          </Collapse>
        </TableCell>
      </TableRow>
    </>
  );
}

export default function SignalsTable({
  strategies = [],
  suppressActionable = false,
  onSelectSymbol,
  onAuthError,
}) {
  const [strategyFilter, setStrategyFilter] = useState('');
  const [signalFilter, setSignalFilter] = useState('');
  const [minScore, setMinScore] = useState('');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const abortRef = useRef(null);

  const loadSignals = useCallback(async () => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);

    try {
      const res = await equityClient.getSignalsPage({
        page: page + 1,
        pageSize,
        strategy: strategyFilter || undefined,
        signalFilter: signalFilter || undefined,
        minScore: minScore !== '' ? minScore : undefined,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setRows(res.data?.signals || []);
        setTotal(res.meta?.pagination?.total ?? 0);
        setMeta(res.meta || null);
      }
    } catch (err) {
      if (err?.isCanceled) return;
      if (err?.isAuthError && onAuthError) {
        onAuthError(err);
        return;
      }
      setError(err?.message || 'Failed to load signals');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [page, pageSize, strategyFilter, signalFilter, minScore, onAuthError]);

  useEffect(() => {
    loadSignals();
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, [loadSignals]);

  const availableStrategyNames = Array.from(
    new Set([...(strategies || []).map((s) => s.name), ...rows.map((r) => r.strategy_name)])
  ).filter(Boolean);

  return (
    <Paper sx={{ p: 2 }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1} sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h6">Daily Research Signals</Typography>
          <Typography variant="caption" color="text.secondary">
            Research labels only (no order submission). Conflicting strategies for the same symbol are kept as separate rows.
            Missing symbols on EOD did not have enough bars or confirmed regime (never implicit HOLD).
          </Typography>
        </Box>
        <Chip
          size="small"
          label={`As of: ${meta?.as_of || 'Unavailable'}${meta?.stale ? ' (Stale)' : ''}`}
          color={meta?.stale ? 'warning' : 'default'}
          variant="outlined"
        />
      </Stack>

      <Grid container spacing={1.5} sx={{ mb: 2 }}>
        <Grid item xs={12} sm={4} md={3}>
          <FormControl fullWidth size="small">
            <InputLabel>Strategy</InputLabel>
            <Select
              label="Strategy"
              value={strategyFilter}
              onChange={(e) => {
                setStrategyFilter(e.target.value);
                setPage(0);
              }}
            >
              <MenuItem value="">All Strategies</MenuItem>
              {availableStrategyNames.map((name) => (
                <MenuItem key={name} value={name}>
                  {name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={6} sm={4} md={3}>
          <FormControl fullWidth size="small">
            <InputLabel>Signal</InputLabel>
            <Select
              label="Signal"
              value={signalFilter}
              onChange={(e) => {
                setSignalFilter(e.target.value);
                setPage(0);
              }}
            >
              <MenuItem value="">All Signals</MenuItem>
              <MenuItem value="BUY">BUY</MenuItem>
              <MenuItem value="SELL">SELL</MenuItem>
              <MenuItem value="HOLD">HOLD</MenuItem>
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={6} sm={4} md={3}>
          <TextField
            fullWidth
            size="small"
            type="number"
            label="Min Composite Score"
            value={minScore}
            onChange={(e) => {
              setMinScore(e.target.value);
              setPage(0);
            }}
            inputProps={{ min: -100, max: 100, step: 1 }}
          />
        </Grid>
        <Grid item xs={12} md={3} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Button
            size="small"
            variant="outlined"
            onClick={() => {
              setStrategyFilter('');
              setSignalFilter('');
              setMinScore('');
              setPage(0);
            }}
          >
            Reset Filters
          </Button>
          <Button size="small" variant="text" onClick={loadSignals} disabled={loading}>
            {loading ? 'Loading...' : 'Reload'}
          </Button>
        </Grid>
      </Grid>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <TableContainer>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell />
              <TableCell>Symbol / Date</TableCell>
              <TableCell>Strategy</TableCell>
              <TableCell>Signal</TableCell>
              <TableCell align="right">Score</TableCell>
              <TableCell>Regime</TableCell>
              <TableCell align="right">Entry</TableCell>
              <TableCell align="right">Stop</TableCell>
              <TableCell align="right">Target</TableCell>
              <TableCell align="right">R:R</TableCell>
              <TableCell>Version</TableCell>
              <TableCell align="right">History</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={12} align="center" sx={{ py: 3 }}>
                  <Typography variant="body2" color="text.secondary">
                    {loading ? 'Loading signals...' : 'No signals match the active filters.'}
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <SignalRow
                  key={`${row.symbol}:${row.strategy_name}:${row.date}`}
                  row={row}
                  suppressActionable={suppressActionable}
                  onSelectSymbol={onSelectSymbol}
                />
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <TablePagination
        component="div"
        count={total}
        page={page}
        onPageChange={(_, nextPage) => setPage(nextPage)}
        rowsPerPage={pageSize}
        onRowsPerPageChange={(e) => {
          setPageSize(parseInt(e.target.value, 10));
          setPage(0);
        }}
        rowsPerPageOptions={[10, 25, 50, 100, 200]}
      />
    </Paper>
  );
}
