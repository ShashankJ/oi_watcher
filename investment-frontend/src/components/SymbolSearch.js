import React, { useEffect, useRef, useState } from 'react';
import { Autocomplete, CircularProgress, TextField, Typography, Box } from '@mui/material';
import { equityClient } from '../api/equityClient';

export default function SymbolSearch({
  value,
  onChange,
  label = 'NSE Symbol',
  placeholder = 'Search symbol or company (e.g. RELIANCE)',
  size = 'small',
  disabled = false,
  onAuthError,
}) {
  const [inputValue, setInputValue] = useState(value || '');
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const abortRef = useRef(null);

  useEffect(() => {
    setInputValue(value || '');
  }, [value]);

  useEffect(() => {
    const query = String(inputValue || '').trim();
    if (query.length < 1) {
      setOptions([]);
      setSearchError('');
      setLoading(false);
      return undefined;
    }

    const timerId = setTimeout(async () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      setSearchError('');

      try {
        const res = await equityClient.searchSymbols(query, { limit: 20, signal: controller.signal });
        if (!controller.signal.aborted) {
          setOptions(res.data?.items || []);
        }
      } catch (err) {
        if (err?.isCanceled) return;
        if (err?.isAuthError && onAuthError) {
          onAuthError(err);
          return;
        }
        setSearchError(err?.message || 'Symbol search failed');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 250);

    return () => {
      clearTimeout(timerId);
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [inputValue, onAuthError]);

  return (
    <Autocomplete
      freeSolo
      size={size}
      disabled={disabled}
      options={options}
      inputValue={inputValue}
      onInputChange={(_, nextInput) => {
        const upper = String(nextInput || '').toUpperCase();
        setInputValue(upper);
        onChange(upper.trim());
      }}
      onChange={(_, selected) => {
        if (selected && typeof selected === 'object') {
          const sym = String(selected.nse_symbol || '').toUpperCase();
          setInputValue(sym);
          onChange(sym);
        } else if (typeof selected === 'string') {
          const sym = selected.trim().toUpperCase();
          setInputValue(sym);
          onChange(sym);
        } else {
          setInputValue('');
          onChange('');
        }
      }}
      getOptionLabel={(opt) => (typeof opt === 'string' ? opt : opt.nse_symbol || '')}
      filterOptions={(x) => x}
      renderOption={(props, option) => (
        <Box component="li" {...props} key={option.nse_symbol}>
          <Box>
            <Typography variant="body2" fontWeight={700}>
              {option.nse_symbol}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {option.company_name || 'NSE Equity'}
              {option.isin ? ` · ${option.isin}` : ''}
            </Typography>
          </Box>
        </Box>
      )}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          placeholder={placeholder}
          error={Boolean(searchError)}
          helperText={searchError || undefined}
          InputProps={{
            ...params.InputProps,
            endAdornment: (
              <>
                {loading ? <CircularProgress color="inherit" size={16} /> : null}
                {params.InputProps.endAdornment}
              </>
            ),
          }}
        />
      )}
    />
  );
}
