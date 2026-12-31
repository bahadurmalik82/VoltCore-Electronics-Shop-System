import React, { useState } from 'react';
import { Printer, X, CheckCircle2, Ban, MessageCircle, RotateCcw } from 'lucide-react';
import { ReturnModal } from './ExtrasSections';
import { formatRs, formatQty, formatDateTime } from '../utils/format';
import { logo } from '../assets/logo.js';

export default function ReceiptModal({ bill, role, onClose, onShowToast }) {
  const [printing, setPrinting] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);

  if (!bill) return null;

  const isUdhaar = bill.payment_type === 'UDHAAR';
  const isCancelled = bill.status === 'CANCELLED';

  const handlePrint = async () => {
    setPrinting(true);
    try {
      const res = await window.api.print.thermalBill(bill.id);
      if (!res.ok) {
        onShowToast({ type: 'error', message: res.error || 'Could not print receipt.' });
        return;
      }
      if (res.data?.success) {
        onShowToast({ type: 'success', message: `Sent ${bill.bill_number} to printer.` });
      }
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[2px] p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md flex flex-col max-h-[92vh]">
        {/* Modal Top Bar */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <div className="flex items-center gap-2">
            {isCancelled ? (
              <Ban className="w-5 h-5 text-red-600" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            )}
            <span className="font-bold text-slate-900">80mm Bill Preview — {bill.bill_number}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
            aria-label="Close preview"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 80mm Paper Preview */}
        <div className="p-5 overflow-y-auto bg-slate-100 flex justify-center">
          <div className="receipt-paper w-[302px] bg-white shadow-md border border-slate-200 p-4 text-slate-900 text-[11px] leading-snug font-sans">
            <div className="text-center">
              <div className="flex items-center gap-2 text-left">
                {bill.shop?.receiptShowLogo !== false && (
                  <img src={logo} alt="M. Yasir Electronics" className="w-[72px] h-auto shrink-0" />
                )}
                <div className="text-[13px] font-extrabold uppercase tracking-wide leading-tight">
                  {bill.shop?.shopName || 'Shop Name'}
                </div>
              </div>
              {bill.shop?.shopAddress && (
                <div className="text-[10.5px] text-slate-700 mt-0.5">{bill.shop.shopAddress}</div>
              )}
              {(bill.shop?.shopPhones?.length ? bill.shop.shopPhones : [bill.shop?.shopPhone]).filter(Boolean).map((ph) => (
                <div key={ph} className="text-[10.5px] text-slate-700">Tel: {ph}</div>
              ))}
              {bill.shop?.shopEmail && (
                <div className="text-[10.5px] text-slate-700">Email: {bill.shop.shopEmail}</div>
              )}
              <div className="inline-block border-2 border-slate-900 px-3 py-0.5 text-xs font-extrabold tracking-widest mt-2">
                {bill.bill_type} BILL
              </div>
            </div>

            {isCancelled && (
              <div className="border-2 border-red-600 text-red-700 text-center font-extrabold py-1 my-2 text-xs">
                *** CANCELLED BILL ***
              </div>
            )}

            <div className="border-t border-dashed border-slate-400 my-2.5" />

            <div className="space-y-0.5 text-[10.5px]">
              <div className="flex justify-between">
                <span className="font-bold">Bill #: {bill.bill_number}</span>
                <span className="font-bold">{bill.payment_type}</span>
              </div>
              <div className="flex justify-between text-slate-700">
                <span>{formatDateTime(bill.created_at)}</span>
                <span>By: {bill.created_by_role}</span>
              </div>
              {bill.customer_name && (
                <div className="pt-0.5">
                  Customer: <strong>{bill.customer_name}</strong>
                  {bill.customer_phone ? ` (${bill.customer_phone})` : ''}
                </div>
              )}
            </div>

            <div className="border-t border-dashed border-slate-400 my-2.5" />

            <div className="flex justify-between font-bold border-b border-slate-800 pb-1 text-[10.5px]">
              <span>Item / Qty × Rate</span>
              <span>Amount</span>
            </div>

            <div className="divide-y divide-dotted divide-slate-300">
              {bill.items?.map((item, idx) => {
                const specs = [item.company_snapshot, item.size_snapshot, item.quality_snapshot]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <div key={item.id || idx} className="py-1.5">
                    <div className="font-semibold">
                      {idx + 1}. {item.item_name_snapshot}
                    </div>
                    {specs && <div className="text-[9.5px] text-slate-600">{specs}</div>}
                    <div className="flex justify-between mt-0.5 text-[10.5px]">
                      <span>
                        {formatQty(item.quantity)} × {formatRs(item.rate_applied)}
                      </span>
                      <span className="font-bold">{formatRs(item.line_total)}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="border-t border-dashed border-slate-400 my-2.5" />

            <div className="space-y-1">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatRs(bill.subtotal)}</span>
              </div>
              {Number(bill.discount) > 0 && (
                <div className="flex justify-between">
                  <span>Discount</span>
                  <span>-{formatRs(bill.discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-extrabold border-y-2 border-slate-900 py-1 my-1">
                <span>GRAND TOTAL</span>
                <span>{formatRs(bill.grand_total)}</span>
              </div>
              <div className="flex justify-between">
                <span>Amount Received</span>
                <span className="font-bold">{formatRs(bill.amount_received)}</span>
              </div>
              <div className="flex justify-between">
                <span>{isUdhaar ? 'Credit Added (Balance)' : 'Change Returned'}</span>
                <span className="font-bold">{formatRs(bill.change_or_balance)}</span>
              </div>
            </div>

            <div className="border-t border-dashed border-slate-400 my-2.5" />

            <div className="text-center font-semibold text-[10.5px]">
              {bill.shop?.billFooter || 'Thank you for shopping with us!'}
            </div>
          </div>
        </div>

        {/* Footer Buttons */}
        <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 bg-white rounded-b-2xl">
          {!isCancelled && (
            <button type="button" onClick={() => setReturnOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 font-bold text-sm transition">
              <RotateCcw className="w-4 h-4" /> Return Items
            </button>
          )}
          {bill.customer_phone && (
            <button type="button"
              onClick={() => {
                const digits = String(bill.customer_phone).replace(/\D/g, '').replace(/^0/, '92');
                const lines = (bill.items || []).map((it, i) => `${i + 1}. ${it.item_name_snapshot} x ${it.quantity} = ${formatRs(it.line_total)}`).join('\n');
                const msg = `*${bill.shop?.shopName || 'Malik Yasir Electronics'}*\nBill ${bill.bill_number} (${bill.bill_type})\n${lines}\n*Total: ${formatRs(bill.grand_total)}*\nReceived: ${formatRs(bill.amount_received)}\nThank you for shopping with us!`;
                window.open(`https://wa.me/${digits}?text=${encodeURIComponent(msg)}`, '_blank');
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border border-emerald-300 font-bold text-sm transition">
              <MessageCircle className="w-4 h-4" /> WhatsApp Bill
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm transition"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handlePrint}
            disabled={printing}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow transition disabled:opacity-60"
          >
            <Printer className="w-4 h-4" />
            {printing ? 'Printing...' : 'Print 80mm Bill'}
          </button>
        </div>
      </div>
      {returnOpen && (
        <ReturnModal bill={bill} role={role}
          toast={(type, message) => onShowToast?.({ type, message })}
          onClose={() => setReturnOpen(false)} onDone={() => {}} />
      )}
    </div>
  );
}
