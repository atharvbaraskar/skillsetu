// Staff catalogue editor (PRODUCT_BLUEPRINT §7.1, §7.11, §7.12): visit-charge bands,
// price cards and the business-rule settings. super_admin only; every change needs a
// reason and is audited by the API.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { EmptyState, ErrorState, Icon, Modal, Skeleton, useToast } from '@skillsetu/ui/kit';
import { errorText, rupees, dateTime, type Api } from '@skillsetu/ui/api';
import { LocalitiesSection, LocalityForm, PhysicalForm, SkillForm, SkillsSection, type Locality, type Skill } from './CatalogueMore.tsx';

interface Service {
  slug: string; trade: string; name: { en: string; hi: string; mr: string }; priceKind: 'fixed' | 'from';
  labourPaise: number; minLabourPaise: number; typicalMinutes: number; active: boolean; sort: number;
}
interface Trade { trade: string; visitMinPaise: number; visitMaxPaise: number; physicalCheck: boolean; services: Service[] }
interface Setting { key: string; value: number; unit: string }
interface Audit { id: string; entity: string; entity_key: string; reason: string; changed_at: string; changed_by: string }

const auditEntity = new Map([['trade_fee', 'Visit band'], ['service', 'Price card'], ['skill', 'Skill'], ['locality', 'Locality'], ['physical_check', 'Physical check']]);
const toRupees = (paise: number) => String(Math.round(paise) / 100);
const toPaise = (rupeesText: string) => Math.round(Number(rupeesText) * 100);
const settingLabel = new Map([
  ['offer_window_asap_minutes', 'Offer window, as soon as possible'],
  ['offer_window_scheduled_minutes', 'Offer window, scheduled slot'],
  ['max_offers_per_booking', 'Offers per booking before telling the customer'],
  ['slot_hold_minutes', 'Slot hold during checkout'],
  ['late_arrival_free_cancel_minutes', 'Free cancellation when the professional is this late'],
  ['auto_complete_hours', 'Auto-complete after the professional finishes'],
  ['rework_claim_days', 'Rework claim window'],
  ['review_edit_hours', 'Review edit window'],
  ['dispute_first_response_hours', 'Dispute: first response'],
  ['dispute_resolution_hours', 'Dispute: resolution'],
  ['daily_job_cap_default', 'Default daily job cap'],
  ['platform_fee_paise', 'Platform fee (paise)'],
  ['chat_messages_per_minute', 'Chat: messages per person per minute'],
]);

