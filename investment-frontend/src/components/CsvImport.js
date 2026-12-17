import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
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
  TextField,
  Typography,
} from '@mui/material';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import { equityClient } from '../api/equityClient';

const MAX_CSV_BYTES = 2 * 1024 * 1024;

export default function CsvImport({ onImported, onAuthError }) {
  const [file, setFile] = useState(null);
  const [defaultAccount, setDefaultAccount] = useState('');
  const [defaultBuyDate, setDefaultBuyDate] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(null);
  const [report, setReport] = useState(null);

  const handleFileChange = (e) => {
    const picked = e.target.files?.[0] || null;
    setError(null);
    setReport(null);
    if (picked && picked.size > MAX_CSV_BYTES) {
      setFile(null);
      setError({ message: `CSV exceeds 2 MB limit (${(picked.size / 1024 / 1024).toFixed(2)} MB).` });
      return;
    }
    setFile(picked);
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    setError(null);
    setReport(null);
    if (!file) {
      setError({ message: 'Select a CSV file to upload.' });
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    if (defaultAccount.trim()) {
      formData.append('broker_account', defaultAccount.trim().toUpperCase());
    }
    if (defaultBuyDate.trim()) {
      formData.append('buy_date', defaultBuyDate.trim());
    }

    setUploading(true);
    try {
      const res = await equityClient.uploadPortfolioCsv(formData);
      setReport({ data: res.data, counts: res.meta?.counts || {} });
      if (onImported) await onImported();
    } catch (err) {
      if (err?.isAuthError && onAuthError) {
        onAuthError(err);
        return;
      }
      setError(err);
      if (err?.isAmbiguousMutation && onImported) {
        await onImported();
      }
    } finally {
      setUploading(false);
    }
  };

  const backfillEntries = Object.entries(report?.data?.backfill || {});

  return (
    <Paper sx={{ p: 2, mb: 2 }}>
      <Typography variant="h6" gutterBottom>
        Bulk CSV Upload
      </Typography>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 2 }}>
        Supports canonical headers (<code>symbol,qty,avg_price,buy_date,broker_account</code>) and Zerodha Console aliases.
        Max 2 MB and 5,000 rows. Supply supplemental Broker Account / Buy Date if omitted in the CSV; cost basis is never guessed.
      </Typography>

      <Box component="form" onSubmit={handleUpload}>
        <Grid container spacing={1.5} alignItems="center">
          <Grid item xs={12} md={4}>
            <Button
              component="label"
              variant="outlined"
              fullWidth
              startIcon={<UploadFileIcon />}
              sx={{ height: 40, justifyContent: 'flex-start', textTransform: 'none' }}
            >
              {file ? `${file.name} (${Math.ceil(file.size / 1024)} KB)` : 'Choose CSV File...'}
              <input type="file" hidden accept=".csv,text/csv" onChange={handleFileChange} />
            </Button>
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <TextField
              fullWidth
              size="small"
              label="Supplemental Broker Account"
              value={defaultAccount}
              onChange={(e) => setDefaultAccount(e.target.value.toUpperCase())}
              placeholder="Optional unless CSV omits"
            />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <TextField
              fullWidth
              size="small"
              type="date"
              label="Supplemental Buy Date"
              value={defaultBuyDate}
              onChange={(e) => setDefaultBuyDate(e.target.value)}
              InputLabelProps={{ shrink: true }}
            />
          </Grid>
          <Grid item xs={12} md={2}>
            <Button type="submit" variant="contained" fullWidth disabled={uploading || !file} sx={{ height: 40 }}>
              {uploading ? 'Uploading...' : 'Upload CSV'}
            </Button>
          </Grid>
        </Grid>
      </Box>

      {error && (
        <Alert severity={error.isAmbiguousMutation ? 'warning' : 'error'} sx={{ mt: 1.5 }}>
          {error.message}
        </Alert>
      )}

      {report && (
        <Box sx={{ mt: 2 }}>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 1.5 }}>
            <Chip label={`Total Rows: ${report.counts.total_rows ?? 0}`} size="small" />
            <Chip label={`Imported: ${report.counts.successful ?? 0}`} color="success" size="small" />
            <Chip
              label={`Invalid: ${report.counts.invalid ?? 0}`}
              color={report.counts.invalid > 0 ? 'error' : 'default'}
              size="small"
            />
            <Chip
              label={`Unmapped: ${report.counts.unmapped ?? 0}`}
              color={report.counts.unmapped > 0 ? 'warning' : 'default'}
              size="small"
            />
            <Chip
              label={`Duplicates: ${report.counts.duplicates ?? 0}`}
              color={report.counts.duplicates > 0 ? 'warning' : 'default'}
              size="small"
            />
          </Stack>

          {backfillEntries.length > 0 && (
            <Box sx={{ mb: 1.5 }}>
              <Typography variant="subtitle2" gutterBottom>
                Backfill Queue Results (separate from saved holdings)
              </Typography>
              <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                {backfillEntries.map(([sym, info]) => (
                  <Chip
                    key={sym}
                    size="small"
                    variant="outlined"
                    color={
                      info.state === 'AVAILABLE'
                        ? 'success'
                        : info.state === 'FAILED'
                        ? 'error'
                        : 'info'
                    }
                    label={`${sym}: ${info.state}`}
                  />
                ))}
              </Stack>
            </Box>
          )}

          {(report.data.unmapped?.length > 0 ||
            report.data.invalid?.length > 0 ||
            report.data.duplicates?.length > 0) && (
            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Row</TableCell>
                    <TableCell>Category</TableCell>
                    <TableCell>Symbol</TableCell>
                    <TableCell>Reason</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {(report.data.unmapped || []).map((row) => (
                    <TableRow key={`u-${row.row_number}-${row.symbol}`}>
                      <TableCell>{row.row_number}</TableCell>
                      <TableCell>
                        <Chip size="small" color="warning" label="Unmapped" />
                      </TableCell>
                      <TableCell>{row.symbol}</TableCell>
                      <TableCell>{row.reason}</TableCell>
                    </TableRow>
                  ))}
                  {(report.data.invalid || []).map((row) => (
                    <TableRow key={`i-${row.row_number}-${row.symbol}`}>
                      <TableCell>{row.row_number}</TableCell>
                      <TableCell>
                        <Chip size="small" color="error" label={row.code || 'Invalid'} />
                      </TableCell>
                      <TableCell>{row.symbol || '—'}</TableCell>
                      <TableCell>{row.reason}</TableCell>
                    </TableRow>
                  ))}
                  {(report.data.duplicates || []).map((row) => (
                    <TableRow key={`d-${row.row_number}-${row.symbol}`}>
                      <TableCell>{row.row_number}</TableCell>
                      <TableCell>
                        <Chip size="small" color="warning" variant="outlined" label="Duplicate" />
                      </TableCell>
                      <TableCell>
                        {row.symbol} ({row.broker_account})
                      </TableCell>
                      <TableCell>
                        {row.reason} (first at row {row.first_row_number})
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Box>
      )}
    </Paper>
  );
}
