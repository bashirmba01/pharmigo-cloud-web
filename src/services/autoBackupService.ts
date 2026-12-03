import { db } from './db.ts';
import { sound } from './soundService.ts';

export type AutoBackupFrequency = 'daily' | 'weekly' | 'monthly';

export interface AutoBackupConfig {
  enabled: boolean;
  frequency: AutoBackupFrequency;
  time: string; // "HH:MM" e.g. "22:00"
  lastBackupDate: string | null;
  lastBackupStatus: 'success' | 'failed' | null;
  lastBackupMessage: string | null;
  autoDownload: boolean;
  keepSnapshotsCount: number;
}

export interface BackupSnapshot {
  id: string;
  timestamp: string;
  filename: string;
  sizeBytes: number;
  triggerType: 'auto' | 'manual';
  frequency?: AutoBackupFrequency;
  stats: {
    productsCount: number;
    batchesCount: number;
    salesCount: number;
    customersCount: number;
    employeesCount: number;
  };
  jsonData: string;
}

const STORAGE_KEYS = {
  CONFIG: 'pharmigo_auto_backup_config',
  SNAPSHOTS: 'pharmigo_backup_snapshots'
};

const DEFAULT_CONFIG: AutoBackupConfig = {
  enabled: true,
  frequency: 'daily',
  time: '22:00',
  lastBackupDate: null,
  lastBackupStatus: null,
  lastBackupMessage: null,
  autoDownload: true,
  keepSnapshotsCount: 10
};

class AutoBackupService {
  private timer: any = null;
  private isRunning: boolean = false;

