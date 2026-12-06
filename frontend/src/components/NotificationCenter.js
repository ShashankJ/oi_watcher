import React, { useState } from 'react';
import {
    Box,
    IconButton,
    Badge,
    Popover,
    Typography,
    Paper,
    Divider,
    Chip,
    Button,
    Tooltip
} from '@mui/material';
import NotificationsIcon from '@mui/icons-material/Notifications';
import VolumeUpIcon from '@mui/icons-material/VolumeUp';
import VolumeOffIcon from '@mui/icons-material/VolumeOff';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import DeleteSweepIcon from '@mui/icons-material/DeleteSweep';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import CloseIcon from '@mui/icons-material/Close';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import { useNotifications } from '../context/NotificationContext';

const getStatusColor = (status) => {
    const s = String(status || '').toUpperCase();
    if (s === 'OPEN' || s === 'ONLINE') return 'success';
    if (s === 'WAITING') return 'warning';
    if (s === 'CLOSED' || s === 'OFFLINE') return 'error';
    return 'default';
};

const formatTimeAgo = (timestamp) => {
    const elapsedSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
    if (elapsedSeconds < 60) return `${elapsedSeconds}s ago`;
    const elapsedMinutes = Math.floor(elapsedSeconds / 60);
    if (elapsedMinutes < 60) return `${elapsedMinutes}m ago`;
    const elapsedHours = Math.floor(elapsedMinutes / 60);
    return `${elapsedHours}h ago`;
};

