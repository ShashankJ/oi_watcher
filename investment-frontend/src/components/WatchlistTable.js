import React from 'react';
import {
  Chip,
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
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import TimelineIcon from '@mui/icons-material/Timeline';
import SignalChips from './SignalChips';
import { formatINR } from '../utils/formatters';

export default function WatchlistTable({
  items,
  signalsBySymbol,
  suppressActionable,
  onInspectSymbol,
  onDeleteItem,
}) {
  if (!items || items.length === 0) {
    return (
      <Paper sx={{ p: 3 }}>
        <Typography variant="body1" color="text.secondary">
          No symbols on the active watchlist yet.
        </Typography>
      </Paper>
    );
  }

  return (
    <TableContainer component={Paper}>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Symbol</TableCell>
            <TableCell>Notes</TableCell>
            <TableCell align="right">Latest Close</TableCell>
            <TableCell>Price Date</TableCell>
            <TableCell>Signals</TableCell>
            <TableCell align="right">Actions</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {items.map((item) => (
            <TableRow key={item.symbol} hover>
              <TableCell>
                <Stack direction="row" spacing={0.75} alignItems="center">
                  <Typography fontWeight={700}>{item.symbol}</Typography>
                  {item.in_portfolio && (
                    <Chip size="small" label="In Portfolio" color="primary" variant="outlined" />
                  )}
                  {!item.priced && <Chip size="small" label="Unpriced" color="warning" />}
                  {item.priced && item.stale && (
                    <Chip size="small" label="Stale" color="warning" variant="outlined" />
                  )}
                </Stack>
              </TableCell>
              <TableCell sx={{ maxWidth: 280 }}>
                <Typography variant="body2" color={item.notes ? 'text.primary' : 'text.secondary'}>
                  {item.notes || '—'}
                </Typography>
              </TableCell>
              <TableCell align="right">{formatINR(item.latest_price)}</TableCell>
              <TableCell>{item.price_as_of || 'Unavailable'}</TableCell>
              <TableCell>
                <SignalChips
                  signals={signalsBySymbol[item.symbol] || []}
                  suppressActionable={suppressActionable}
                  onSelectSymbol={onInspectSymbol}
                />
              </TableCell>
              <TableCell align="right">
                <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                  <Tooltip title="Inspect symbol history & indicators">
                    <IconButton size="small" onClick={() => onInspectSymbol(item.symbol)}>
                      <TimelineIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  {onDeleteItem && (
                    <Tooltip title={`Remove ${item.symbol} from watchlist`}>
                      <IconButton size="small" color="error" onClick={() => onDeleteItem(item.symbol)}>
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  )}
                </Stack>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
