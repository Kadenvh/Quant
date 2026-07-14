import { AuditEvent } from '../domain/types';

export const INITIAL_AUDIT_EVENTS: AuditEvent[] = [
  {
    id: 'AUDIT-001',
    timestamp: Date.now() - 3600000 * 24, // 1 day ago
    dateString: new Date(Date.now() - 3600000 * 24).toLocaleString(),
    category: 'DATA',
    action: 'Synthetic data generated',
    user: 'Kadenvh03@gmail.com',
    payload: { range: '2024-07-01 to 2026-07-01', assetsCount: 7, recordsGenerated: 5117 }
  },
  {
    id: 'AUDIT-002',
    timestamp: Date.now() - 3600000 * 18, // 18 hours ago
    dateString: new Date(Date.now() - 3600000 * 18).toLocaleString(),
    category: 'UNIVERSE',
    action: 'Created default Universe',
    user: 'Kadenvh03@gmail.com',
    payload: { id: 'core_momentum', name: 'Core Momentum Universe', assets: ['SPY', 'QQQ', 'AAPL', 'MSFT', 'NVDA', 'BTC-USD', 'ETH-USD'] }
  },
  {
    id: 'AUDIT-003',
    timestamp: Date.now() - 3600000 * 12, // 12 hours ago
    dateString: new Date(Date.now() - 3600000 * 12).toLocaleString(),
    category: 'SYSTEM',
    action: 'QuantLayer Engine Initialized',
    user: 'SYSTEM',
    payload: { buildVersion: 'v1.4.2', precisionLevel: 'FP64', environment: 'Cloud Run Container' }
  }
];

export function logAuditEvent(
  category: AuditEvent['category'],
  action: string,
  user: string,
  payload: Record<string, any>
): AuditEvent {
  const event: AuditEvent = {
    id: `AUDIT-${Math.floor(100000 + Math.random() * 900000)}`,
    timestamp: Date.now(),
    dateString: new Date().toLocaleString(),
    category,
    action,
    user,
    payload,
  };

  // Dispatch standard custom event so UI can sync
  const customEvent = new CustomEvent('quantlayer-audit-log', { detail: event });
  window.dispatchEvent(customEvent);

  return event;
}
