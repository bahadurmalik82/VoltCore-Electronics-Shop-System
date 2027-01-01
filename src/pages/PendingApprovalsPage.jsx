import React, { useCallback, useEffect, useState } from 'react';
import {
  ClipboardCheck, CheckCircle2, XCircle, Clock, Printer, KeyRound, RefreshCw,
} from 'lucide-react';
import Modal from '../components/Modal';
import OwnerPinModal from '../components/OwnerPinModal';
import { formatRs, formatDateTime } from '../utils/format';

const STATUS_STYLES = {
  PENDING: 'bg-amber-100 text-amber-800 border-amber-200',
  APPROVED: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  REJECTED: 'bg-red-100 text-red-800 border-red-200',
};

export default function PendingApprovalsPage({ role, onShowToast }) {
  const isOwner = role === 'OWNER';
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState({ count: 0, cashIn: 0, cashOut: 0, netCash: 0 });
  const [filter, setFilter] = useState('PENDING');
  const [selected, setSelected] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pinAction, setPinAction] = useState(null); // {kind:'approve'|'reject', all:boolean}
  const [rejectReason, setRejectReason] = useState('');
  const [code, setCode] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const [listRes, sumRes] = await Promise.all([
      window.api.pending.list({ status: filter }),
      window.api.pending.summary(),
    ]);
    setLoading(false);
    if (listRes.ok) setRows(listRes.data || []);
    else onShowToast?.({ type: 'error', message: listRes.error || 'Could not load pending requests.' });
    if (sumRes.ok) setSummary(sumRes.data);
    setSelected(new Set());
  }, [filter, onShowToast]);

  useEffect(() => { load(); }, [load]);

  const pendingRows = rows.filter((r) => r.status === 'PENDING');
  const toggle = (id) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const toggleAll = () => setSelected((prev) => (
    prev.size === pendingRows.length ? new Set() : new Set(pendingRows.map((r) => r.id))
  ));

  const doApprove = async (ownerPin) => {
    const all = pinAction?.all;
    setBusy(true);
    const res = await window.api.pending.approve({
      ids: all ? [] : [...selected], all: !!all, ownerPin,
    });
    setBusy(false);
    setPinAction(null);
    if (res.ok) {
      onShowToast?.({ type: 'success', message: `${res.data.approved} request(s) approved and applied.` });
      load();
    } else {
      onShowToast?.({ type: 'error', message: res.error || 'Approval failed.' });
    }
  };

  const doReject = async (ownerPin) => {
    setBusy(true);
    const res = await window.api.pending.reject({
      ids: [...selected], all: false, reason: rejectReason, ownerPin,
    });
    setBusy(false);
    setPinAction(null);
    setRejectReason('');
    if (res.ok) {
      onShowToast?.({ type: 'success', message: `${res.data.rejected} request(s) rejected. Nothing was applied.` });
      load();
    } else {
      onShowToast?.({ type: 'error', message: res.error || 'Reject failed.' });
    }
  };

  const approveWithCode = async (all) => {
    if (!/^\d{6}$/.test(code.trim())) {
      onShowToast?.({ type: 'error', message: 'Enter the 6-digit code given by the Owner.' });
      return;
    }
    if (!all && selected.size === 0) {
      onShowToast?.({ type: 'error', message: 'Select at least one request, or use Approve All.' });
      return;
    }
    setBusy(true);
    const res = await window.api.pending.approve({
      ids: all ? [] : [...selected], all, totpCode: code.trim(),
    });
    setBusy(false);
    if (res.ok) {
      setCode('');
      onShowToast?.({ type: 'success', message: `${res.data.approved} request(s) approved with the Owner code.` });
      load();
    } else {
      onShowToast?.({ type: 'error', message: res.error || 'Approval failed.' });
    }
  };

  const printReceipt = async (row) => {
    const res = await window.api.print.pendingReceipt(row.id);
    if (res.ok) onShowToast?.({ type: 'success', message: `Pending receipt ${row.reference} sent to printer.` });
    else onShowToast?.({ type: 'error', message: res.error || 'Printing failed.' });
  };

  return (
    <div className="p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2.5">
            <ClipboardCheck className="w-7 h-7 text-amber-600" /> Pending Approvals
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {isOwner
              ? 'Salesman entries wait here. Nothing changes in stock, ledger or cash until you approve.'
              : 'Your entries wait here for Owner approval. Nothing is applied until the Owner approves.'}
          </p>
        </div>
        <button type="button" onClick={load} className="px-4 py-2.5 rounded-xl bg-white border border-slate-300 font-bold text-sm flex items-center gap-2 hover:bg-slate-50">
          <RefreshCw className="w-4 h-4" /> Refresh
        </button>
      </div>

      {isOwner && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white premium-card p-4 shadow-sm">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wide">Waiting</div>
            <div className="text-2xl font-black text-slate-900 mt-1">{summary.count}</div>
          </div>
          <div className="bg-white premium-card p-4 shadow-sm">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wide">Pending Cash Received</div>
            <div className="text-2xl font-black text-emerald-600 mt-1">{formatRs(summary.cashIn)}</div>
          </div>
          <div className="bg-white premium-card p-4 shadow-sm">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wide">Pending Cash Paid Out</div>
            <div className="text-2xl font-black text-red-600 mt-1">{formatRs(summary.cashOut)}</div>
          </div>
          <div className="bg-white premium-card p-4 shadow-sm">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wide">Pending Net Cash</div>
            <div className="text-2xl font-black text-slate-900 mt-1">{formatRs(summary.netCash)}</div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {['PENDING', 'APPROVED', 'REJECTED', 'ALL'].map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`px-4 py-2 rounded-xl text-sm font-bold ${filter === f ? 'bg-[#e8dcc3] text-[#3a2f1a] shadow' : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-50'}`}
          >
            {f === 'ALL' ? 'All History' : f.charAt(0) + f.slice(1).toLowerCase()}
          </button>
        ))}
        {pendingRows.length > 0 && (
          <button type="button" onClick={toggleAll} className="px-4 py-2 rounded-xl text-sm font-bold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50">
            {selected.size === pendingRows.length ? 'Clear Selection' : 'Select All Waiting'}
          </button>
        )}
      </div>

      {isOwner && pendingRows.length > 0 && (
        <div className="bg-white premium-card p-4 shadow-sm flex flex-wrap items-center gap-3">
          <span className="text-sm font-bold text-slate-700">{selected.size} selected</span>
          <button
            type="button"
            disabled={busy || selected.size === 0}
            onClick={() => setPinAction({ kind: 'approve', all: false })}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-bold text-sm flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4" /> Approve Selected
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setPinAction({ kind: 'approve', all: true })}
            className="px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white font-bold text-sm"
          >
            Approve All ({summary.count})
          </button>
          <button
            type="button"
            disabled={busy || selected.size === 0}
            onClick={() => setPinAction({ kind: 'reject', all: false })}
            className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white font-bold text-sm flex items-center gap-2"
          >
            <XCircle className="w-4 h-4" /> Reject Selected
          </button>
          <span className="text-xs text-slate-500">One Owner PIN entry approves the whole selection.</span>
        </div>
      )}

      {!isOwner && pendingRows.length > 0 && (
        <div className="bg-white premium-card p-4 shadow-sm space-y-3">
          <div className="flex items-center gap-2 font-bold text-slate-800">
            <KeyRound className="w-5 h-5 text-amber-600" /> Approve with Owner Code
          </div>
          <p className="text-sm text-slate-600">
            If the Owner is not in the shop, ask the Owner on call or WhatsApp for the
            6-digit approval code, then enter it here. Each code works only once.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="6-digit code"
              inputMode="numeric"
              className="w-56 text-center text-xl tracking-[0.2em] font-black px-4 py-3 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <button
              type="button"
              disabled={busy || selected.size === 0}
              onClick={() => approveWithCode(false)}
              className="px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-bold text-sm"
            >
              Approve Selected ({selected.size})
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => approveWithCode(true)}
              className="px-4 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white font-bold text-sm"
            >
              Approve All Waiting
            </button>
          </div>
        </div>
      )}

      <div className="bg-white premium-card shadow-sm overflow-hidden">
        {loading ? (
          <p className="p-6 text-sm text-slate-500">Loading...</p>
        ) : rows.length === 0 ? (
          <p className="p-6 text-sm text-slate-500 flex items-center gap-2">
            <Clock className="w-4 h-4" />
            {filter === 'PENDING' ? 'No requests are waiting for approval.' : 'No records in this list.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {rows.map((row) => (
              <div key={row.id} className="p-4 flex items-start gap-3 hover:bg-slate-50">
                {row.status === 'PENDING' ? (
                  <input
                    type="checkbox"
                    checked={selected.has(row.id)}
                    onChange={() => toggle(row.id)}
                    className="mt-1.5 w-5 h-5 accent-emerald-600 shrink-0"
                  />
                ) : <span className="w-5 shrink-0" />}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-black text-slate-900">{row.typeLabel}</span>
                    <span className="text-xs font-bold text-slate-400">{row.reference}</span>
                    <span className={`text-[11px] font-black px-2 py-0.5 rounded-full border ${STATUS_STYLES[row.status]}`}>
                      {row.status}
                    </span>
                    {row.amount > 0 && <span className="text-sm font-black text-slate-700">{formatRs(row.amount)}</span>}
                  </div>
                  <p className="text-sm text-slate-700 mt-0.5">{row.summary}</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Sent by {row.createdByRole === 'SALESMAN' ? 'Salesman' : 'Owner'} • {formatDateTime(row.createdAt)}
                    {row.decidedAt && ` • Decided ${formatDateTime(row.decidedAt)}`}
                    {row.decisionReason && ` • Reason: ${row.decisionReason}`}
                  </p>
                </div>
                {row.type === 'CUSTOMER_PAYMENT' && row.status === 'PENDING' && (
                  <button
                    type="button"
                    onClick={() => printReceipt(row)}
                    className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-1.5 shrink-0"
                  >
                    <Printer className="w-3.5 h-3.5" /> Receipt
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {pinAction?.kind === 'reject' ? (
        <Modal isOpen onClose={() => setPinAction(null)} title="Reject Selected Requests" maxWidth="max-w-md">
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              {selected.size} request(s) will be rejected. Nothing will be applied to
              stock, ledger or cash. The record stays in history.
            </p>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1.5">Reason (optional)</label>
              <input
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Wrong amount, enter again"
                className="w-full px-4 py-3 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
            <RejectPinConfirm busy={busy} onConfirm={doReject} onCancel={() => setPinAction(null)} />
          </div>
        </Modal>
      ) : (
        <OwnerPinModal
          isOpen={!!pinAction}
          title={pinAction?.all ? 'Approve All Requests' : 'Approve Selected Requests'}
          message="Enter the Owner PIN once to approve."
          busy={busy}
          onClose={() => setPinAction(null)}
          onConfirm={doApprove}
        />
      )}
    </div>
  );
}

function RejectPinConfirm({ busy, onConfirm, onCancel }) {
  const [pin, setPin] = useState('');
  return (
    <div>
      <label className="block text-sm font-bold text-slate-700 mb-1.5">Owner PIN</label>
      <input
        type="password"
        inputMode="numeric"
        maxLength={6}
        value={pin}
        onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
        placeholder="Owner PIN"
        className="w-full text-center text-2xl tracking-[0.5em] font-bold px-4 py-3 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
      />
      <div className="flex gap-3 mt-4">
        <button type="button" onClick={onCancel} className="flex-1 px-4 py-3 rounded-xl border border-slate-300 font-bold text-sm">Cancel</button>
        <button
          type="button"
          disabled={busy || pin.length < 4}
          onClick={() => onConfirm(pin)}
          className="flex-1 px-4 py-3 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white font-bold text-sm"
        >
          {busy ? 'Working...' : 'Reject'}
        </button>
      </div>
    </div>
  );
}
