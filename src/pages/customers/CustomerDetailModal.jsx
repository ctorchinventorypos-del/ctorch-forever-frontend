// ============================================================
//  Customer detail: balance, sales history, payment history,
//  and buttons to record a payment or a return.
// ============================================================
import { useState, useEffect, useCallback } from 'react';
import Modal from '../../components/Modal';
import Spinner from '../../components/Spinner';
import { api } from '../../api/client';
import { naira } from '../../utils/format';
import RecordPaymentModal from './RecordPaymentModal';
import RecordReturnModal from './RecordReturnModal';
import ReturnFromHistoryModal from './ReturnFromHistoryModal';
import { useAuth } from '../../context/AuthContext';
import { usePerms } from '../../context/PermissionsContext';

export default function CustomerDetailModal({ customerId, onClose, onChanged }) {
  const { isAdmin } = useAuth();
  const { can } = usePerms();
  const [returning, setReturning] = useState(false);
  const [data, setData] = useState(null);
  const [sub, setSub] = useState(null); // 'payment' | 'return'
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', address: '' });
  const [savingDetails, setSavingDetails] = useState(false);
  const [detailsErr, setDetailsErr] = useState('');

  const load = useCallback(() => {
    api(`/customers/${customerId}`).then(setData).catch(() => {});
  }, [customerId]);

  useEffect(() => { load(); }, [load]);

  const fmtDate = (d) => new Date(d).toLocaleDateString('en-NG', { day: '2-digit', month: 'short', year: 'numeric' });

  async function editBalance() {
    const current = Number(data.balance_owed);
    const input = window.prompt(
      `Set the amount ${data.name} owes.\n\nUse a negative number if they are in credit / overpaid (e.g. -200000 means you owe them 200,000).\n\nThis directly overwrites the balance (admin action, recorded in the audit log). Current: ${current}`,
      String(current)
    );
    if (input === null) return;
    const val = Number(input);
    if (isNaN(val)) { window.alert('Enter a valid amount.'); return; }
    try {
      await api(`/customers/${customerId}/balance`, { method: 'PATCH', body: { balance_owed: val } });
      load();
      if (onChanged) onChanged();
    } catch (err) {
      window.alert(err.message);
    }
  }

  async function recalcBalance() {
    if (!window.confirm(
      `Recalculate ${data.name}'s balance from their full sales, payments and returns history?\n\n` +
      `This fixes a swallowed overpayment (shows credit as a negative balance). ` +
      `It overwrites the current balance, including any manual edit. Store credit is not touched.`
    )) return;
    try {
      const r = await api(`/customers/${customerId}/recalc`, { method: 'POST', body: {} });
      window.alert(`Balance corrected.\n\nBefore: ${r.previous}\nAfter: ${r.new_balance}`);
      load();
      if (onChanged) onChanged();
    } catch (err) {
      window.alert(err.message);
    }
  }

  function openEdit() {
    setForm({ name: data.name || '', phone: data.phone || '', address: data.address || '' });
    setDetailsErr('');
    setEditing(true);
  }

  async function saveDetails() {
    const name = form.name.trim();
    if ((name.match(/[A-Za-z]/g) || []).length < 4) {
      setDetailsErr('Enter a proper name with at least 4 letters.');
      return;
    }
    setSavingDetails(true); setDetailsErr('');
    try {
      await api(`/customers/${customerId}`, { method: 'PUT', body: { name, phone: form.phone.trim() || null, address: form.address.trim() || null } });
      setEditing(false);
      load();
      if (onChanged) onChanged();
    } catch (err) {
      setDetailsErr(err.message || 'Could not save.');
    } finally {
      setSavingDetails(false);
    }
  }

  async function upgrade() {
    if (!window.confirm(`Upgrade ${data.name} to a distributor? They will be able to buy on distributor terms.`)) return;
    try {
      await api(`/customers/${customerId}/upgrade`, { method: 'PATCH' });
      load();
      if (onChanged) onChanged();
    } catch (err) { window.alert(err.message); }
  }

  return (
    <Modal title={data ? data.name : 'Customer'} wide onClose={onClose}>
      {!data ? (
        <Spinner full />
      ) : (
        <>
          <div className="balance-hero">
            <div style={{ flex: 1 }}>
              <div className="subtle" style={{ fontSize: 13 }}>Currently owes</div>
              <div className={`amt owed${Number(data.balance_owed) === 0 ? ' zero' : ''}`}>
                {naira(data.balance_owed)}
              </div>
              {Number(data.store_credit) > 0 && (
                <div className="subtle" style={{ marginTop: 4, color: 'var(--green-700)', fontWeight: 700 }}>
                  Store credit available: {naira(data.store_credit)}
                </div>
              )}
            </div>
            <button className="btn btn-primary" onClick={() => setSub('payment')}>Record payment</button>
            {can('return.record') && <button className="btn btn-ghost" onClick={() => setReturning(true)}>Record return</button>}
            <button className="btn btn-ghost" onClick={() => window.open(`/statement.html?id=${customerId}`, '_blank')}>📄 Statement</button>
            {can('customer.edit') && <button className="btn btn-ghost" onClick={openEdit}>✏️ Edit details</button>}
            {isAdmin && <button className="btn btn-ghost" onClick={editBalance}>✏️ Edit balance</button>}
            {can('customer.recalc') && <button className="btn btn-ghost" title="Rebuild this customer's balance from their history; shows overpayment as negative" onClick={recalcBalance}>♻️ Correct balance</button>}
            {can('customer.upgrade') && data.customer_type !== 'reseller' && <button className="btn btn-ghost" onClick={upgrade}>⬆️ Upgrade to distributor</button>}
          </div>

          {editing && (
            <div className="card card-pad" style={{ marginTop: 12 }}>
              <div className="sectionhead" style={{ marginTop: 0 }}>Edit customer details</div>
              <div className="field">
                <label>Name</label>
                <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Customer name" autoFocus />
              </div>
              <div className="field">
                <label>Phone (optional)</label>
                <input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
              <div className="field">
                <label>Address (optional)</label>
                <input className="input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              </div>
              {detailsErr && <div className="banner-error" style={{ marginTop: 8 }}>{detailsErr}</div>}
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button className="btn btn-primary" onClick={saveDetails} disabled={savingDetails}>{savingDetails ? 'Saving…' : 'Save details'}</button>
                <button className="btn btn-ghost" onClick={() => setEditing(false)} disabled={savingDetails}>Cancel</button>
              </div>
            </div>
          )}

          {data.phone && <p className="subtle" style={{ margin: '4px 0 0' }}>📞 {data.phone}</p>}
          <p className="subtle" style={{ margin: '2px 0 0' }}>Shared customer · balance is the combined debt across both companies.</p>
          {returning && <ReturnFromHistoryModal customer={data} onClose={() => setReturning(false)} onSaved={() => { setReturning(false); load(); if (onChanged) onChanged(); }} />}

          <div className="sectionhead">Sales</div>
          {data.sales.length === 0 ? (
            <p className="subtle">No sales yet.</p>
          ) : (
            data.sales.map((s) => (
              <div className="list-line" key={s.id}>
                <span className="grow">
                  <CoTag code={s.company_code} /> <span className="code">{s.invoice_number}</span> · {fmtDate(s.created_at)}
                </span>
                <b>{naira(s.total_amount)}</b>
              </div>
            ))
          )}

          <div className="sectionhead">Payments</div>
          {data.payments.length === 0 ? (
            <p className="subtle">No payments yet.</p>
          ) : (
            data.payments.map((p) => (
              <div className="list-line" key={p.id}>
                <span className="grow"><CoTag code={p.company_code} /> {fmtDate(p.created_at)}{p.payment_method ? ` · ${p.payment_method}` : ''}{p.note ? ` · ${p.note}` : ''}</span>
                <b style={{ color: 'var(--green-700)' }}>{naira(p.amount)}</b>
              </div>
            ))
          )}

          {data.returns && data.returns.length > 0 && (
            <>
              <div className="sectionhead">Returns</div>
              {data.returns.map((r) => (
                <div className="list-line" key={r.id}>
                  <span className="grow"><CoTag code={r.company_code} /> <span className="code">{r.return_number}</span> · {fmtDate(r.created_at)}</span>
                  <b style={{ color: 'var(--clay)' }}>−{naira(r.total_amount)}</b>
                </div>
              ))}
            </>
          )}

          {sub === 'payment' && (
            <RecordPaymentModal
              customer={data}
              onClose={() => setSub(null)}
              onSaved={() => { load(); onChanged && onChanged(); }}
            />
          )}
          {sub === 'return' && (
            <RecordReturnModal
              customer={data}
              sales={data.sales}
              onClose={() => setSub(null)}
              onSaved={() => { load(); onChanged && onChanged(); }}
            />
          )}
        </>
      )}
    </Modal>
  );
}

// Small coloured badge showing which company a transaction belongs to.
function CoTag({ code }) {
  if (!code) return null;
  const isCt = String(code).toUpperCase().includes('CT');
  return (
    <span style={{
      display: 'inline-block', fontSize: 10, fontWeight: 700, letterSpacing: 0.3,
      padding: '1px 6px', borderRadius: 5, verticalAlign: 'middle',
      background: isCt ? '#eaf6ee' : '#fdf0e7', color: isCt ? '#1f7a44' : '#b9512f',
    }}>{code}</span>
  );
}
