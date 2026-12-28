// FIFO stock batches: each stock arrival keeps its own selling rates.
// Rate rule on new stock arrival:
//  - New rates HIGHER than current selling rates -> all remaining old stock
//    also moves to the new rates (everything sells at new rate).
//  - New rates LOWER -> old stock keeps selling at old rates until it
//    finishes, then the new batch starts selling at the new lower rates.
function remainingBatches(db, itemId) {
  return db.prepare(
    `SELECT * FROM stock_batches WHERE item_id = ? AND quantity_remaining > 0 ORDER BY id ASC`
  ).all(itemId).map((r) => ({ ...r }));
}

function ensureBatch(db, item) {
  const batches = remainingBatches(db, item.id);
  if (batches.length === 0 && Number(item.stock_quantity) > 0) {
    db.prepare(
      `INSERT INTO stock_batches (item_id, quantity_remaining, purchase_rate, wholesale_rate, retail_rate, supplier_name, source)
       VALUES (?, ?, ?, ?, ?, 'N/A', 'Opening stock')`
    ).run(item.id, Number(item.stock_quantity), Number(item.purchase_rate) || 0,
      Number(item.wholesale_rate) || 0, Number(item.retail_rate) || 0);
    return remainingBatches(db, item.id);
  }
  return batches;
}

function currentRates(db, item) {
  const batches = ensureBatch(db, item);
  if (batches.length) {
    return {
      wholesaleRate: Number(batches[0].wholesale_rate),
      retailRate: Number(batches[0].retail_rate),
      purchaseRate: Number(batches[0].purchase_rate),
    };
  }
  return {
    wholesaleRate: Number(item.wholesale_rate) || 0,
    retailRate: Number(item.retail_rate) || 0,
    purchaseRate: Number(item.purchase_rate) || 0,
  };
}

// Add a new stock batch applying the rate rule. Returns what happened.
function addBatchWithRateRule(db, item, { quantity, purchaseRate, wholesaleRate, retailRate, supplierName = 'N/A', source = 'Stock entry' }) {
  const batches = ensureBatch(db, item);
  const current = batches.length
    ? { wholesale: Number(batches[0].wholesale_rate), retail: Number(batches[0].retail_rate) }
    : { wholesale: Number(item.wholesale_rate) || 0, retail: Number(item.retail_rate) || 0 };

  const newWholesale = wholesaleRate > 0 ? wholesaleRate : current.wholesale;
  const newRetail = retailRate > 0 ? retailRate : current.retail;
  const ratesProvided = wholesaleRate > 0 || retailRate > 0;
  const higher = ratesProvided && (newRetail > current.retail || newWholesale > current.wholesale);
  const lower = ratesProvided && !higher && (newRetail < current.retail || newWholesale < current.wholesale);

  let action = 'same-rate';
  if (higher) {
    // Old remaining stock also sells at the new higher rates.
    db.prepare(
      `UPDATE stock_batches SET wholesale_rate = ?, retail_rate = ?
       WHERE item_id = ? AND quantity_remaining > 0`
    ).run(newWholesale, newRetail, item.id);
    db.prepare('UPDATE items SET wholesale_rate = ?, retail_rate = ? WHERE id = ?')
      .run(newWholesale, newRetail, item.id);
    action = 'rates-raised-old-stock-updated';
  } else if (lower) {
    // Old batches keep old rates; new batch waits behind them (FIFO).
    action = 'rates-lowered-old-stock-first';
  }

  if (quantity > 0) {
    db.prepare(
      `INSERT INTO stock_batches (item_id, quantity_remaining, purchase_rate, wholesale_rate, retail_rate, supplier_name, source)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(item.id, quantity, purchaseRate || 0, newWholesale, newRetail, supplierName || 'N/A', source);
  }
  return { action, current, newWholesale, newRetail };
}

// Deduct qty FIFO. Returns portions [{qty, rateApplied, purchaseRate}]
function allocateFifo(db, item, qty, billType, customRate) {
  const batches = ensureBatch(db, item);
  const portions = [];
  let left = qty;
  for (const batch of batches) {
    if (left <= 0) break;
    const take = Math.min(left, Number(batch.quantity_remaining));
    if (take <= 0) continue;
    const batchRate = billType === 'WHOLESALE' ? Number(batch.wholesale_rate) : Number(batch.retail_rate);
    portions.push({
      qty: Math.round(take * 1000) / 1000,
      rateApplied: customRate !== null && customRate !== undefined ? customRate : batchRate,
      purchaseRate: Number(batch.purchase_rate) || 0,
    });
    db.prepare('UPDATE stock_batches SET quantity_remaining = ROUND(quantity_remaining - ?, 3) WHERE id = ?')
      .run(take, batch.id);
    left = Math.round((left - take) * 1000) / 1000;
  }
  if (left > 0) {
    // Stock exists on item but not in batches (legacy) — sell at item rate.
    const rate = billType === 'WHOLESALE' ? Number(item.wholesale_rate) : Number(item.retail_rate);
    portions.push({
      qty: left,
      rateApplied: customRate !== null && customRate !== undefined ? customRate : rate,
      purchaseRate: Number(item.purchase_rate) || 0,
    });
  }
  // Keep item selling rates in sync with the batch now at the front.
  const next = remainingBatches(db, item.id);
  if (next.length) {
    db.prepare('UPDATE items SET wholesale_rate = ?, retail_rate = ? WHERE id = ?')
      .run(Number(next[0].wholesale_rate), Number(next[0].retail_rate), item.id);
  }
  return portions;
}

function restoreBatch(db, itemId, qty, rateApplied, billType) {
  if (qty <= 0) return;
  const item = db.prepare('SELECT wholesale_rate, retail_rate, purchase_rate FROM items WHERE id = ?').get(itemId);
  if (!item) return;
  db.prepare(
    `INSERT INTO stock_batches (item_id, quantity_remaining, purchase_rate, wholesale_rate, retail_rate, supplier_name, source)
     VALUES (?, ?, ?, ?, ?, 'N/A', 'Bill cancelled - stock returned')`
  ).run(itemId, qty, Number(item.purchase_rate) || 0,
    billType === 'WHOLESALE' ? rateApplied : Number(item.wholesale_rate) || 0,
    billType === 'RETAIL' ? rateApplied : Number(item.retail_rate) || 0);
}

module.exports = { remainingBatches, ensureBatch, currentRates, addBatchWithRateRule, allocateFifo, restoreBatch };
