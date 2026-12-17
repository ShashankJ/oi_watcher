import React from 'react';
import {
  Box,
  Chip,
  Grid,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import SignalChips from './SignalChips';
import { formatINR, formatNum, formatPct, formatSignedINR, getPnlColor } from '../utils/formatters';

function MetricCard({ title, value, subtitle, valueColor = 'text.primary' }) {
  return (
    <Paper sx={{ p: 2, height: '100%' }}>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
        {title}
      </Typography>
      <Typography variant="h5" fontWeight={700} color={valueColor}>
        {value}
      </Typography>
      {subtitle && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
          {subtitle}
        </Typography>
      )}
    </Paper>
  );
}

export default function OverviewTab({
  portfolioSummary,
  holdings,
  watchlist,
  signals,
  signalsBySymbol,
  regime,
  snapshotTrust,
  onInspectSymbol,
}) {
  const totalInvested = portfolioSummary?.total_invested;
  const totalMarketValue = portfolioSummary?.total_market_value;
  const totalPnl = portfolioSummary?.total_unrealized_pnl;
  const totalPnlPct = portfolioSummary?.total_unrealized_pnl_pct;
  const pricedMarketValue = portfolioSummary?.priced_market_value;
  const pricedInvested = portfolioSummary?.priced_invested;
  const unpricedCount = portfolioSummary?.unpriced_count ?? 0;

  const groupedBySymbol = [];
  const seen = new Set();
  for (const sig of signals || []) {
    if (!seen.has(sig.symbol)) {
      seen.add(sig.symbol);
      groupedBySymbol.push({
        symbol: sig.symbol,
        rows: signalsBySymbol[sig.symbol] || [sig],
        maxScore: Math.max(...(signalsBySymbol[sig.symbol] || [sig]).map((r) => Number(r.score ?? -999))),
      });
    }
  }
  groupedBySymbol.sort((a, b) => b.maxScore - a.maxScore);

  const weights = regime?.weights || {};

  return (
    <Box>
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={6} md={3}>
          <MetricCard
            title="Total Invested"
            value={formatINR(totalInvested)}
            subtitle={`${portfolioSummary?.total_symbols ?? 0} symbol(s) · ${portfolioSummary?.total_accounts ?? 0} account row(s)`}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <MetricCard
            title="Priced Market Value"
            value={
              portfolioSummary?.total_symbols > 0 && unpricedCount > 0
                ? formatINR(pricedMarketValue)
                : formatINR(totalMarketValue)
            }
            subtitle={
              unpricedCount > 0
                ? `Partial valuation (${formatINR(pricedInvested)} priced cost; ${unpricedCount} unpriced)`
                : `As of ${portfolioSummary?.as_of || 'N/A'}`
            }
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <MetricCard
            title="Total Unrealized P&L"
            value={formatSignedINR(totalPnl)}
            valueColor={getPnlColor(totalPnl)}
            subtitle={
              totalPnlPct !== null && totalPnlPct !== undefined
                ? `Return: ${formatPct(totalPnlPct, { signed: true })}`
                : unpricedCount > 0
                ? 'Unavailable until all holdings have prices'
                : 'No open return'
            }
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <MetricCard
            title="Active Regime"
            value={regime?.active_regime || 'Unconfirmed'}
            subtitle={
              regime?.active_regime
                ? `Buy ≥ ${formatNum(regime.buy_threshold, 1)} · Sell ≤ ${formatNum(regime.sell_threshold, 1)} (${regime.config_version || ''})`
                : 'Requires 2 consecutive valid sessions'
            }
          />
        </Grid>
      </Grid>

      <Grid container spacing={2}>
        <Grid item xs={12} lg={7}>
          <Paper sx={{ p: 2, height: '100%' }}>
            <Typography variant="h6" gutterBottom>
              Top Ranked Research Signals (Portfolio & Watchlist)
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>
              Research-only labels. Conflicting strategy signals on the same symbol are shown separately.
            </Typography>
            {groupedBySymbol.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No evaluated signals available for the current snapshot.
              </Typography>
            ) : (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Symbol</TableCell>
                      <TableCell>Top Score</TableCell>
                      <TableCell>Strategy Signals</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {groupedBySymbol.slice(0, 12).map((entry) => (
                      <TableRow key={entry.symbol} hover>
                        <TableCell>
                          <Chip
                            size="small"
                            label={entry.symbol}
                            variant="outlined"
                            onClick={() => onInspectSymbol(entry.symbol)}
                          />
                        </TableCell>
                        <TableCell>{formatNum(entry.maxScore, 1)}</TableCell>
                        <TableCell>
                          <SignalChips
                            signals={entry.rows}
                            suppressActionable={snapshotTrust.suppressActionable}
                            onSelectSymbol={onInspectSymbol}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Paper>
        </Grid>

        <Grid item xs={12} lg={5}>
          <Stack spacing={2}>
            <Paper sx={{ p: 2 }}>
              <Typography variant="h6" gutterBottom>
                Regime Bucket Weights
              </Typography>
              {regime ? (
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                  <Chip size="small" label={`Trend: ${formatNum(weights.trend, 0)}%`} />
                  <Chip size="small" label={`Momentum: ${formatNum(weights.momentum, 0)}%`} />
                  <Chip size="small" label={`Volume/Structure: ${formatNum(weights.volume_structure, 0)}%`} />
                  <Chip size="small" label={`Custom: ${formatNum(weights.custom, 0)}%`} />
                </Stack>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  Regime state is unavailable.
                </Typography>
              )}
            </Paper>

            <Paper sx={{ p: 2 }}>
              <Typography variant="h6" gutterBottom>
                Holdings Snapshot ({holdings.length})
              </Typography>
              {holdings.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  Portfolio is empty.
                </Typography>
              ) : (
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Symbol</TableCell>
                      <TableCell align="right">Alloc %</TableCell>
                      <TableCell align="right">Daily</TableCell>
                      <TableCell align="right">Unrealized P&L</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {holdings.slice(0, 8).map((h) => (
                      <TableRow key={h.symbol} hover>
                        <TableCell>
                          <Chip
                            size="small"
                            label={h.symbol}
                            variant="outlined"
                            onClick={() => onInspectSymbol(h.symbol)}
                          />
                        </TableCell>
                        <TableCell align="right">{formatPct(h.allocation_pct)}</TableCell>
                        <TableCell align="right" sx={{ color: getPnlColor(h.daily_change_pct) }}>
                          {formatPct(h.daily_change_pct, { signed: true })}
                        </TableCell>
                        <TableCell align="right" sx={{ color: getPnlColor(h.unrealized_pnl) }}>
                          {formatSignedINR(h.unrealized_pnl)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Paper>

            <Paper sx={{ p: 2 }}>
              <Typography variant="h6" gutterBottom>
                Watchlist Snapshot ({watchlist.length})
              </Typography>
              {watchlist.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  Watchlist is empty.
                </Typography>
              ) : (
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                  {watchlist.slice(0, 12).map((item) => (
                    <Chip
                      key={item.symbol}
                      size="small"
                      variant={item.stale ? 'outlined' : 'filled'}
                      color={item.priced ? 'default' : 'warning'}
                      label={`${item.symbol}: ${formatINR(item.latest_price)}`}
                      onClick={() => onInspectSymbol(item.symbol)}
                    />
                  ))}
                </Stack>
              )}
            </Paper>
          </Stack>
        </Grid>
      </Grid>
    </Box>
  );
}
