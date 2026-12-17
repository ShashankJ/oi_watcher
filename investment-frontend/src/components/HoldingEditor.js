import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { equityClient } from '../api/equityClient';
import SymbolSearch from './SymbolSearch';
import BackfillStatusBanner from './BackfillStatusBanner';

function todayISTDate() {
  const now = new Date();
  const istMs = now.getTime() + 330 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

export default function HoldingEditor({
  onSaved,
  onDeletedAll,
  onAuthError,
  deleteConfirmRequest,
  onClearDeleteConfirm,
}) {
  const [symbol, setSymbol] = useState('');
  const [brokerAccount, setBrokerAccount] = useState('ZERODHA');
  const [qty, setQty] = useState('');
  const [avgPrice, setAvgPrice] = useState('');
  const [buyDate, setBuyDate] = useState(todayISTDate());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [savedResult, setSavedResult] = useState(null);
  const [deletingAll, setDeletingAll] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSavedResult(null);

    const normSymbol = symbol.trim().toUpperCase();
    const normAccount = brokerAccount.trim().toUpperCase();
    const parsedQty = Number(qty);
    const parsedPrice = Number(avgPrice);

    if (!normSymbol) {
      setError({ message: 'Please select a valid NSE symbol.' });
      return;
    }
    if (!normAccount) {
      setError({ message: 'Broker account is required.' });
      return;
    }
    if (!Number.isInteger(parsedQty) || parsedQty <= 0) {
      setError({ message: 'Quantity must be a positive whole number.' });
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setError({ message: 'Average price must be a positive number.' });
      return;
    }
    if (!buyDate) {
      setError({ message: 'Buy date is required.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await equityClient.upsertHolding({
        symbol: normSymbol,
        broker_account: normAccount,
        qty: parsedQty,
        avg_price: parsedPrice,
        buy_date: buyDate,
      });
      setSavedResult(res.data);
      if (onSaved) await onSaved();
    } catch (err) {
      if (err?.isAuthError && onAuthError) {
        onAuthError(err);
        return;
      }
      setError(err);
      if (err?.isAmbiguousMutation && onSaved) {
        // Refresh view without retrying the write so user can see actual persisted state.
        await onSaved();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteAll = async () => {
    if (!deleteConfirmRequest?.symbol) return;
    const sym = deleteConfirmRequest.symbol;
    setDeletingAll(true);
    setDeleteError(null);
    try {
      await equityClient.deleteHolding(sym, { confirmAll: true });
      onClearDeleteConfirm();
      if (onDeletedAll) {
        await onDeletedAll(sym);
      } else if (onSaved) {
        await onSaved();
      }
    } catch (err) {
      if (err?.isAuthError && onAuthError) {
        onAuthError(err);
        return;
      }
      setDeleteError(err?.message || 'Delete failed');
    } finally {
      setDeletingAll(false);
    }
  };

  return (
    <>
      <Paper sx={{ p: 2, mb: 2 }}>
        <Typography variant="h6" gutterBottom>
          Add or Replace Account Snapshot
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 2 }}>
          Submitting replaces the active holding snapshot for that exact <strong>(Symbol, Broker Account)</strong> pair.
          Use distinct broker accounts for multi-account holdings.
        </Typography>

        <Box component="form" onSubmit={handleSubmit}>
          <Grid container spacing={1.5} alignItems="flex-start">
            <Grid item xs={12} md={3}>
              <SymbolSearch value={symbol} onChange={setSymbol} onAuthError={onAuthError} />
            </Grid>
            <Grid item xs={12} sm={6} md={2}>
              <TextField
                fullWidth
                size="small"
                label="Broker Account"
                value={brokerAccount}
                onChange={(e) => setBrokerAccount(e.target.value.toUpperCase())}
                placeholder="ZERODHA"
              />
            </Grid>
            <Grid item xs={6} sm={3} md={2}>
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Qty"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                inputProps={{ min: 1, step: 1 }}
              />
            </Grid>
            <Grid item xs={6} sm={3} md={2}>
              <TextField
                fullWidth
                size="small"
                type="number"
                label="Avg Price (INR)"
                value={avgPrice}
                onChange={(e) => setAvgPrice(e.target.value)}
                inputProps={{ min: 0.0001, step: 'any' }}
              />
            </Grid>
            <Grid item xs={12} sm={6} md={2}>
              <TextField
                fullWidth
                size="small"
                type="date"
                label="Buy Date"
                value={buyDate}
                onChange={(e) => setBuyDate(e.target.value)}
                InputLabelProps={{ shrink: true }}
                inputProps={{ max: todayISTDate() }}
              />
            </Grid>
            <Grid item xs={12} sm={6} md={1}>
              <Button
                type="submit"
                variant="contained"
                fullWidth
                disabled={submitting}
                sx={{ height: 40 }}
              >
                {submitting ? 'Saving' : 'Save'}
              </Button>
            </Grid>
          </Grid>
        </Box>

        {error && (
          <Alert severity={error.isAmbiguousMutation ? 'warning' : 'error'} sx={{ mt: 1.5 }}>
            {error.message}
          </Alert>
        )}

        {savedResult && (
          <Box sx={{ mt: 1.5 }}>
            <Alert severity="success">
              Saved {savedResult.holding?.symbol} ({savedResult.holding?.broker_account}):{' '}
              {savedResult.holding?.qty} shares @ ₹{savedResult.holding?.avg_price}.
            </Alert>
            <BackfillStatusBanner
              symbol={savedResult.holding?.symbol}
              initialBackfill={savedResult.backfill}
              onBackfillSettled={onSaved}
              onAuthError={onAuthError}
            />
          </Box>
        )}
      </Paper>

      <Dialog
        open={Boolean(deleteConfirmRequest)}
        onClose={() => !deletingAll && onClearDeleteConfirm()}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Confirm Multi-Account Delete</DialogTitle>
        <DialogContent>
          <Typography variant="body2" gutterBottom>
            <strong>{deleteConfirmRequest?.symbol}</strong> is held across multiple broker accounts:
          </Typography>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ my: 1 }}>
            {(deleteConfirmRequest?.accounts || []).map((acct) => (
              <Alert key={acct} severity="warning" icon={false} sx={{ py: 0, px: 1.5 }}>
                {acct}
              </Alert>
            ))}
          </Stack>
          <Typography variant="body2" color="text.secondary">
            To delete only one account, expand the row and click its account-specific delete icon.
            Confirm below only if you want to remove <strong>all</strong> accounts for{' '}
            {deleteConfirmRequest?.symbol}.
          </Typography>
          {deleteError && (
            <Alert severity="error" sx={{ mt: 1.5 }}>
              {deleteError}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClearDeleteConfirm} disabled={deletingAll}>
            Cancel
          </Button>
          <Button
            color="error"
            variant="contained"
            onClick={handleConfirmDeleteAll}
            disabled={deletingAll}
          >
            {deletingAll ? 'Deleting...' : 'Delete All Accounts'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
