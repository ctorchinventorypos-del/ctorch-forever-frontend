// ============================================================
//  EditPaymentModal — fix how an existing sale was paid.
//  Use when a salesperson recorded the whole amount under one
//  method but the customer actually paid with more than one
//  (e.g. part cash + part transfer). This ONLY changes the
//  payment breakdown — it does not touch the total, the amount
//  paid, the stock, or the customer's balance. The split must
//  add up to the amount already paid on the sale.
//  Gated by the `sale.edit_payment` permission at the call site.
// ============================================================
import { useState, useEffect } from 'react';
import Modal from '../../components/Modal';
import Spinner from '../../components/Spinner';
import { api } from '../../api/client';
import { naira } from '../../utils/format';
import SplitPayment, { emptyPayment, paymentBody, PAY_METHOD_OPTIONS } from '../../components/SplitPayment';

export default function EditPaymentModal({ sale, onClose, onSaved }) {
  const [loading, setLoading] = useState(true);
  const [paid, setPaid] = useState(0);
  const [pay, setPay] = useState(emptyPayment());
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  // Load the sale so we know the exact amount paid and the current breakdown.
  useEffect(() => {
    let alive = true;
    api(`/sales/${sale.id}`).then((s) => {
      if (!alive) return;
      const amt = Number(s.amount_paid) || 0;
      setPaid(amt);
      // Pre-fill from whatever is already stored.
      let splits = s.payment_splits;
      if (typeof splits === 'string') { try { splits = JSON.parse(splits); } catch { splits = null; } }
      if (Array.isArray(splits) && splits.length > 1) {
        setPay({ mode: 'split', method: s.payment_method || 'cash', splits: splits.map((r) => ({ method: r.method, amount: String(r.amount) })) });
      } else {
        setPay({ mode: 'single', method: s.payment_method || 'cash', splits: [] });
      }
    }).catch((e) => setErr(e.message || 'Could not load this sale.')).finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [sale.id]);

  async function save() {
    setErr('');
    // When splitting, the lines must add up to the amount paid.
    if (pay.mode === 'split') {
      const sum = (pay.splits || []).reduce((s, r) => s + (Number(r.amount) || 0), 0);
      if (Math.abs(sum - paid) > 0.01) {
        setErr(`The payment lines add up to ${naira(sum)} but the amount paid on this sale is ${naira(paid)}.`);
        return;
      }
      if ((pay.splits || []).length < 2) { setErr('Add at least two methods, or switch off splitting.'); return; }
    }
    setSaving(true);
    try {
      await api(`/sales/${sale.id}/payment`, { method: 'PATCH', body: paymentBody(pay) });
      onSaved && onSaved();
      onClose();
    } catch (e) {
      setErr(e.message || 'Could not update the payment.');
      setSaving(false);
    }
  }

  const methodLabel = (k) => (PAY_METHOD_OPTIONS.find((m) => m.key === k) || {}).label || k;

  return (
    <Modal
      title={`Edit payment — ${sale.invoice_number || 'sale'}`}
      onClose={onClose}
      footer={<>
        <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
        <button className="btn btn-primary" onClick={save} disabled={saving || loading}>{saving ? 'Saving…' : 'Save payment'}</button>
      </>}
    >
      {loading ? <Spinner /> : (
        <div>
          <p className="hint" style={{ marginTop: 0 }}>
            Amount paid on this sale: <strong>{naira(paid)}</strong>. Set how it was actually paid.
            This does not change the total or the customer's balance — only the method breakdown.
          </p>
          <SplitPayment amountDue={paid} value={pay} onChange={setPay} />
          {err && <div className="banner-error" style={{ marginTop: 10 }}>{err}</div>}
        </div>
      )}
    </Modal>
  );
}
