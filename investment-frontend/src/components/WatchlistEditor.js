import React, { useState } from 'react';
import { Alert, Box, Button, Grid, Paper, TextField, Typography } from '@mui/material';
import { equityClient } from '../api/equityClient';
import SymbolSearch from './SymbolSearch';
import BackfillStatusBanner from './BackfillStatusBanner';

export default function WatchlistEditor({ onSaved, onAuthError }) {
  const [symbol, setSymbol] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [savedResult, setSavedResult] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSavedResult(null);

    const normSymbol = symbol.trim().toUpperCase();
    if (!normSymbol) {
      setError({ message: 'Please select a valid NSE symbol.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await equityClient.addWatchlistItem({
        symbol: normSymbol,
        notes: notes.trim(),
      });
      setSavedResult(res.data);
      setNotes('');
      if (onSaved) await onSaved();
    } catch (err) {
      if (err?.isAuthError && onAuthError) {
        onAuthError(err);
        return;
      }
      setError(err);
      if (err?.isAmbiguousMutation && onSaved) {
        await onSaved();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Paper sx={{ p: 2, mb: 2 }}>
      <Typography variant="h6" gutterBottom>
        Add / Update Watchlist Symbol
      </Typography>
      <Box component="form" onSubmit={handleSubmit}>
        <Grid container spacing={1.5} alignItems="flex-start">
          <Grid item xs={12} md={4}>
            <SymbolSearch value={symbol} onChange={setSymbol} onAuthError={onAuthError} />
          </Grid>
          <Grid item xs={12} md={6}>
            <TextField
              fullWidth
              size="small"
              label="Research Notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              inputProps={{ maxLength: 500 }}
              placeholder="Optional thesis or price alert level (max 500 chars)"
            />
          </Grid>
          <Grid item xs={12} md={2}>
            <Button type="submit" variant="contained" fullWidth disabled={submitting} sx={{ height: 40 }}>
              {submitting ? 'Saving...' : 'Add / Update'}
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
            Saved <strong>{savedResult.item?.symbol}</strong> to watchlist.
          </Alert>
          <BackfillStatusBanner
            symbol={savedResult.item?.symbol}
            initialBackfill={savedResult.backfill}
            onBackfillSettled={onSaved}
            onAuthError={onAuthError}
          />
        </Box>
      )}
    </Paper>
  );
}
