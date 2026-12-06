import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';

const NotificationContext = createContext(null);

const STORAGE_KEY_NOTIFS = 'oi_watcher_notifications';
const STORAGE_KEY_SOUND = 'oi_watcher_sound_enabled';
const ONE_HOUR_MS = 60 * 60 * 1000;

export const playNotificationSound = () => {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
            ctx.resume();
        }

        const now = ctx.currentTime;
        const playTone = (frequency, startOffset, duration) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();

            osc.type = 'sine';
            osc.frequency.setValueAtTime(frequency, now + startOffset);

            gain.gain.setValueAtTime(0.2, now + startOffset);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);

            osc.connect(gain);
            gain.connect(ctx.destination);

            osc.start(now + startOffset);
            osc.stop(now + startOffset + duration);
        };

        // Chime sequence: D5 (587.33Hz) -> A5 (880.00Hz)
        playTone(587.33, 0, 0.15);
        playTone(880.00, 0.12, 0.35);
    } catch (err) {
        console.warn('Notification audio playback error:', err);
    }
};

const filterExpired = (list) => {
    const now = Date.now();
    return (list || []).filter((item) => now - item.timestamp < ONE_HOUR_MS);
};

export const NotificationProvider = ({ children }) => {
    const [soundEnabled, setSoundEnabled] = useState(() => {
        try {
            const saved = localStorage.getItem(STORAGE_KEY_SOUND);
            return saved !== null ? JSON.parse(saved) : true;
        } catch {
            return true;
        }
    });

    const [notifications, setNotifications] = useState(() => {
        try {
            const raw = localStorage.getItem(STORAGE_KEY_NOTIFS);
            if (!raw) return [];
            return filterExpired(JSON.parse(raw));
        } catch {
            return [];
        }
    });

    const soundEnabledRef = useRef(soundEnabled);
    soundEnabledRef.current = soundEnabled;

    // Persist sound preference
    useEffect(() => {
        try {
            localStorage.setItem(STORAGE_KEY_SOUND, JSON.stringify(soundEnabled));
        } catch (e) {
            console.error('Failed to save sound preference:', e);
        }
    }, [soundEnabled]);

    // Persist notifications & clean expired entries periodically
    useEffect(() => {
        try {
            localStorage.setItem(STORAGE_KEY_NOTIFS, JSON.stringify(notifications));
        } catch (e) {
            console.error('Failed to save notifications:', e);
        }
    }, [notifications]);

    // Periodic cleanup of notifications older than 1 hour
    useEffect(() => {
        const interval = setInterval(() => {
            setNotifications((prev) => {
                const filtered = filterExpired(prev);
                return filtered.length === prev.length ? prev : filtered;
            });
        }, 30000);
        return () => clearInterval(interval);
    }, []);

    const addNotification = useCallback(({ title, message, changes = [], symbol = 'NIFTY', severity = 'info' }) => {
        const newNotif = {
            id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            timestamp: Date.now(),
            title: title || 'Trading Signal Changed',
            message: message || '',
            changes,
            symbol,
            severity,
            acknowledged: false
        };

        setNotifications((prev) => {
            const active = filterExpired(prev);
            return [newNotif, ...active];
        });

        // Play chime sound if enabled
        if (soundEnabledRef.current) {
            playNotificationSound();
        }

        // Trigger native browser notification if granted
        if ('Notification' in window && window.Notification.permission === 'granted') {
            try {
                new window.Notification(newNotif.title, {
                    body: newNotif.message || 'Signal update detected'
                });
            } catch (err) {
                console.warn('Browser notification failed:', err);
            }
        }

        return newNotif;
    }, []);

    const acknowledgeNotification = useCallback((id) => {
        setNotifications((prev) =>
            prev.map((item) => (item.id === id ? { ...item, acknowledged: true } : item))
        );
    }, []);

    const acknowledgeAll = useCallback(() => {
        setNotifications((prev) =>
            prev.map((item) => (item.acknowledged ? item : { ...item, acknowledged: true }))
        );
    }, []);

    const dismissNotification = useCallback((id) => {
        setNotifications((prev) => prev.filter((item) => item.id !== id));
    }, []);

    const clearAll = useCallback(() => {
        setNotifications([]);
    }, []);

    const toggleSound = useCallback(() => {
        setSoundEnabled((prev) => !prev);
    }, []);

    const unreadCount = useMemo(() => {
        return notifications.filter((n) => !n.acknowledged).length;
    }, [notifications]);

    // Recent unread notification (in last 5 minutes) triggers pulsing green dot / glow
    const hasRecentUnread = useMemo(() => {
        const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
        return notifications.some((n) => !n.acknowledged && n.timestamp >= fiveMinutesAgo);
    }, [notifications]);

    const value = useMemo(
        () => ({
            notifications,
            unreadCount,
            hasRecentUnread,
            soundEnabled,
            addNotification,
            acknowledgeNotification,
            acknowledgeAll,
            dismissNotification,
            clearAll,
            toggleSound,
            playNotificationSound
        }),
        [
            notifications,
            unreadCount,
            hasRecentUnread,
            soundEnabled,
            addNotification,
            acknowledgeNotification,
            acknowledgeAll,
            dismissNotification,
            clearAll,
            toggleSound
        ]
    );

    return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
};

export const useNotifications = () => {
    const ctx = useContext(NotificationContext);
    if (!ctx) {
        throw new Error('useNotifications must be used within a NotificationProvider');
    }
    return ctx;
};

export default NotificationContext;