export function Catalogue({ api, role }: { api: Api; role: string }) {
  const toast = useToast();
  const [trades, setTrades] = useState<Trade[] | null>(null);
  const [settings, setSettings] = useState<Setting[] | null>(null);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [names, setNames] = useState(new Map<string, string>());
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<{ trade: string; service?: Service } | null>(null);
  const [band, setBand] = useState<Trade | null>(null);
  const [setting, setSetting] = useState<Setting | null>(null);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [localities, setLocalities] = useState<Locality[]>([]);
  const [physical, setPhysical] = useState<Trade | null>(null);
  const [skill, setSkill] = useState<Skill | 'new' | null>(null);
  const [locality, setLocality] = useState<Locality | 'new' | null>(null);
  const allowed = role === 'super_admin';
  const load = useCallback(() => {
    setError('');
    return Promise.all([
      api<{ trades: Trade[]; skills: Skill[]; localities: Locality[] }>('/market/staff/catalogue'),
      api<{ settings: Setting[] }>('/market/settings'),
      api<{ audit: Audit[] }>('/market/staff/catalogue/audit'),
      api<{ trades: { slug: string; name: string }[] }>('/market/catalog'),
    ])
      .then(([c, s, a, n]) => { setTrades(c.trades); setSkills(c.skills); setLocalities(c.localities); setSettings(s.settings); setAudit(a.audit); setNames(new Map(n.trades.map((x) => [x.slug, x.name]))); })
      .catch((e) => setError(errorText(e)));
  }, [api]);
  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);
  const saved = (message: string) => {
    toast(message);
    setEditing(null); setBand(null); setSetting(null); setPhysical(null); setSkill(null); setLocality(null);
    void load();
  };
  return (
    <div className="dashboard-page">
      <div className="dashboard-heading"><div><span className="section-kicker">CATALOGUE AND RULES</span><h1>Services, prices and rules</h1><p>Visit-charge bands, price cards, physical checks, skills, Pune localities and the numbers behind booking rules. Prices are indicative pilot prices, shown to customers as such. Every change needs a reason and is recorded.</p></div></div>
      {!allowed ? (
        <EmptyState icon="Lock" title="Super admin role required">Only a super admin can change prices and rules.</EmptyState>
      ) : error ? (
        <ErrorState title="Catalogue could not be loaded" retryLabel="Try again" onRetry={() => void load()}>{error}</ErrorState>
      ) : !trades || !settings ? (
        <Skeleton lines={6} />
      ) : (
        <>
          {trades.map((t) => (
            <section className="table-panel u-mt-16" key={t.trade} aria-labelledby={'trade-' + t.trade}>
              <div className="panel-heading">
                <h2 id={'trade-' + t.trade}>{names.get(t.trade) ?? t.trade}</h2>
                <div className="row-actions u-wrap">
                  <span className="muted">Visit charge {rupees(t.visitMinPaise)}–{rupees(t.visitMaxPaise)}</span>
                  <button className="btn btn-outline btn-small" onClick={() => setBand(t)}>Edit band</button>
                  <button className="btn btn-outline btn-small" onClick={() => setPhysical(t)} aria-label={`Physical check: ${t.physicalCheck ? 'required' : 'not required'} (${names.get(t.trade) ?? t.trade})`}><Icon name="MapPin" size={14} /> Physical check: {t.physicalCheck ? 'required' : 'not required'}</button>
                  <button className="btn btn-primary btn-small" onClick={() => setEditing({ trade: t.trade })}><Icon name="Plus" size={14} /> Add job</button>
                </div>
              </div>
              {t.services.length === 0 && <p className="muted">No price card yet.</p>}
              {t.services.map((s) => (
                <div className="admin-row" key={s.slug}>
                  <div className="admin-row-main">
                    <strong>{s.name.en}{s.active ? '' : ' · hidden from customers'}</strong>
                    <small>{s.name.hi} · {s.name.mr} · {s.priceKind === 'from' ? 'from ' : ''}{rupees(s.labourPaise)} (minimum {rupees(s.minLabourPaise)}) · about {s.typicalMinutes} min</small>
                  </div>
                  <button className="btn btn-outline btn-small" onClick={() => setEditing({ trade: t.trade, service: s })} aria-label={'Edit ' + s.name.en}>Edit</button>
                </div>
              ))}
            </section>
          ))}
          <SkillsSection skills={skills} names={names} onEdit={setSkill} onAdd={() => setSkill('new')} />
          <LocalitiesSection localities={localities} onEdit={setLocality} onAdd={() => setLocality('new')} />
          <section className="table-panel u-mt-24" aria-labelledby="rules-heading">
            <div className="panel-heading"><h2 id="rules-heading">Rule settings</h2></div>
            {settings.map((s) => (
              <div className="admin-row" key={s.key}>
                <div className="admin-row-main"><strong>{settingLabel.get(s.key) ?? s.key}</strong><small>{s.key}</small></div>
                <strong>{s.value} {s.unit}</strong>
                <button className="btn btn-outline btn-small" onClick={() => setSetting(s)} aria-label={'Change ' + (settingLabel.get(s.key) ?? s.key)}>Change</button>
              </div>
            ))}
          </section>
          <section className="table-panel u-mt-24" aria-labelledby="audit-heading">
            <div className="panel-heading"><h2 id="audit-heading">Recent catalogue changes</h2></div>
            {audit.length === 0 && <p className="muted">No changes yet.</p>}
            {audit.map((a) => (
              <div className="admin-row" key={a.id}>
                <div className="admin-row-main"><strong>{auditEntity.get(a.entity) ?? a.entity} · {a.entity_key}</strong><small>{dateTime(a.changed_at)} · {a.changed_by} · “{a.reason}”</small></div>
              </div>
            ))}
          </section>
        </>
      )}
      {editing && <ServiceForm api={api} trade={editing.trade} service={editing.service} onClose={() => setEditing(null)} onSaved={saved} />}
      {band && <BandForm api={api} trade={band} onClose={() => setBand(null)} onSaved={saved} />}
      {setting && <SettingForm api={api} setting={setting} onClose={() => setSetting(null)} onSaved={saved} />}
      {physical && <PhysicalForm api={api} trade={physical.trade} name={names.get(physical.trade) ?? physical.trade} required={physical.physicalCheck} onClose={() => setPhysical(null)} onSaved={saved} />}
      {skill && <SkillForm api={api} skill={skill === 'new' ? undefined : skill} trades={[...names].map(([slug, name]) => ({ slug, name }))} onClose={() => setSkill(null)} onSaved={saved} />}
      {locality && <LocalityForm api={api} locality={locality === 'new' ? undefined : locality} onClose={() => setLocality(null)} onSaved={saved} />}
    </div>
  );
}

