import React, { useState } from 'react';
import {
  Box,
  Chip,
  Collapse,
  IconButton,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import TimelineIcon from '@mui/icons-material/Timeline';
import SignalChips from './SignalChips';
import { formatINR, formatPct, formatSignedINR, getPnlColor } from '../utils/formatters';

function HoldingRow({
  holding,
  signals,
  suppressActionable,
  onInspectSymbol,
  onDeleteAccount,
  onDeleteSymbol,
}) {
  const [open, setOpen] = useState(false);
  const accounts = holding.accounts || [];

  return (
    <>
      <TableRow hover>
        <TableCell sx={{ width: 40 }}>
          <IconButton
            size="small"
            aria-label={`Expand ${holding.symbol} broker accounts`}
            onClick={() => setOpen((prev) => !prev)}
          >
            {open ? <KeyboardArrowUpIcon /> : <KeyboardArrowDownIcon />}
          </IconButton>
        </TableCell>
        <TableCell>
          <Stack direction="row" spacing={0.75} alignItems="center">
            <Typography fontWeight={700}>{holding.symbol}</Typography>
            {holding.stale && <Chip size="small" label="Stale" color="warning" variant="outlined" />}
            {!holding.priced && <Chip size="small" label="Unpriced" color="warning" />}
          </Stack>
          <Typography variant="caption" color="text.secondary">
            {accounts.length} account(s) · Age: {holding.holding_age_days}d (since {holding.earliest_buy_date})
          </Typography>
        </TableCell>
        <TableCell align="right">{holding.total_qty}</TableCell>
        <TableCell align="right">{formatINR(holding.avg_price)}</TableCell>
        <TableCell align="right">{formatINR(holding.invested_value)}</TableCell>
        <TableCell align="right">
          <Typography variant="body2">{formatINR(holding.latest_price)}</Typography>
          <Typography variant="caption" color="text.secondary">
            {holding.price_as_of || 'No price date'}
          </Typography>
        </TableCell>
        <TableCell align="right" sx={{ color: getPnlColor(holding.daily_change) }}>
          <Typography variant="body2">{formatSignedINR(holding.daily_change)}</Typography>
          <Typography variant="caption">{formatPct(holding.daily_change_pct, { signed: true })}</Typography>
        </TableCell>
        <TableCell align="right">{formatINR(holding.market_value)}</TableCell>
        <TableCell align="right" sx={{ color: getPnlColor(holding.unrealized_pnl) }}>
          <Typography variant="body2" fontWeight={600}>
            {formatSignedINR(holding.unrealized_pnl)}
          </Typography>
          <Typography variant="caption">{formatPct(holding.unrealized_pnl_pct, { signed: true })}</Typography>
        </TableCell>
        <TableCell align="right">{formatPct(holding.allocation_pct)}</TableCell>
        <TableCell>
          <SignalChips
            signals={signals}
            suppressActionable={suppressActionable}
            onSelectSymbol={onInspectSymbol}
          />
        </TableCell>
        <TableCell align="right">
          <Stack direction="row" spacing={0.5} justifyContent="flex-end">
            <Tooltip title="Inspect symbol history & indicators">
              <IconButton size="small" onClick={() => onInspectSymbol(holding.symbol)}>
                <TimelineIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            {onDeleteSymbol && (
              <Tooltip title={`Delete ${holding.symbol} holding(s)`}>
                <IconButton size="small" color="error" onClick={() => onDeleteSymbol(holding)}>
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            )}
          </Stack>
        </TableCell>
      </TableRow>
      <TableRow>
        <TableCell colSpan={12} sx={{ py: 0, bgcolor: '#fafbfd' }}>
          <Collapse in={open} timeout="auto" unmountOnExit>
            <Box sx={{ py: 1.5, px: 2 }}>
              <Typography variant="subtitle2" gutterBottom>
                Broker Account Breakdown — {holding.symbol}
              </Typography>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Broker Account</TableCell>
                    <TableCell align="right">Qty</TableCell>
                    <TableCell align="right">Avg Price</TableCell>
                    <TableCell align="right">Invested</TableCell>
                    <TableCell>Buy Date</TableCell>
                    <TableCell>Tag</TableCell>
                    <TableCell align="right">Action</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {accounts.map((acct) => (
                    <TableRow key={`${acct.symbol}-${acct.broker_account}`}>
                      <TableCell>{acct.broker_account}</TableCell>
                      <TableCell align="right">{acct.qty}</TableCell>
                      <TableCell align="right">{formatINR(acct.avg_price)}</TableCell>
                      <TableCell align="right">{formatINR(acct.invested_value)}</TableCell>
                      <TableCell>{acct.buy_date}</TableCell>
                      <TableCell>{acct.tag}</TableCell>
                      <TableCell align="right">
                        {onDeleteAccount && (
                          <Tooltip title={`Remove ${acct.symbol} from ${acct.broker_account}`}>
                            <IconButton
                              size="small"
                              color="error"
                              onClick={() => onDeleteAccount(acct.symbol, acct.broker_account)}
                            >
                              <DeleteOutlineIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
          </Collapse>
        </TableCell>
      </TableRow>
    </>
  );
}

export default function PortfolioTable({
  holdings,
  signalsBySymbol,
  suppressActionable,
  onInspectSymbol,
  onDeleteAccount,
  onDeleteSymbol,
}) {
  if (!holdings || holdings.length === 0) {
    return (
      <Paper sx={{ p: 3 }}>
        <Typography variant="body1" color="text.secondary">
          No active holdings found. Add a single snapshot or upload a CSV to start tracking.
        </Typography>
      </Paper>
    );
  }

  return (
    <TableContainer component={Paper}>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell />
            <TableCell>Symbol</TableCell>
            <TableCell align="right">Qty</TableCell>
            <TableCell align="right">Avg Price</TableCell>
            <TableCell align="right">Invested</TableCell>
            <TableCell align="right">Latest Close</TableCell>
            <TableCell align="right">Daily Change</TableCell>
            <TableCell align="right">Market Value</TableCell>
            <TableCell align="right">Unrealized P&L</TableCell>
            <TableCell align="right">Alloc %</TableCell>
            <TableCell>Signals</TableCell>
            <TableCell align="right">Actions</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {holdings.map((h) => (
            <HoldingRow
              key={h.symbol}
              holding={h}
              signals={signalsBySymbol[h.symbol] || []}
              suppressActionable={suppressActionable}
              onInspectSymbol={onInspectSymbol}
              onDeleteAccount={onDeleteAccount}
              onDeleteSymbol={onDeleteSymbol}
            />
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
