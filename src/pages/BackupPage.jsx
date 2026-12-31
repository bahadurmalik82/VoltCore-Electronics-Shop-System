import React, { useState, useEffect, useCallback } from 'react';
import { HardDriveDownload, Save, Usb, FolderOpen, RotateCcw, ShieldCheck, AlertTriangle } from 'lucide-react';
import Modal from '../components/Modal';
import { formatDateTime } from '../utils/format';

function formatSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export default function BackupPage({ onShowToast, onRestored }) {
  const [data, setData] = useState({ backups: [], backupsFolder: '', databasePath: '' });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [restorePick, setRestorePick] = useState(null);
  const toast = useCallback((type, message) => onShowToast?.({ type, message }), [onShowToast]);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await window.api.backup.list();
    setLoading(false);
    if (!res.ok) return toast('error', res.error || 'Could not load backups.');
    setData(res.data);
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const createNow = async () => {
    setBusy(true);
    const res = await window.api.backup.createNow();
    setBusy(false);
    if (!res.ok) return toast('error', res.error || 'Backup failed.');
    toast('success', `Backup ban gaya: ${res.data.fileName} (${formatSize(res.data.sizeBytes)})`);
    load();
  };

  const copyToUsb = async () => {
    setBusy(true);
    const res = await window.api.backup.copyToFolder();
    setBusy(false);
    if (!res.ok) return toast('error', res.error || 'Backup copy failed.');
    if (!res.data?.canceled) toast('success', `Backup saved to USB/folder: ${res.data.fileName}`);
  };

  const pickRestore = async () => {
    const res = await window.api.backup.pickRestoreFile();
    if (!res.ok) return toast('error', res.error || 'This file is not a valid backup.');
    if (!res.data?.canceled) setRestorePick(res.data);
  };

  const confirmRestore = async () => {
    setBusy(true);
    const res = await window.api.backup.restore({ filePath: restorePick.filePath });
    setBusy(false);
    if (!res.ok) return toast('error', res.error || 'Restore failed. No data was changed.');
    setRestorePick(null);
    toast('success', 'Backup restored. Please enter your PIN and log in again.');
    onRestored?.();
  };

  return (
    <div className="p-6 max-w-[1100px] mx-auto">
      <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2 mb-1">
        <HardDriveDownload className="w-7 h-7 text-blue-600" /> Backup &amp; Restore
      </h1>
      <p className="text-sm text-slate-500 mb-6">All data, from day one to the last second, safe in one file.</p>

      <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 mb-5 flex gap-3">
        <ShieldCheck className="w-6 h-6 text-emerald-600 shrink-0" />
        <div className="text-sm text-emerald-900">
          <p className="font-bold">Daily auto-backup is on</p>
          <p className="mt-0.5">A backup is made automatically every day when the app closes. The last 30 daily backups are kept. Once a week, copy a backup to a <b>copy to USB</b> — if the computer hard disk fails, the USB backup will save your data.</p>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-5 mb-6">
        <h2 className="font-bold text-slate-900 mb-2">Email / Cloud Backup</h2>
        <p className="text-sm text-slate-600 mb-3">
          This software works offline, so cloud backup needs internet for a short time.
          In the evening, connect internet, press the button below, and your email app will open.
          Attach the latest backup file from the backup folder and send it to your own email.
          Your backup then stays safe in your email, even if this computer is lost.
          Set your email in Settings → Cloud / Email Backup.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={async () => {
              let email = '';
              try { const r = await window.api.settings.getAll(); if (r.ok) email = r.data.backupEmail || r.data.shopEmail || ''; } catch (_) {}
              window.open(`mailto:${email}?subject=${encodeURIComponent('Malik Yasir Electronics Backup')}&body=${encodeURIComponent('Attach the latest backup file from the backup folder and send this email to yourself.')}`, '_blank');
            }}
            className="px-5 py-3 rounded-2xl bg-sky-100 text-sky-900 border border-sky-300 hover:bg-sky-200 font-bold text-sm"
          >
            Send Backup by Email
          </button>
          <button onClick={() => window.api.backup.openFolder()}
            className="px-5 py-3 rounded-2xl bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200 font-bold text-sm">
            Open Backup Folder
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <button onClick={createNow} disabled={busy} className="flex items-center justify-center gap-2 px-5 py-4 rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold">
          <Save className="w-5 h-5" /> Create Backup Now
        </button>
        <button onClick={copyToUsb} disabled={busy} className="flex items-center justify-center gap-2 px-5 py-4 rounded-2xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold">
          <Usb className="w-5 h-5" /> Copy to USB / Folder
        </button>
        <button onClick={pickRestore} disabled={busy} className="flex items-center justify-center gap-2 px-5 py-4 rounded-2xl bg-white border-2 border-amber-400 hover:bg-amber-50 disabled:opacity-50 text-amber-700 font-bold">
          <RotateCcw className="w-5 h-5" /> Restore Backup
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 className="font-bold text-slate-900">Saved Backups ({data.backups.length})</h2>
          <button onClick={() => window.api.backup.openFolder()} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-semibold text-xs text-slate-700">
            <FolderOpen className="w-3.5 h-3.5" /> Open Folder
          </button>
        </div>
        {loading ? <p className="p-8 text-center text-sm text-slate-400">Loading...</p>
          : data.backups.length === 0 ? <p className="p-8 text-center text-sm text-slate-400">No backups yet. Make the first backup above.</p>
          : (
            <table className="w-full text-sm">
              <thead><tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-5 py-3 font-bold">File</th><th className="px-5 py-3 font-bold">Type</th>
                <th className="px-5 py-3 font-bold text-right">Size</th><th className="px-5 py-3 font-bold text-right">Date / Time</th></tr></thead>
              <tbody>{data.backups.map((b) => (
                <tr key={b.fileName} className="border-t border-slate-100">
                  <td className="px-5 py-3 font-semibold text-slate-800">{b.fileName}</td>
                  <td className="px-5 py-3"><span className={`px-2 py-0.5 rounded-full text-xs font-bold ${b.isAuto ? 'bg-blue-50 text-blue-700' : 'bg-emerald-50 text-emerald-700'}`}>{b.isAuto ? 'Auto (daily)' : 'Manual'}</span></td>
                  <td className="px-5 py-3 text-right text-slate-600">{formatSize(b.sizeBytes)}</td>
                  <td className="px-5 py-3 text-right text-slate-600">{formatDateTime(b.modifiedAt)}</td>
                </tr>))}</tbody>
            </table>
          )}
        <div className="px-5 py-3 bg-slate-50 text-xs text-slate-400 break-all">
          Backups folder: {data.backupsFolder}
        </div>
      </div>

      <Modal isOpen={!!restorePick} onClose={() => setRestorePick(null)} title="Restore Confirm" subtitle={restorePick?.fileName}>
        {restorePick && (
          <div>
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex gap-3 mb-4">
              <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0" />
              <p className="text-sm text-amber-900">
                Restore will take the system back to this backup date. Do not worry —
                before restore, a <b>current data ka safety backup</b> will be made automatically, so you can come back if needed.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-3 mb-5 text-center">
              {[['Items', restorePick.counts.items], ['Customers', restorePick.counts.customers], ['Bills', restorePick.counts.bills]].map(([label, v]) => (
                <div key={label} className="bg-slate-50 rounded-xl py-3">
                  <div className="text-xl font-bold text-slate-900">{v}</div>
                  <div className="text-xs font-bold uppercase tracking-wide text-slate-400">{label} in this backup</div>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setRestorePick(null)} className="px-5 py-2.5 rounded-xl border border-slate-300 font-semibold text-sm">Cancel</button>
              <button onClick={confirmRestore} disabled={busy} className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-bold text-sm">
                {busy ? 'Restoring...' : 'Yes, Restore'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