  public getConfig(): AutoBackupConfig {
    if (typeof window === 'undefined') return { ...DEFAULT_CONFIG };
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CONFIG);
      if (raw) {
        return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
      }
    } catch (e) {
      console.error('Error loading auto-backup config:', e);
    }
    return { ...DEFAULT_CONFIG };
  }

  public saveConfig(patch: Partial<AutoBackupConfig>): AutoBackupConfig {
    const current = this.getConfig();
    const updated = { ...current, ...patch };
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent('pharmigo_autobackup_config_changed', { detail: updated }));
    }
    return updated;
  }

  public getSnapshots(): BackupSnapshot[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.SNAPSHOTS);
      if (raw) {
        return JSON.parse(raw);
      }
    } catch (e) {
      console.error('Error reading backup snapshots:', e);
    }
    return [];
  }

  private saveSnapshots(snapshots: BackupSnapshot[]): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEYS.SNAPSHOTS, JSON.stringify(snapshots));
    } catch (e) {
      console.warn('LocalStorage snapshot quota exceeded, trimming old snapshots:', e);
      // If quota exceeded, trim to keep latest 3
      try {
        const trimmed = snapshots.slice(0, 3);
        localStorage.setItem(STORAGE_KEYS.SNAPSHOTS, JSON.stringify(trimmed));
      } catch {}
    }
  }

  public createBackup(
    triggerType: 'auto' | 'manual' = 'manual',
    downloadFile: boolean = true
  ): { success: boolean; filename: string; snapshot: BackupSnapshot } {
    try {
      const backupJson = db.exportFullBackup();
      const now = new Date();
      const dateStr = now.toISOString().split('T')[0];
      const timeStr = now.toTimeString().split(' ')[0].replace(/:/g, '-');
      const config = this.getConfig();
      const filename = `pharmigo_backup_${triggerType}_${config.frequency}_${dateStr}_${timeStr}.json`;

      const stats = {
        productsCount: db.getProducts().length,
        batchesCount: db.getBatches().length,
        salesCount: db.getSales().length,
        customersCount: db.getCustomers().length,
        employeesCount: db.getEmployees().length
      };

      const snapshot: BackupSnapshot = {
        id: `snap_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        timestamp: now.toISOString(),
        filename,
        sizeBytes: new Blob([backupJson]).size,
        triggerType,
        frequency: config.frequency,
        stats,
        jsonData: backupJson
      };

      // Save into snapshot list
      const existing = this.getSnapshots();
      const updated = [snapshot, ...existing].slice(0, config.keepSnapshotsCount || 10);
      this.saveSnapshots(updated);

      // Download file to computer if requested
      if (downloadFile && typeof window !== 'undefined' && typeof document !== 'undefined') {
        const blob = new Blob([backupJson], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }

      // Update config with success
      this.saveConfig({
        lastBackupDate: now.toISOString(),
        lastBackupStatus: 'success',
        lastBackupMessage: `${triggerType === 'auto' ? 'Automatic' : 'Manual'} backup saved successfully (${(snapshot.sizeBytes / 1024).toFixed(1)} KB)`
      });

      sound.playSuccessChime();

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('pharmigo_autobackup_completed', { detail: snapshot }));
      }

      return { success: true, filename, snapshot };
    } catch (e: any) {
      console.error('Backup creation error:', e);
      this.saveConfig({
        lastBackupStatus: 'failed',
        lastBackupMessage: e?.message || 'Unknown error during backup creation'
      });
      throw e;
    }
  }

  public downloadSnapshot(snapshotId: string): void {
    const snapshots = this.getSnapshots();
    const target = snapshots.find(s => s.id === snapshotId);
    if (!target) {
      alert('Snapshot not found!');
      return;
    }

    const blob = new Blob([target.jsonData], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = target.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  public restoreSnapshot(snapshotId: string): boolean {
    const snapshots = this.getSnapshots();
    const target = snapshots.find(s => s.id === snapshotId);
    if (!target) return false;

    const ok = db.importBackup(target.jsonData);
    if (ok) {
      sound.playSuccessChime();
    }
    return ok;
  }

  public deleteSnapshot(snapshotId: string): void {
    const snapshots = this.getSnapshots();
    const filtered = snapshots.filter(s => s.id !== snapshotId);
    this.saveSnapshots(filtered);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pharmigo_autobackup_completed', { detail: { action: 'deleted', id: snapshotId } }));
    }
  }

  public checkAndRunScheduledBackup(): boolean {
    const config = this.getConfig();
    if (!config.enabled) return false;

    const now = new Date();
    const [targetHour, targetMinute] = config.time.split(':').map(Number);
    const currentHour = now.getHours();
    const currentMinute = now.getMinutes();

    // Check if current time has reached or passed scheduled time today
    const isPastScheduledTime = currentHour > targetHour || (currentHour === targetHour && currentMinute >= targetMinute);
    if (!isPastScheduledTime) {
      return false;
    }

    const todayStr = now.toISOString().split('T')[0];
    const lastBackup = config.lastBackupDate ? new Date(config.lastBackupDate) : null;
    const lastBackupStr = lastBackup ? lastBackup.toISOString().split('T')[0] : null;

    let shouldRun = false;

    if (config.frequency === 'daily') {
      if (!lastBackupStr || lastBackupStr !== todayStr) {
        shouldRun = true;
      }
    } else if (config.frequency === 'weekly') {
      if (!lastBackup) {
        shouldRun = true;
      } else {
        const diffDays = (now.getTime() - lastBackup.getTime()) / (1000 * 3600 * 24);
        if (diffDays >= 7) {
          shouldRun = true;
        }
      }
    } else if (config.frequency === 'monthly') {
      if (!lastBackup) {
        shouldRun = true;
      } else {
        const isDifferentMonth = now.getMonth() !== lastBackup.getMonth() || now.getFullYear() !== lastBackup.getFullYear();
        if (isDifferentMonth) {
          shouldRun = true;
        }
      }
    }

    if (shouldRun) {
      console.log(`[AutoBackup] Running scheduled ${config.frequency} backup at ${config.time}...`);
      try {
        this.createBackup('auto', config.autoDownload);
        return true;
      } catch (err) {
        console.error('[AutoBackup] Scheduled backup failed:', err);
      }
    }

    return false;
  }

  public init(): void {
    if (typeof window === 'undefined') return;
    if (this.isRunning) return;
    this.isRunning = true;

    // Run check immediately on load
    setTimeout(() => {
      this.checkAndRunScheduledBackup();
    }, 3000);

    // Check every 60 seconds
    this.timer = setInterval(() => {
      this.checkAndRunScheduledBackup();
    }, 60000);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.isRunning = false;
  }
}

export const autoBackupService = new AutoBackupService();
