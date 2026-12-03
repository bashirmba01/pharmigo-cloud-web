import { db } from './db.ts';
import { sound } from './soundService.ts';
import { SaleInvoice, AgencyNotification, AgencyOrder } from '../types/pharmacy.ts';
import { formatMoney } from '../utils/money.ts';
import { apiUrl } from '../utils/apiConfig.ts';

export interface SyncEvent {
  id: string;
  seq?: number;
  type: string;
  payload: any;
  senderId?: string;
  timestamp: number;
}

class LanSyncService {
  private clientId: string;
  private lastTimestamp: number = 0;
  private lastSeq: number = 0;
  private processedEventIds = new Set<string>();
  private eventSource: EventSource | null = null;
  private pollInterval: any = null;
  private isConnected: boolean = false;
  private isInitialized: boolean = false;

  constructor() {
    // Generate or retrieve persistent browser session client id
    let id = sessionStorage.getItem('pharmigo_lan_client_id');
    if (!id) {
      id = 'cli_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8);
      sessionStorage.setItem('pharmigo_lan_client_id', id);
    }
    this.clientId = id;
    if (typeof window !== 'undefined') {
      (window as any).__pharmigo_clientId = id;
    }

    const savedTs = localStorage.getItem('pharmigo_last_lan_sync_ts');
    if (savedTs) {
      this.lastTimestamp = parseInt(savedTs, 10) || 0;
    }

    const savedSeq = localStorage.getItem('pharmigo_last_lan_seq');
    if (savedSeq) {
      this.lastSeq = parseInt(savedSeq, 10) || 0;
    }
  }

  public getClientId(): string {
    return this.clientId;
  }