function useSubmit(onSaved: (m: string) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (e: FormEvent, action: () => Promise<string>) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      onSaved(await action());
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

function BandForm({ api, trade, onClose, onSaved }: { api: Api; trade: Trade; onClose: () => void; onSaved: (m: string) => void }) {
  const [min, setMin] = useState(toRupees(trade.visitMinPaise));
  const [max, setMax] = useState(toRupees(trade.visitMaxPaise));
  const [reason, setReason] = useState('');
  const { busy, error, run } = useSubmit(onSaved);
  return (
    <Modal title={`Visit band · ${trade.trade}`} icon="IndianRupee" onClose={onClose}>
      <form className="modal-form" onSubmit={(e) => run(e, async () => {
        const r = await api<{ professionalsOutsideBand: number }>(`/market/staff/catalogue/trades/${trade.trade}`, { method: 'PATCH', body: { visitMinPaise: toPaise(min), visitMaxPaise: toPaise(max), reason } });
        return `Band saved. ${r.professionalsOutsideBand} professional(s) now outside it keep their charge until they next edit their profile.`;
      })}>
        {error && <div className="form-error" role="alert">{error}</div>}
        <label>Lowest visit charge (₹)<input type="number" min={0} max={5000} step={1} required value={min} onChange={(e) => setMin(e.target.value)} /></label>
        <label>Highest visit charge (₹)<input type="number" min={0} max={5000} step={1} required value={max} onChange={(e) => setMax(e.target.value)} /></label>
        <label>Reason (recorded)<input minLength={5} maxLength={300} required value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        <button className="btn btn-primary btn-full" disabled={busy}>{busy ? 'Saving…' : 'Save band'}</button>
      </form>
    </Modal>
  );
}

function ServiceForm({ api, trade, service, onClose, onSaved }: { api: Api; trade: string; service?: Service; onClose: () => void; onSaved: (m: string) => void }) {
  const [slug, setSlug] = useState(service?.slug ?? '');
  const [en, setEn] = useState(service?.name.en ?? '');
  const [hi, setHi] = useState(service?.name.hi ?? '');
  const [mr, setMr] = useState(service?.name.mr ?? '');
  const [kind, setKind] = useState<'fixed' | 'from'>(service?.priceKind ?? 'fixed');
  const [price, setPrice] = useState(service ? toRupees(service.labourPaise) : '');
  const [minimum, setMinimum] = useState(service ? toRupees(service.minLabourPaise) : '');
  const [minutes, setMinutes] = useState(String(service?.typicalMinutes ?? 30));
  const [active, setActive] = useState(service?.active ?? true);
  const [reason, setReason] = useState('');
  const { busy, error, run } = useSubmit(onSaved);
  return (
    <Modal title={service ? `Edit · ${service.name.en}` : `New job · ${trade}`} icon="Receipt" onClose={onClose} wide>
      <form className="modal-form" onSubmit={(e) => run(e, async () => {
        const body = { name: { en, hi, mr }, priceKind: kind, labourPaise: toPaise(price), minLabourPaise: toPaise(minimum), typicalMinutes: Number(minutes), sort: service?.sort ?? 100, active, reason };
        if (service) await api(`/market/staff/catalogue/services/${service.slug}`, { method: 'PATCH', body });
        else await api('/market/staff/catalogue/services', { body: { ...body, slug, trade } });
        return service ? 'Price card updated.' : 'Job added to the price card.';
      })}>
        {error && <div className="form-error" role="alert">{error}</div>}
        {!service && <label>Short id (lowercase, hyphens)<input pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={60} required value={slug} onChange={(e) => setSlug(e.target.value)} /></label>}
        <label>Name in English<input minLength={2} maxLength={80} required value={en} onChange={(e) => setEn(e.target.value)} /></label>
        <label>Name in Hindi<input lang="hi" minLength={2} maxLength={80} required value={hi} onChange={(e) => setHi(e.target.value)} /></label>
        <label>Name in Marathi<input lang="mr" minLength={2} maxLength={80} required value={mr} onChange={(e) => setMr(e.target.value)} /></label>
        <label>Price type<select value={kind} onChange={(e) => setKind(e.target.value as 'fixed' | 'from')}><option value="fixed">Fixed labour price</option><option value="from">“From” price, final after inspection</option></select></label>
        <label>Labour price (₹)<input type="number" min={0} max={100000} required value={price} onChange={(e) => setPrice(e.target.value)} /></label>
        <label>Minimum labour charge (₹)<input type="number" min={0} max={100000} required value={minimum} onChange={(e) => setMinimum(e.target.value)} /></label>
        <label>Usual time (minutes)<input type="number" min={10} max={960} required value={minutes} onChange={(e) => setMinutes(e.target.value)} /></label>
        <label className="toggle-row">Shown to customers<input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /></label>
        <label>Reason (recorded)<input minLength={5} maxLength={300} required value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        <button className="btn btn-primary btn-full" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Modal>
  );
}

function SettingForm({ api, setting, onClose, onSaved }: { api: Api; setting: Setting; onClose: () => void; onSaved: (m: string) => void }) {
  const [value, setValue] = useState(String(setting.value));
  const [reason, setReason] = useState('');
  const { busy, error, run } = useSubmit(onSaved);
  const label = settingLabel.get(setting.key) ?? setting.key;
  return (
    <Modal title={label} icon="SlidersHorizontal" onClose={onClose}>
      <form className="modal-form" onSubmit={(e) => run(e, async () => {
        await api(`/market/staff/settings/${setting.key}`, { method: 'PATCH', body: { value: Number(value), reason } });
        return `${label} set to ${value} ${setting.unit}.`;
      })}>
        {error && <div className="form-error" role="alert">{error}</div>}
        <label>New value ({setting.unit})<input type="number" min={0} step={1} required value={value} onChange={(e) => setValue(e.target.value)} /></label>
        <label>Reason (recorded)<input minLength={5} maxLength={300} required value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        <button className="btn btn-primary btn-full" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Modal>
  );
}
