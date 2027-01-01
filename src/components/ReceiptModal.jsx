import React, { useState } from 'react';
import { Printer, X, CheckCircle2, Ban, MessageCircle, RotateCcw, Scissors } from 'lucide-react';
import { ReturnModal } from './ExtrasSections';
import { formatRs, formatQty, formatDateTime } from '../utils/format';

const PAPER_LABELS = { '58MM': '58mm', '80MM': '80mm', A5: 'A5', A4: 'A4' };
const PAPER_WIDTHS = { '58MM': 'w-[240px]', '80MM': 'w-[302px]', A5: 'w-[420px]', A4: 'w-[520px]' };

function specLine(item) {
  return [item.category_snapshot, item.company_snapshot, item.size_snapshot, item.quality_snapshot]
    .map((v) => String(v ?? '').trim())
    .filter((v) => v && v.toUpperCase() !== 'N/A')
    .join(' • ');
}

export default function ReceiptModal({ bill, role, onClose, onShowToast }) {
  const [printing, setPrinting] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);

  if (!bill) return null;

  const isCredit = bill.payment_type === 'UDHAAR';
  const isCancelled = bill.status === 'CANCELLED';
  const shop = bill.shop || {};
  const paperSize = PAPER_LABELS[shop.paperSize] ? shop.paperSize : '80MM';
  const perPiece = shop.itemsPerPiece === undefined ? 10 : Number(shop.itemsPerPiece);
  const items = bill.items || [];
  const chunks = [];
  if (!perPiece || perPiece <= 0 || items.length <= perPiece) chunks.push(items);
  else for (let i = 0; i < items.length; i += perPiece) chunks.push(items.slice(i, i + perPiece));
  const totalParts = chunks.length;
  const totalQty = items.reduce((a, i) => a + (Number(i.quantity) || 0), 0);
  const ledgerAdded = Math.round(((Number(bill.grand_total) || 0) - (Number(bill.amount_received) || 0)) * 100) / 100;
  const change = Math.round(((Number(bill.amount_received) || 0) - (Number(bill.grand_total) || 0)) * 100) / 100;
  const receivedShown = Math.min(Number(bill.amount_received) || 0, Number(bill.grand_total) || 0);

  const handlePrint = async () => {
    setPrinting(true);
    try {
      const res = await window.api.print.thermalBill(bill.id);
      if (!res.ok) {
        onShowToast({ type: 'error', message: res.error || 'Could not print bill.' });
        return;
      }
      onShowToast({
        type: 'success',
        message: totalParts > 1
          ? `Sent ${bill.bill_number} to printer in ${totalParts} pieces.`
          : `Sent ${bill.bill_number} to printer.`,
      });
    } finally {
      setPrinting(false);
    }
  };

  const whatsApp = () => {
    const digits = String(bill.customer_phone).replace(/\D/g, '').replace(/^0/, '92');
    const lines = items.map((it) => {
      const spec = specLine(it);
      return `${formatQty(it.quantity)} x ${it.item_name_snapshot}${spec ? ` (${spec})` : ''} @ ${formatRs(it.rate_applied)} = ${formatRs(it.line_total)}`;
    }).join('\n');
    const parts = [
      `*${shop.shopName || 'Malik Yasir Electronics & Electric Store'}*`,
      `Invoice ${bill.bill_number} (${bill.bill_type === 'WHOLESALE' ? 'Wholesale' : 'Retail'})`,
      lines,
      `${items.length} Items, Total Qty: ${formatQty(totalQty)}`,
      `Bill Total: ${formatRs(bill.subtotal)}`,
    ];
    if (Number(bill.discount) > 0) parts.push(`Discount: -${formatRs(bill.discount)}`);
    parts.push(`Received: ${formatRs(receivedShown)}`);
    parts.push(`*Last Total: ${formatRs(bill.grand_total)}*`);
    if (isCredit && ledgerAdded > 0) {
      parts.push(`Added to the ledger of ${bill.customer_name || 'Customer'}: ${formatRs(ledgerAdded)}`);
    }
    parts.push('Thank you for shopping with us!');
    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(parts.join('\n'))}`, '_blank');
  };

  const itemsTable = (chunk) => (
    <table className="w-full border-collapse">
      <thead>
        <tr className="font-bold text-[10.5px]">
          <th className="text-right py-1 pr-1 w-[12%]">Qty</th>
          <th className="text-left py-1 px-1 w-[46%]">Item</th>
          <th className="text-right py-1 px-1 w-[19%]">Price</th>
          <th className="text-right py-1 pl-1 w-[23%]">Amount</th>
        </tr>
      </thead>
      <tbody>
        {chunk.map((item, idx) => {
          const spec = specLine(item);
          return (
            <React.Fragment key={item.id || idx}>
              <tr>
                <td className="text-right align-top py-1 pr-1 font-bold">{formatQty(item.quantity)}</td>
                <td className="align-top py-1 px-1">
                  <span className="font-semibold">{item.item_name_snapshot}</span>
                  {spec && <div className="text-[9px] text-slate-600">{spec}</div>}
                </td>
                <td className="text-right align-top py-1 px-1">{formatRs(item.rate_applied).replace('Rs. ', '')}</td>
                <td className="text-right align-top py-1 pl-1 font-bold">{formatRs(item.line_total).replace('Rs. ', '')}</td>
              </tr>
              <tr><td colSpan={4} className="border-t border-dotted border-slate-500" /></tr>
            </React.Fragment>
          );
        })}
      </tbody>
    </table>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[2px] p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <div className="flex items-center gap-2">
            {isCancelled ? <Ban className="w-5 h-5 text-red-600" /> : <CheckCircle2 className="w-5 h-5 text-emerald-600" />}
            <span className="font-bold text-slate-900">
              Bill Preview ({PAPER_LABELS[paperSize]}) — {bill.bill_number}
              {totalParts > 1 && ` • ${totalParts} pieces`}
            </span>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100" aria-label="Close preview">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto bg-slate-100 flex flex-col items-center gap-3">
          {chunks.map((chunk, idx) => {
            const part = idx + 1;
            const isFirst = part === 1;
            const isLast = part === totalParts;
            const pieceSubtotal = Math.round(chunk.reduce((a, i) => a + (Number(i.line_total) || 0), 0) * 100) / 100;
            return (
              <React.Fragment key={part}>
                {idx > 0 && (
                  <div className="flex items-center gap-2 text-slate-400 text-[11px] font-bold">
                    <Scissors className="w-3.5 h-3.5" /> printer cuts here
                  </div>
                )}
                <div className={`receipt-paper ${PAPER_WIDTHS[paperSize]} max-w-full bg-white shadow-md border border-slate-200 p-4 text-slate-900 text-[11px] leading-snug font-sans`}>
                  {isFirst ? (
                    <>
                      <div className="text-center">
                        <div className="text-[17px] font-extrabold leading-tight">{shop.shopName || 'Malik Yasir Electronics & Electric Store'}</div>
                        {shop.shopAddress && <div className="text-[10.5px] text-slate-700 mt-0.5">{shop.shopAddress}</div>}
                        {(shop.shopPhones?.length ? shop.shopPhones : [shop.shopPhone]).filter(Boolean).length > 0 && (
                          <div className="text-[10.5px] text-slate-700">
                            Phone: {(shop.shopPhones?.length ? shop.shopPhones : [shop.shopPhone]).filter(Boolean).join('  |  ')}
                          </div>
                        )}
                        {(shop.shopEmails?.length ? shop.shopEmails : [shop.shopEmail]).filter(Boolean).length > 0 && (
                          <div className="text-[10px] text-slate-700">
                            {(shop.shopEmails?.length ? shop.shopEmails : [shop.shopEmail]).filter(Boolean).join('  |  ')}
                          </div>
                        )}
                      </div>
                      <div className="border-t-2 border-slate-900 my-2" />
                      <div className="flex justify-between text-[10.5px]">
                        <span className="font-bold">Invoice: {bill.bill_number}</span>
                        <span>{formatDateTime(bill.created_at)}</span>
                      </div>
                      <div className="flex justify-between text-[10.5px]">
                        <span>{bill.bill_type === 'WHOLESALE' ? 'Wholesale' : 'Retail'} • {isCredit ? 'Credit (Ledger)' : 'Cash'}</span>
                        <span className="font-semibold">{bill.customer_name || 'Walk-in Customer'}</span>
                      </div>
                    </>
                  ) : (
                    <div className="text-center font-bold">Invoice: {bill.bill_number}</div>
                  )}
                  {totalParts > 1 && (
                    <div className="text-center font-extrabold my-1">
                      Part {part} of {totalParts}{isLast ? '' : ' - Continued'}
                    </div>
                  )}
                  {isCancelled && (
                    <div className="border-2 border-slate-900 text-center font-extrabold py-1 my-2 tracking-widest">CANCELLED</div>
                  )}
                  <div className="border-t border-dotted border-slate-500 my-1.5" />
                  {itemsTable(chunk)}

                  {!isLast && (
                    <>
                      <div className="flex justify-between font-bold mt-1">
                        <span>Piece Subtotal</span><span>{formatRs(pieceSubtotal)}</span>
                      </div>
                      <div className="text-center text-[10px] mt-1">Continued on next piece...</div>
                    </>
                  )}

                  {isLast && (
                    <>
                      <div className="flex justify-between gap-3 mt-1">
                        <div className="text-[10.5px]">
                          {items.length} Items<br />Total Qty: {formatQty(totalQty)}
                        </div>
                        <div className="w-[58%] space-y-0.5">
                          {totalParts > 1 && (
                            <div className="flex justify-between"><span>Piece Subtotal</span><span>{formatRs(pieceSubtotal)}</span></div>
                          )}
                          <div className="flex justify-between"><span>Bill Total</span><span>{formatRs(bill.subtotal)}</span></div>
                          {Number(bill.discount) > 0 && (
                            <div className="flex justify-between"><span>Discount</span><span>-{formatRs(bill.discount)}</span></div>
                          )}
                          <div className="flex justify-between">
                            <span>Received{bill.received_method === 'BANK' ? ' (Bank)' : ''}</span>
                            <span>{formatRs(receivedShown)}</span>
                          </div>
                          <div className="flex justify-between text-[15px] font-black border-y-2 border-double border-slate-900 py-1">
                            <span>Last Total</span><span>{formatRs(bill.grand_total)}</span>
                          </div>
                          {change > 0 && (
                            <div className="flex justify-between"><span>Change Returned</span><span>{formatRs(change)}</span></div>
                          )}
                        </div>
                      </div>
                      {isCredit && ledgerAdded > 0 && (
                        <>
                          <div className="border-t border-dotted border-slate-500 my-2" />
                          <div className="font-bold">
                            Added to the ledger of {bill.customer_name || 'Customer'}: {formatRs(ledgerAdded)}
                          </div>
                        </>
                      )}
                      {shop.billFooter && (
                        <>
                          <div className="border-t border-dotted border-slate-500 my-2" />
                          <div className="text-center text-[10px]">{shop.billFooter}</div>
                        </>
                      )}
                      <div className="text-center text-[10px] mt-1">Thank you for shopping with us.</div>
                    </>
                  )}
                </div>
              </React.Fragment>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-200 bg-white rounded-b-2xl">
          {!isCancelled && (
            <button type="button" onClick={() => setReturnOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 font-bold text-sm">
              <RotateCcw className="w-4 h-4" /> Return Items
            </button>
          )}
          {bill.customer_phone && (
            <button type="button" onClick={whatsApp}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border border-emerald-300 font-bold text-sm">
              <MessageCircle className="w-4 h-4" /> WhatsApp Bill
            </button>
          )}
          <button type="button" onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm">
            Close
          </button>
          <button type="button" onClick={handlePrint} disabled={printing}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow disabled:opacity-60">
            <Printer className="w-4 h-4" />
            {printing ? 'Printing...' : totalParts > 1 ? `Print ${totalParts} Pieces` : 'Print Bill'}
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