  public init(): void {
    if (this.isInitialized) return;
    this.isInitialized = true;

    // 1. Initial catch-up for any events missed while offline or asleep
    this.fetchCatchupHistory();

    // 2. Connect Server-Sent Events (SSE) stream over Wi-Fi/LAN
    this.connectSSE();

    // 3. Resilient Polling Fallback (every 15s on cloud or when idle, 4s on local LAN server)
    const isLocalHost = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || Boolean((window as any).electronAPI));
    this.pollInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      this.fetchCatchupHistory();
    }, isLocalHost ? 4000 : 15000);

    // Re-connect on window focus, visibility change or network reconnect
    window.addEventListener('online', () => {
      this.connectSSE();
      this.fetchCatchupHistory();
    });
    window.addEventListener('focus', () => {
      this.fetchCatchupHistory();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        this.fetchCatchupHistory();
      }
    });
  }

  private connectSSE(): void {
    try {
      if (this.eventSource) {
        this.eventSource.close();
      }

      const sseUrl = apiUrl('/api/lan-sync/events');
      this.eventSource = new EventSource(sseUrl);

      this.eventSource.onopen = () => {
        this.isConnected = true;
      };

      this.eventSource.onmessage = (e) => {
        try {
          const event: SyncEvent = JSON.parse(e.data);
          this.handleIncomingEvent(event);
        } catch {
          // Ignore keep-alive or ping parse errors
        }
      };

      this.eventSource.onerror = () => {
        this.isConnected = false;
        // EventSource automatically retries connection
      };
    } catch {
      this.isConnected = false;
    }
  }

  public async fetchCatchupHistory(): Promise<void> {
    try {
      const res = await fetch(apiUrl(`/api/lan-sync/history?sinceSeq=${this.lastSeq}&since=${this.lastTimestamp}`));
      if (!res.ok) return;
      const data = await res.json();
      if (data.events && Array.isArray(data.events)) {
        for (const evt of data.events) {
          this.handleIncomingEvent(evt);
        }
      }
      const seqVal = data.latestSeq !== undefined ? data.latestSeq : data.currentSeq;
      if (seqVal !== undefined && seqVal > this.lastSeq) {
        this.lastSeq = seqVal;
        localStorage.setItem('pharmigo_last_lan_seq', String(this.lastSeq));
      }
      if (data.latestTimestamp && data.latestTimestamp > this.lastTimestamp) {
        this.lastTimestamp = data.latestTimestamp;
        localStorage.setItem('pharmigo_last_lan_sync_ts', String(this.lastTimestamp));
      }
    } catch {
      // Ignore network errors when server is unreachable
    }
  }

  public async broadcast(type: string, payload: any): Promise<void> {
    const event: SyncEvent = {
      id: 'evt_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
      type,
      payload,
      senderId: this.clientId,
      timestamp: Date.now()
    };

    // Mark as already processed locally to prevent self-echo
    this.processedEventIds.add(event.id);
    if (event.timestamp > this.lastTimestamp) {
      this.lastTimestamp = event.timestamp;
      localStorage.setItem('pharmigo_last_lan_sync_ts', String(this.lastTimestamp));
    }

    try {
      const res = await fetch(apiUrl('/api/lan-sync/broadcast'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(event)
      });
      if (res.ok) {
        const resData = await res.json();
        if (resData.seq && resData.seq > this.lastSeq) {
          this.lastSeq = resData.seq;
          localStorage.setItem('pharmigo_last_lan_seq', String(this.lastSeq));
        }
      }
    } catch {
      // Fallback silently if offline
    }
  }

  private isEventRelevantToLocalUser(eventAgency?: string): boolean {
    if (!eventAgency) return true;
    try {
      const raw = localStorage.getItem('pharmigo_user');
      if (!raw) return true;
      const u = JSON.parse(raw);
      const userAg = (u?.agencyId || (u?.portalType === 'admin' ? 'central' : 'central')).toLowerCase().trim();
      const evtAg = eventAgency.toLowerCase().trim();
      if (userAg === 'central') {
        return evtAg === 'central' || evtAg === 'hq' || evtAg === 'main';
      }
      return userAg === evtAg;
    } catch {
      return true;
    }
  }

  private handleIncomingEvent(event: SyncEvent): void {
    if (!event || !event.id) return;
    if (this.processedEventIds.has(event.id)) return;
    this.processedEventIds.add(event.id);

    // Limit set size to avoid memory growth
    if (this.processedEventIds.size > 2000) {
      const arr = Array.from(this.processedEventIds);
      this.processedEventIds = new Set(arr.slice(-1000));
    }

    if (event.seq && event.seq > this.lastSeq) {
      this.lastSeq = event.seq;
      localStorage.setItem('pharmigo_last_lan_seq', String(this.lastSeq));
    }

    if (event.timestamp > this.lastTimestamp) {
      this.lastTimestamp = event.timestamp;
      localStorage.setItem('pharmigo_last_lan_sync_ts', String(this.lastTimestamp));
    }

    // If sent by this same browser session, skip local processing
    if (event.senderId && event.senderId === this.clientId) {
      return;
    }

    const { type, payload } = event;

    switch (type) {
      case 'counter_bill_generated': {
        const { tokenInvoice } = payload || {};
        let notif = payload?.notif as AgencyNotification | undefined;

        if (tokenInvoice) {
          db.handleRemoteSale(tokenInvoice);
          // Auto-generate notification if missing so audio alert and toast always trigger
          if (!notif) {
            notif = {
              id: 'notif_' + (tokenInvoice.id || Date.now()),
              agencyId: tokenInvoice.agencyId || 'ag1',
              agencyName: tokenInvoice.agencyName || 'GSK Agency & Distribution',
              title: `⚡ Slip Created: ${tokenInvoice.counterNo || 'Counter 1'}`,
              message: `${tokenInvoice.counterNo || 'Counter 1'} generated Token ${tokenInvoice.tokenNo || ''} for ${tokenInvoice.customerName || 'Walk-in'} (${formatMoney(tokenInvoice.totalAmount, db.getSettings())})`,
              type: 'counter_bill_generated',
              amount: tokenInvoice.totalAmount,
              tokenNo: tokenInvoice.tokenNo,
              counterName: tokenInvoice.counterNo || 'Counter 1',
              counterNo: tokenInvoice.counterNo || 'Counter 1',
              customerName: tokenInvoice.customerName,
              invoiceId: tokenInvoice.id,
              timestamp: new Date().toISOString(),
              read: false
            };
          }
        }
        if (notif) {
          db.handleRemoteNotification(notif);
        }
        const eventAgency = notif?.agencyId || tokenInvoice?.agencyId;
        const isRelevant = this.isEventRelevantToLocalUser(eventAgency);
        if (isRelevant) {
          sound.playNotificationChime();
          try {
            window.dispatchEvent(new CustomEvent('pharmigo_counter_slip_created', { detail: { notif, tokenInvoice } }));
          } catch {}
        }
        try {
          window.dispatchEvent(new CustomEvent('pharmigo_remote_sync', { detail: { type, payload } }));
        } catch {}
        break;
      }

      case 'new_notification': {
        const { notif } = payload || {};
        if (notif) {
          db.handleRemoteNotification(notif);
          const isRelevant = this.isEventRelevantToLocalUser(notif.agencyId);
          if (isRelevant) {
            sound.playNotificationChime();
            try {
              window.dispatchEvent(new CustomEvent('pharmigo_counter_slip_created', { detail: { notif } }));
            } catch {}
          }
          try {
            window.dispatchEvent(new CustomEvent('pharmigo_remote_sync', { detail: { type, payload } }));
          } catch {}
        }
        break;
      }

      case 'sale_created': {
        const sale = (payload?.sale || payload) as SaleInvoice | undefined;
        if (sale && sale.id) {
          db.handleRemoteSale(sale);
          const isRelevant = this.isEventRelevantToLocalUser(sale.agencyId);
          if (isRelevant) {
            sound.playNotificationChime();
          }
          try {
            window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: 'pharmigo_sales', data: db.getSales() } }));
            window.dispatchEvent(new CustomEvent('pharmigo_remote_sync', { detail: { type, payload } }));
          } catch {}
        }
        break;
      }

      case 'sale_invoice_updated': {
        const { invoiceId, updatedSale } = payload || {};
        if (invoiceId && updatedSale) {
          db.handleRemoteCompleteSale(invoiceId, updatedSale);
          try {
            window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: 'pharmigo_sales', data: db.getSales() } }));
            window.dispatchEvent(new CustomEvent('pharmigo_remote_sync', { detail: { type, payload } }));
          } catch {}
        }
        break;
      }

      case 'counter_bill_settled': {
        const { invoiceId, completedInvoice } = payload || {};
        if (invoiceId && completedInvoice) {
          db.handleRemoteCompleteSale(invoiceId, completedInvoice);
          try {
            window.dispatchEvent(new CustomEvent('pharmigo_remote_sync', { detail: { type, payload } }));
          } catch {}
        }
        break;
      }

      case 'counter_bill_returned': {
        const { invoiceId, salesReturn, updatedSale } = payload || {};
        if (invoiceId && updatedSale) {
          db.handleRemoteCompleteSale(invoiceId, updatedSale);
        }
        if (salesReturn) {
          const list = db.getReturns();
          if (!list.some(r => r.id === salesReturn.id || r.returnNo === salesReturn.returnNo)) {
            list.unshift(salesReturn);
            (db as any).setItem?.('pharmigo_returns', list);
          }
        }
        try {
          window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: 'pharmigo_sales', data: db.getSales() } }));
          window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: 'pharmigo_returns', data: db.getReturns() } }));
          window.dispatchEvent(new CustomEvent('pharmigo_remote_sync', { detail: { type, payload } }));
        } catch {}
        break;
      }

      case 'counter_bill_cancelled': {
        const { invoiceId } = payload || {};
        if (invoiceId) {
          db.handleRemoteCancelSale(invoiceId);
          try {
            window.dispatchEvent(new CustomEvent('pharmigo_remote_sync', { detail: { type, payload } }));
          } catch {}
        }
        break;
      }

      case 'order_booked': {
        const { order, notif } = payload || {};
        if (order) {
          db.handleRemoteOrder(order);
        }
        if (notif) {
          db.handleRemoteNotification(notif);
        }
        sound.playNotificationChime();
        try {
          window.dispatchEvent(new CustomEvent('pharmigo_counter_slip_created', { detail: { notif } }));
          window.dispatchEvent(new CustomEvent('pharmigo_remote_sync', { detail: { type, payload } }));
        } catch {}
        break;
      }

      case 'order_status_updated': {
        const { orderId, status, paymentStatus, collected } = payload || {};
        if (orderId) {
          db.handleRemoteOrderStatusUpdate(orderId, status, paymentStatus, collected);
          try {
            window.dispatchEvent(new CustomEvent('pharmigo_remote_sync', { detail: { type, payload } }));
          } catch {}
        }
        break;
      }

      case 'attendance_update': {
        const { agencyId, date, records } = payload || {};
        if (agencyId && date && records) {
          db.handleRemoteAttendanceUpdate(agencyId, date, records);
          try {
            window.dispatchEvent(new CustomEvent('pharmigo_remote_sync', { detail: { type, payload } }));
          } catch {}
        }
        break;
      }

      case 'cash_submission': {
        const { submission } = payload || {};
        if (submission) {
          db.handleRemoteCashSubmission(submission);
          try {
            window.dispatchEvent(new CustomEvent('pharmigo_remote_sync', { detail: { type, payload } }));
          } catch {}
        }
        break;
      }

      case 'expense_added': {
        const { expense } = payload || {};
        if (expense) {
          db.handleRemoteExpense(expense);
          try {
            window.dispatchEvent(new CustomEvent('pharmigo_remote_sync', { detail: { type, payload } }));
          } catch {}
        }
        break;
      }

      case 'stock_update': {
        const { product, batch } = payload || {};
        if (product) db.handleRemoteProduct(product);
        if (batch) db.handleRemoteBatch(batch);
        try {
          window.dispatchEvent(new CustomEvent('pharmigo_remote_sync', { detail: { type, payload } }));
        } catch {}
        break;
      }

      case 'db_table_updated': {
        const { table, data } = payload || {};
        if (table && data !== undefined) {
          db.handleRemoteTableUpdate(table, data);
        }
        break;
      }

      default:
        try {
          window.dispatchEvent(new CustomEvent('pharmigo_remote_sync', { detail: { type, payload } }));
        } catch {}
        break;
    }
  }
}

export const lanSync = new LanSyncService();

// Hook local database actions to automatically broadcast across the local Wi-Fi network
db.onBroadcast((type, payload) => {
  if (type === 'db_table_updated' || type === 'products_bulk_updated' || type === 'batches_bulk_updated') {
    return;
  }
  lanSync.broadcast(type, payload);
});

// Auto-initialize LAN sync in browser environment
if (typeof window !== 'undefined') {
  lanSync.init();
}
