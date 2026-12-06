import { act, render, screen } from '@testing-library/react';
import axios from '../config/axios';
import { useNotifications } from '../context/NotificationContext';
import TradingSignals from './TradingSignals';

jest.mock('../config/axios', () => ({
    __esModule: true,
    default: { get: jest.fn() },
}));
jest.mock('../context/NotificationContext', () => ({ useNotifications: jest.fn() }));

test('delivers the close before the next open when both happen between polls', async () => {
    jest.useFakeTimers();
    sessionStorage.clear();
    const addNotification = jest.fn();
    useNotifications.mockReturnValue({ addNotification });

    axios.get.mockResolvedValueOnce({
        data: {
            symbol: 'NIFTY',
            strategies: { OCC: 'OPEN' },
            open_sides: { OCC: 'LONG' },
            events: [],
            event_cursor: '1-0',
        },
    }).mockResolvedValueOnce({
        data: {
            symbol: 'NIFTY',
            strategies: { OCC: 'OPEN' },
            open_sides: { OCC: 'SHORT' },
            events: [
                { id: '2-0', type: 'closed', strategy: 'OCC', side: 'LONG', reason: 'REVERSE_SHORT' },
                { id: '2-1', type: 'opened', strategy: 'OCC', side: 'SHORT' },
            ],
            event_cursor: '2-1',
        },
    }).mockResolvedValueOnce({
        data: {
            symbol: 'NIFTY',
            strategies: { OCC: 'WAITING' },
            last_exits: { OCC: { reason: 'STOP LOSS' } },
            events: [{ id: '3-0', type: 'closed', strategy: 'OCC', side: 'SHORT', reason: 'STOP LOSS' }],
            event_cursor: '3-0',
        },
    }).mockResolvedValueOnce({
        data: {
            strategies: { OCC: 'WAITING' },
            last_exits: { OCC: { reason: 'STOP LOSS' } },
            events: [],
            event_cursor: '3-0',
        },
    });

    const { unmount } = render(<TradingSignals />);
    const nextPoll = () => act(async () => jest.advanceTimersByTime(60000));

    try {
        expect(await screen.findByText('Open · Long')).toBeInTheDocument();
        expect(addNotification).toHaveBeenCalledTimes(0);

        await nextPoll();
        expect(axios.get).toHaveBeenNthCalledWith(2, '/api/trading_signals', { params: { after: '1-0' } });
        expect(addNotification).toHaveBeenNthCalledWith(1, {
            title: 'Trade closed', message: 'OCC · Long · Reversal', symbol: 'NIFTY',
        });
        expect(addNotification).toHaveBeenNthCalledWith(2, {
            title: 'Trade opened', message: 'OCC · Short', symbol: 'NIFTY',
        });
        expect(screen.getByText('Open · Short')).toBeInTheDocument();

        await nextPoll();
        expect(addNotification).toHaveBeenNthCalledWith(3, {
            title: 'Trade closed', message: 'OCC · Short · Stop loss', symbol: 'NIFTY',
        });
        expect(screen.getByText('Waiting for signal')).toBeInTheDocument();
        expect(screen.getByText('Last exit · Stop loss')).toBeInTheDocument();

        await nextPoll();
        expect(axios.get).toHaveBeenNthCalledWith(4, '/api/trading_signals', { params: { after: '3-0' } });
        expect(addNotification).toHaveBeenCalledTimes(3);
    } finally {
        unmount();
        jest.useRealTimers();
        sessionStorage.clear();
    }
});
