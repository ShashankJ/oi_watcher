import React, { useState, useEffect } from 'react';
import { Box, Typography, Paper, CircularProgress, Chip, Snackbar, Alert } from '@mui/material';
import axios from '../config/axios';
import { useNotifications } from '../context/NotificationContext';

const EVENT_CURSOR_KEY = 'oi_watcher_trading_signal_cursor';

const formatExitReason = (reason = '') => {
    if (reason.startsWith('REVERSE')) return 'Reversal';
    if (reason === 'SQUARE_OFF') return 'Square-off';
    const label = reason.toLowerCase().replace(/_/g, ' ');
    return label.charAt(0).toUpperCase() + label.slice(1);
};

const formatSide = (side = '') => side.charAt(0) + side.slice(1).toLowerCase();

const formatStatus = (status, side, lastExit) => {
    if (status === 'OPEN' || status === 'ENTERED') {
        return side ? `Open · ${formatSide(side)}` : 'Open';
    }
    if (status === 'WAITING') return 'Waiting for signal';
    if (status === 'CLOSED' || status.startsWith('CLOSED_')) {
        const reason = formatExitReason(lastExit?.reason || status.slice('CLOSED_'.length));
        return reason ? `Closed · ${reason}` : 'Closed';
    }
    return status.charAt(0) + status.slice(1).toLowerCase();
};

const TradingSignals = () => {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [toastNotification, setToastNotification] = useState(null);

    const { addNotification } = useNotifications();

    // Request desktop notification permission if not yet decided
    useEffect(() => {
        if ('Notification' in window && window.Notification.permission === 'default') {
            window.Notification.requestPermission().catch(() => {});
        }
    }, []);

    useEffect(() => {
        let active = true;
        let timer;
        let cursor;
        try {
            cursor = sessionStorage.getItem(EVENT_CURSOR_KEY);
        } catch {
            // Polling can still use an in-memory cursor.
        }

        const poll = async () => {
            let nextDelay = 60000;
            try {
                const { data: nextData } = await axios.get('/api/trading_signals', {
                    params: cursor ? { after: cursor } : {},
                });
                if (!active) return;

                const messages = [];
                for (const event of nextData.events || []) {
                    const closed = event.type === 'closed';
                    const title = closed ? 'Trade closed' : 'Trade opened';
                    const side = formatSide(event.side);
                    const reason = closed ? formatExitReason(event.reason) : '';
                    const message = [event.strategy, side, reason].filter(Boolean).join(' · ');
                    addNotification({ title, message, symbol: event.symbol || nextData.symbol });
                    messages.push(`${title} · ${message}`);
                }
                if (messages.length) setToastNotification(messages.join('\n'));

                if (nextData.event_cursor) {
                    cursor = nextData.event_cursor;
                    try {
                        sessionStorage.setItem(EVENT_CURSOR_KEY, cursor);
                    } catch {
                        // The in-memory cursor still prevents replays on later polls.
                    }
                }
                setData(nextData);
                setError(null);
                if (nextData.has_more) nextDelay = 0;
            } catch (err) {
                if (!active) return;
                console.error('Trading signals API Error:', err);
                setError('Failed to fetch trading signals');
            } finally {
                if (active) {
                    setLoading(false);
                    timer = setTimeout(poll, nextDelay);
                }
            }
        };

        poll();
        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [addNotification]);

    const getChipColor = (status) => {
        const s = String(status || '').toUpperCase();
        if (s === 'OPEN' || s === 'ENTERED' || s === 'ONLINE') return 'success';
        if (s === 'WAITING') return 'warning';
        if (s === 'OFFLINE') return 'error';
        return 'default';
    };

    if (loading && !data) {
        return (
            <Paper sx={{ p: 2, display: 'flex', justifyContent: 'center' }}>
                <CircularProgress size={24} />
            </Paper>
        );
    }

    if (error && !data) {
        return (
            <Paper sx={{ p: 2 }}>
                <Typography color="error">{error}</Typography>
            </Paper>
        );
    }

    const timestamp = data?.timestamp ? new Date(data.timestamp).toLocaleString() : 'N/A';
    const strategies = data?.strategies || {};

    return (
        <>
            <Paper sx={{ p: 2 }}>
                <Box sx={{ mb: 1.5 }}>
                    <Typography variant="h6" color="primary" gutterBottom>
                        Trading Signals
                    </Typography>
                    <Typography variant="caption" color="text.secondary" display="block">
                        Symbol: {data?.symbol || 'N/A'}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                        Updated: {timestamp}
                    </Typography>
                </Box>

                {Object.entries(strategies).map(([name, status]) => (
                    <Box
                        key={name}
                        sx={{
                            py: 0.75,
                            borderBottom: '1px solid #eee',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 1
                        }}
                    >
                        <Typography variant="body2" sx={{ wordBreak: 'break-word' }}>
                            {name}
                        </Typography>
                        <Box sx={{ textAlign: 'right' }}>
                            <Chip
                                label={formatStatus(String(status), data.open_sides?.[name], data.last_exits?.[name])}
                                size="small"
                                color={getChipColor(status)}
                            />
                            {status === 'WAITING' && data.last_exits?.[name] && (
                                <Typography variant="caption" display="block">
                                    Last exit · {formatExitReason(data.last_exits[name].reason)}
                                </Typography>
                            )}
                        </Box>
                    </Box>
                ))}
            </Paper>
            <Snackbar
                open={Boolean(toastNotification)}
                autoHideDuration={6000}
                onClose={() => setToastNotification(null)}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            >
                <Alert severity="info" variant="filled" sx={{ whiteSpace: 'pre-line' }} onClose={() => setToastNotification(null)}>
                    {toastNotification}
                </Alert>
            </Snackbar>
        </>
    );
};

export default TradingSignals;