const NotificationCenter = () => {
    const {
        notifications,
        unreadCount,
        hasRecentUnread,
        soundEnabled,
        toggleSound,
        acknowledgeNotification,
        acknowledgeAll,
        dismissNotification,
        clearAll,
        playNotificationSound
    } = useNotifications();

    const [anchorEl, setAnchorEl] = useState(null);

    const handleOpen = (event) => {
        setAnchorEl(event.currentTarget);
    };

    const handleClose = () => {
        setAnchorEl(null);
    };

    const isOpen = Boolean(anchorEl);

    return (
        <>
            <Tooltip title={unreadCount > 0 ? `${unreadCount} unread notifications` : 'Notifications'}>
                <IconButton
                    color="inherit"
                    onClick={handleOpen}
                    aria-label="notifications"
                    sx={{
                        position: 'relative',
                        mr: 1,
                        ...(hasRecentUnread && {
                            animation: 'bellGlow 2s infinite ease-in-out',
                            '@keyframes bellGlow': {
                                '0%': { filter: 'drop-shadow(0 0 2px rgba(76, 175, 80, 0.8))' },
                                '50%': { filter: 'drop-shadow(0 0 8px rgba(76, 175, 80, 1))' },
                                '100%': { filter: 'drop-shadow(0 0 2px rgba(76, 175, 80, 0.8))' }
                            }
                        })
                    }}
                >
                    <Badge badgeContent={unreadCount} color="error" max={99}>
                        <NotificationsIcon />
                    </Badge>

                    {/* Glowing green indicator dot on recent notifications */}
                    {hasRecentUnread && (
                        <Box
                            sx={{
                                position: 'absolute',
                                top: 6,
                                right: 6,
                                width: 10,
                                height: 10,
                                borderRadius: '50%',
                                bgcolor: '#4caf50',
                                border: '2px solid white',
                                boxShadow: '0 0 6px #4caf50',
                                animation: 'pulseGreen 1.5s infinite ease-in-out',
                                '@keyframes pulseGreen': {
                                    '0%': { transform: 'scale(0.85)', opacity: 0.9 },
                                    '50%': { transform: 'scale(1.3)', opacity: 1 },
                                    '100%': { transform: 'scale(0.85)', opacity: 0.9 }
                                }
                            }}
                        />
                    )}
                </IconButton>
            </Tooltip>

            <Popover
                open={isOpen}
                anchorEl={anchorEl}
                onClose={handleClose}
                anchorOrigin={{
                    vertical: 'bottom',
                    horizontal: 'right'
                }}
                transformOrigin={{
                    vertical: 'top',
                    horizontal: 'right'
                }}
                PaperProps={{
                    sx: {
                        width: { xs: 340, sm: 420 },
                        maxHeight: 520,
                        display: 'flex',
                        flexDirection: 'column',
                        borderRadius: 2,
                        boxShadow: '0 8px 24px rgba(0,0,0,0.15)',
                        overflow: 'hidden'
                    }
                }}
            >
                {/* Header */}
                <Box
                    sx={{
                        p: 1.5,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        bgcolor: 'background.paper',
                        borderBottom: '1px solid',
                        borderColor: 'divider'
                    }}
                >
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Typography variant="subtitle1" fontWeight="bold">
                            Notifications
                        </Typography>
                        {unreadCount > 0 ? (
                            <Chip label={`${unreadCount} new`} size="small" color="primary" />
                        ) : (
                            <Chip label="all read" size="small" variant="outlined" />
                        )}
                    </Box>

                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                        <Tooltip title={soundEnabled ? 'Mute notification sound' : 'Enable notification sound'}>
                            <IconButton
                                size="small"
                                onClick={() => {
                                    if (!soundEnabled) {
                                        playNotificationSound();
                                    }
                                    toggleSound();
                                }}
                                color={soundEnabled ? 'primary' : 'default'}
                            >
                                {soundEnabled ? <VolumeUpIcon fontSize="small" /> : <VolumeOffIcon fontSize="small" />}
                            </IconButton>
                        </Tooltip>

                        {unreadCount > 0 && (
                            <Tooltip title="Acknowledge all">
                                <IconButton size="small" onClick={acknowledgeAll} color="success">
                                    <DoneAllIcon fontSize="small" />
                                </IconButton>
                            </Tooltip>
                        )}

                        {notifications.length > 0 && (
                            <Tooltip title="Clear all">
                                <IconButton size="small" onClick={clearAll} color="error">
                                    <DeleteSweepIcon fontSize="small" />
                                </IconButton>
                            </Tooltip>
                        )}
                    </Box>
                </Box>

                {/* Notification List */}
                <Box
                    sx={{
                        flex: 1,
                        overflowY: 'auto',
                        p: 1.5,
                        bgcolor: '#fafafa',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 1.25
                    }}
                >
                    {notifications.length === 0 ? (
                        <Box sx={{ py: 6, textAlign: 'center' }}>
                            <NotificationsIcon sx={{ fontSize: 44, color: 'text.disabled', mb: 1 }} />
                            <Typography variant="body2" color="text.secondary">
                                No notifications in the last hour
                            </Typography>
                        </Box>
                    ) : (
                        notifications.map((item) => (
                            <Paper
                                key={item.id}
                                variant="outlined"
                                sx={{
                                    p: 1.5,
                                    borderRadius: 1.5,
                                    bgcolor: item.acknowledged ? 'background.paper' : '#f0f7ff',
                                    borderLeft: '4px solid',
                                    borderLeftColor: item.acknowledged ? 'grey.300' : 'primary.main',
                                    transition: 'all 0.2s ease',
                                    '&:hover': {
                                        boxShadow: '0 2px 8px rgba(0,0,0,0.08)'
                                    }
                                }}
                            >
                                {/* Slip Header */}
                                <Box
                                    sx={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'flex-start',
                                        mb: 0.75
                                    }}
                                >
                                    <Box>
                                        <Typography
                                            variant="subtitle2"
                                            sx={{
                                                fontWeight: item.acknowledged ? 500 : 700,
                                                color: item.acknowledged ? 'text.secondary' : 'text.primary'
                                            }}
                                        >
                                            {item.title}
                                        </Typography>
                                        <Typography variant="caption" color="text.secondary">
                                            {formatTimeAgo(item.timestamp)} •{' '}
                                            {new Date(item.timestamp).toLocaleTimeString()}
                                        </Typography>
                                    </Box>

                                    {/* Action Buttons */}
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, ml: 1 }}>
                                        {!item.acknowledged && (
                                            <Tooltip title="Acknowledge">
                                                <Button
                                                    size="small"
                                                    variant="outlined"
                                                    color="success"
                                                    startIcon={<CheckCircleOutlineIcon fontSize="small" />}
                                                    onClick={() => acknowledgeNotification(item.id)}
                                                    sx={{
                                                        py: 0.2,
                                                        px: 0.8,
                                                        fontSize: '0.72rem',
                                                        textTransform: 'none'
                                                    }}
                                                >
                                                    Ack
                                                </Button>
                                            </Tooltip>
                                        )}
                                        <Tooltip title="Dismiss">
                                            <IconButton
                                                size="small"
                                                onClick={() => dismissNotification(item.id)}
                                                sx={{ p: 0.5 }}
                                            >
                                                <CloseIcon fontSize="small" />
                                            </IconButton>
                                        </Tooltip>
                                    </Box>
                                </Box>

                                {/* Strategy Changes */}
                                {item.changes && item.changes.length > 0 ? (
                                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, mt: 1 }}>
                                        {item.changes.map((change, idx) => (
                                            <Box
                                                key={idx}
                                                sx={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'space-between',
                                                    fontSize: '0.8rem',
                                                    bgcolor: 'rgba(0,0,0,0.02)',
                                                    px: 1,
                                                    py: 0.5,
                                                    borderRadius: 1
                                                }}
                                            >
                                                <Typography variant="body2" sx={{ fontWeight: 500 }}>
                                                    {change.name}
                                                </Typography>
                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                                    <Chip
                                                        label={change.from}
                                                        size="small"
                                                        variant="outlined"
                                                        color={getStatusColor(change.from)}
                                                        sx={{ height: 20, fontSize: '0.7rem' }}
                                                    />
                                                    <ArrowForwardIcon sx={{ fontSize: 14, color: 'text.secondary' }} />
                                                    <Chip
                                                        label={change.to}
                                                        size="small"
                                                        color={getStatusColor(change.to)}
                                                        sx={{ height: 20, fontSize: '0.7rem' }}
                                                    />
                                                </Box>
                                            </Box>
                                        ))}
                                    </Box>
                                ) : (
                                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                                        {item.message}
                                    </Typography>
                                )}
                            </Paper>
                        ))
                    )}
                </Box>

                <Divider />

                {/* Footer Notice */}
                <Box
                    sx={{
                        py: 0.75,
                        px: 1.5,
                        bgcolor: 'background.paper',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center'
                    }}
                >
                    <Typography variant="caption" color="text.secondary">
                        ⏱ Notifications expire after 1 hour
                    </Typography>
                    {soundEnabled && (
                        <Typography variant="caption" color="text.secondary">
                            🔔 Sound on
                        </Typography>
                    )}
                </Box>
            </Popover>
        </>
    );
};

export default NotificationCenter;
