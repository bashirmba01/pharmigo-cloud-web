// 2026-12-26 recovery-key gate regression — source assertions.
// Start-trial / reset discarded the one-time recoveryKey; it must now
// be shown on a checkbox-gated screen before unlock/login, and
// Settings must offer hash-only rotation via username+password.
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(p, 'utf8');
let passed = 0;
const failures = [];
const check = (name, cond) => { if (cond) passed += 1; else failures.push(name); };

const gate = read('src/components/auth/RecoveryKeyGate.tsx');
check('gate: checkbox testid', gate.includes('data-testid="recovery-key-saved"'));
check('gate: proceed disabled until saved', gate.includes('disabled={!saved}'));
check('gate: roman urdu confirm', gate.includes('Maine key save kar li hai'));
check('gate: never re-shown warning', gate.includes('Ye key dobara nahi dikhegi'));
check('gate: settings rotate button', gate.includes('Nayi Recovery Key Banayein'));

const svc = read('src/services/subscriptionService.ts');
check('trial: returns recoveryKey', svc.includes('recoveryKey: data.recoveryKey || undefined'));
check('trial: defers unlock sync', svc.includes('this.recoveryGatePending = true'));
check('sync: blocked while gate pending', svc.includes('if (this.recoveryGatePending) return { online: true, updated: false }'));
check('rotate: endpoint called', svc.includes('/api/saas/rotate-recovery-key'));
check('reset: rotated key returned', svc.includes('recoveryKey: data?.recoveryKey || undefined'));

const lock = read('src/components/auth/SubscriptionExpiredScreen.tsx');
check('lock: gate before refresh', lock.includes('setPendingRecoveryKey(res.recoveryKey)'));
check('lock: proceed clears gate', lock.includes('clearRecoveryGate()'));

const login = read('src/components/auth/LoginScreen.tsx');
check('login: reset gate', login.includes('pendingRecoveryKey') && login.includes('rotatedKey'));
check('login: set-password gate', login.includes('res.recoveryKey'));

const settings = read('src/components/settings/StoreSettingsPage.tsx');
check('settings: card admin-only', settings.includes('RecoveryKeySettingsCard') && settings.includes('isAdmin={isSuperAdmin}'));
check('settings: rotate via service', settings.includes('rotateRecoveryKey(u, p)'));

console.log(`recovery-key-gate: ${passed} passed, ${failures.length} failed`);
if (failures.length) { console.error(failures.join('\n')); process.exit(1); }
