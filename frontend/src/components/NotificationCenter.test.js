import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { NotificationProvider, useNotifications } from '../context/NotificationContext';
import NotificationCenter from './NotificationCenter';

beforeAll(() => {
    const mockOsc = {
        type: 'sine',
        frequency: { setValueAtTime: jest.fn() },
        connect: jest.fn(),
        start: jest.fn(),
        stop: jest.fn()
    };
    const mockGain = {
        gain: {
            setValueAtTime: jest.fn(),
            exponentialRampToValueAtTime: jest.fn()
        },
        connect: jest.fn()
    };
    window.AudioContext = function () {
        this.currentTime = 0;
        this.state = 'running';
        this.resume = jest.fn().mockResolvedValue();
        this.createOscillator = jest.fn().mockReturnValue(mockOsc);
        this.createGain = jest.fn().mockReturnValue(mockGain);
        this.destination = {};
    };
    window.webkitAudioContext = window.AudioContext;
});

// Helper component to trigger test notifications
const TriggerComponent = () => {
    const { addNotification } = useNotifications();
    return (
        <button
            onClick={() =>
                addNotification({
                    title: 'Scalp Signal',
                    message: 'Scalp_Long changed',
                    changes: [{ name: 'Scalp_Long', from: 'WAITING', to: 'OPEN' }],
                    symbol: 'NIFTY'
                })
            }
        >
            Trigger Notif
        </button>
    );
};

const TestApp = () => (
    <NotificationProvider>
        <NotificationCenter />
        <TriggerComponent />
    </NotificationProvider>
);

describe('NotificationCenter', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    test('renders bell icon with empty state initially', () => {
        render(<TestApp />);
        const bellButton = screen.getByRole('button', { name: /notifications/i });
        expect(bellButton).toBeInTheDocument();

        // Open popover
        fireEvent.click(bellButton);
        expect(screen.getByText(/no notifications in the last hour/i)).toBeInTheDocument();
    });

    test('adds notification and allows acknowledge and dismiss', () => {
        render(<TestApp />);

        // Trigger notification
        act(() => {
            fireEvent.click(screen.getByText('Trigger Notif'));
        });

        // Open popover
        const bellButton = screen.getByRole('button', { name: /notifications/i });
        fireEvent.click(bellButton);

        // Notification should appear
        expect(screen.getByText('Scalp Signal')).toBeInTheDocument();
        expect(screen.getByText('Scalp_Long')).toBeInTheDocument();
        expect(screen.getByText('WAITING')).toBeInTheDocument();
        expect(screen.getByText('OPEN')).toBeInTheDocument();

        // Click exact Acknowledge button on the card
        const ackBtn = screen.getByRole('button', { name: 'Acknowledge' });
        act(() => {
            fireEvent.click(ackBtn);
        });

        // Click Dismiss button
        const dismissBtn = screen.getByRole('button', { name: 'Dismiss' });
        act(() => {
            fireEvent.click(dismissBtn);
        });

        expect(screen.getByText(/no notifications in the last hour/i)).toBeInTheDocument();
    });
});
