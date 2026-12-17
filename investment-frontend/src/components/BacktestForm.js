import React, { useEffect, useState } from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  FormControl,
  FormControlLabel,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { equityClient } from '../api/equityClient';
import SymbolSearch from './SymbolSearch';

function todayISTDate() {
  const now = new Date();
  const istMs = now.getTime() + 330 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

function thirtyDaysAgoIST() {
  const now = new Date();
  const istMs = now.getTime() + 330 * 60 * 1000 - 30 * 86400 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

export default function BacktestForm({
  strategies = [],
  portfolioSymbols = [],
  watchlistSymbols = [],
  onSubmitted,
  onSelectFailedRun,
  onAuthError,
}) {
  const [strategyName, setStrategyName] = useState('');
  const [symbolInput, setSymbolInput] = useState('');
  const [symbols, setSymbols] = useState([]);
  const [startDate, setStartDate] = useState(thirtyDaysAgoIST());
  const [endDate, setEndDate] = useState(todayISTDate());
  const [initialCapital, setInitialCapital] = useState('100000');
  const [maxPositions, setMaxPositions] = useState('10');
  const [positionSizePct, setPositionSizePct] = useState('0.10');
  const [slippageBps, setSlippageBps] = useState('5');
  const [brokerageBps, setBrokerageBps] = useState('0');
  const [taxesBps, setTaxesBps] = useState('0');
  const [strategyParams, setStrategyParams] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const selectedSpec = strategies.find((s) => s.name === strategyName) || null;

  useEffect(() => {
    if (!strategyName && strategies.length > 0) {
      const first = strategies[0];
      setStrategyName(first.name);
      setStrategyParams({ ...(first.default_params || {}) });
      if (first.execution_defaults) {
        setInitialCapital(String(first.execution_defaults.initial_capital ?? 100000));
        setMaxPositions(String(first.execution_defaults.max_positions ?? 10));
        setPositionSizePct(String(first.execution_defaults.position_size_pct ?? 0.10));
        setSlippageBps(String(first.execution_defaults.slippage_bps ?? 5));
        setBrokerageBps(String(first.execution_defaults.brokerage_bps ?? 0));
        setTaxesBps(String(first.execution_defaults.taxes_bps ?? 0));
      }
    }
  }, [strategies, strategyName]);

  const handleStrategyChange = (nextName) => {
    setStrategyName(nextName);
    const spec = strategies.find((s) => s.name === nextName);
    if (spec) {
      setStrategyParams({ ...(spec.default_params || {}) });
    }
  };

  const addSymbol = (raw) => {
    const clean = String(raw || '').trim().toUpperCase();
    if (!clean) return;
    if (!symbols.includes(clean)) {
      setSymbols((prev) => [...prev, clean]);
    }
    setSymbolInput('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!strategyName) {
      setError({ message: 'Select a registered strategy.' });
      return;
    }
    if (symbols.length === 0) {
      setError({ message: 'Add at least one NSE symbol to the fixed universe.' });
      return;
    }
    if (!startDate || !endDate || startDate > endDate) {
      setError({ message: 'Provide a valid inclusive start and end date.' });
      return;
    }

    const cap = Number(initialCapital);
    const maxPos = Number(maxPositions);
    const posPct = Number(positionSizePct);
    const slip = Number(slippageBps);
    const brok = Number(brokerageBps);
    const tax = Number(taxesBps);

    if (!Number.isFinite(cap) || cap <= 0) {
      setError({ message: 'Initial capital must be positive.' });
      return;
    }
    if (!Number.isInteger(maxPos) || maxPos < 1 || maxPos > 100) {
      setError({ message: 'max_positions must be a whole number between 1 and 100.' });
      return;
    }
    if (!Number.isFinite(posPct) || posPct <= 0 || posPct > 1) {
      setError({ message: 'position_size_pct must be > 0 and <= 1.0.' });
      return;
    }

    const overridePayload = {};
    if (selectedSpec) {
      const allowedKeys = new Set([
        ...Object.keys(selectedSpec.override_bounds || {}),
        ...(selectedSpec.boolean_params || []),
      ]);
      for (const [k, rawVal] of Object.entries(strategyParams)) {
        if (!allowedKeys.has(k)) continue;
        if ((selectedSpec.boolean_params || []).includes(k)) {
          overridePayload[k] = Boolean(rawVal);
        } else if ((selectedSpec.integer_params || []).includes(k)) {
          overridePayload[k] = parseInt(rawVal, 10);
        } else {
          overridePayload[k] = Number(rawVal);
        }
      }
    }

    setSubmitting(true);
    try {
      const res = await equityClient.submitBacktest({
        strategy_name: strategyName,
        symbols,
        start_date: startDate,
        end_date: endDate,
        initial_capital: cap,
        max_positions: maxPos,
        position_size_pct: posPct,
        slippage_bps: slip,
        brokerage_bps: brok,
        taxes_bps: tax,
        strategy_params: overridePayload,
      });
      if (onSubmitted) {
        onSubmitted(res.data);
      }
    } catch (err) {
      if (err?.isAuthError && onAuthError) {
        onAuthError(err);
        return;
      }
      setError(err);
      if (err?.details?.run_id && onSelectFailedRun) {
        onSelectFailedRun(err.details.run_id);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const editableParamKeys = selectedSpec
    ? Array.from(
        new Set([
          ...Object.keys(selectedSpec.override_bounds || {}),
          ...(selectedSpec.boolean_params || []),
        ])
      )
    : [];

  return (
    <Paper sx={{ p: 2, mb: 2 }}>
      <Typography variant="h6" gutterBottom>
        Submit Historical Comparison Backtest
      </Typography>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 2 }}>
        Simulates causal close-to-next-open active strategy vs. equal-weight Buy & Hold (same fixed universe) vs. gross NIFTY 50 reference.
        Requires 250 warm-up trading sessions before Start Date stored in ClickHouse.
      </Typography>

      <Box component="form" onSubmit={handleSubmit}>
        <Grid container spacing={1.5}>
          <Grid item xs={12} md={4}>
            <FormControl fullWidth size="small">
              <InputLabel>Strategy</InputLabel>
              <Select
                label="Strategy"
                value={strategyName}
                onChange={(e) => handleStrategyChange(e.target.value)}
              >
                {strategies.map((s) => (
                  <MenuItem key={s.name} value={s.name}>
                    {s.name} ({s.version})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={6} md={2}>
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
          <Grid item xs={6} md={2}>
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
          <Grid item xs={12} md={4}>
            <TextField
              fullWidth
              size="small"
              type="number"
              label="Initial Capital (INR)"
              value={initialCapital}
              onChange={(e) => setInitialCapital(e.target.value)}
              inputProps={{ min: 1, step: 'any' }}
            />
          </Grid>

          <Grid item xs={12} md={6}>
            <Stack direction="row" spacing={1} alignItems="flex-start">
              <Box sx={{ flexGrow: 1 }}>
                <SymbolSearch
                  value={symbolInput}
                  onChange={setSymbolInput}
                  label="Add Symbol to Fixed Universe"
                  onAuthError={onAuthError}
                />
              </Box>
              <Button variant="outlined" onClick={() => addSymbol(symbolInput)} sx={{ height: 40 }}>
                Add
              </Button>
            </Stack>
          </Grid>
          <Grid item xs={12} md={6} sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <Button
              size="small"
              variant="text"
              disabled={portfolioSymbols.length === 0}
              onClick={() => setSymbols(Array.from(new Set(portfolioSymbols)))}
            >
              Load Portfolio ({portfolioSymbols.length})
            </Button>
            <Button
              size="small"
              variant="text"
              disabled={watchlistSymbols.length === 0}
              onClick={() => setSymbols(Array.from(new Set(watchlistSymbols)))}
            >
              Load Watchlist ({watchlistSymbols.length})
            </Button>
            <Button size="small" color="inherit" onClick={() => setSymbols([])} disabled={symbols.length === 0}>
              Clear
            </Button>
          </Grid>

          <Grid item xs={12}>
            <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
              {symbols.length === 0 ? (
                <Typography variant="caption" color="text.secondary">
                  No symbols selected yet.
                </Typography>
              ) : (
                symbols.map((sym) => (
                  <Chip
                    key={sym}
                    label={sym}
                    size="small"
                    onDelete={() => setSymbols((prev) => prev.filter((s) => s !== sym))}
                  />
                ))
              )}
            </Stack>
          </Grid>

          <Grid item xs={6} sm={4} md={2}>
            <TextField
              fullWidth
              size="small"
              type="number"
              label="Max Positions"
              value={maxPositions}
              onChange={(e) => setMaxPositions(e.target.value)}
              inputProps={{ min: 1, max: 100, step: 1 }}
            />
          </Grid>
          <Grid item xs={6} sm={4} md={2}>
            <TextField
              fullWidth
              size="small"
              type="number"
              label="Sizing Fraction (0-1)"
              value={positionSizePct}
              onChange={(e) => setPositionSizePct(e.target.value)}
              inputProps={{ min: 0.01, max: 1, step: 0.05 }}
            />
          </Grid>
          <Grid item xs={4} sm={4} md={2}>
            <TextField
              fullWidth
              size="small"
              type="number"
              label="Slippage (bps)"
              value={slippageBps}
              onChange={(e) => setSlippageBps(e.target.value)}
              inputProps={{ min: 0, step: 0.5 }}
            />
          </Grid>
          <Grid item xs={4} sm={6} md={2}>
            <TextField
              fullWidth
              size="small"
              type="number"
              label="Brokerage (bps)"
              value={brokerageBps}
              onChange={(e) => setBrokerageBps(e.target.value)}
              inputProps={{ min: 0, step: 0.5 }}
            />
          </Grid>
          <Grid item xs={4} sm={6} md={2}>
            <TextField
              fullWidth
              size="small"
              type="number"
              label="Taxes (bps)"
              value={taxesBps}
              onChange={(e) => setTaxesBps(e.target.value)}
              inputProps={{ min: 0, step: 0.5 }}
            />
          </Grid>
          <Grid item xs={12} md={2}>
            <Button type="submit" variant="contained" fullWidth disabled={submitting} sx={{ height: 40 }}>
              {submitting ? 'Submitting...' : 'Run Backtest'}
            </Button>
          </Grid>
        </Grid>

        {editableParamKeys.length > 0 && (
          <Accordion variant="outlined" sx={{ mt: 2 }}>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Typography variant="body2" fontWeight={600}>
                Registered Strategy Parameters ({strategyName})
              </Typography>
            </AccordionSummary>
            <AccordionDetails>
              <Grid container spacing={1.5}>
                {editableParamKeys.map((key) => {
                  const isBool = (selectedSpec?.boolean_params || []).includes(key);
                  const bounds = selectedSpec?.override_bounds?.[key];
                  if (isBool) {
                    return (
                      <Grid item xs={12} sm={6} md={3} key={key}>
                        <FormControlLabel
                          control={
                            <Checkbox
                              checked={Boolean(strategyParams[key])}
                              onChange={(e) =>
                                setStrategyParams((prev) => ({ ...prev, [key]: e.target.checked }))
                              }
                            />
                          }
                          label={key}
                        />
                      </Grid>
                    );
                  }
                  return (
                    <Grid item xs={6} sm={4} md={3} key={key}>
                      <TextField
                        fullWidth
                        size="small"
                        type="number"
                        label={key}
                        value={strategyParams[key] ?? ''}
                        onChange={(e) =>
                          setStrategyParams((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        inputProps={{
                          min: bounds?.min ?? undefined,
                          max: bounds?.max ?? undefined,
                          step: (selectedSpec?.integer_params || []).includes(key) ? 1 : 'any',
                        }}
                      />
                    </Grid>
                  );
                })}
              </Grid>
            </AccordionDetails>
          </Accordion>
        )}
      </Box>

      {error && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {error.message}
          {error.details?.run_id ? ` (Persisted failed Run ID: ${error.details.run_id})` : ''}
        </Alert>
      )}
    </Paper>
  );
}
