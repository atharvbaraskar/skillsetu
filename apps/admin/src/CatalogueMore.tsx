// Catalogue additions (Phase H): which trades need a physical check, the skills professionals can
// apply for, and the Pune localities SkillSetu serves. Nothing is deleted: a skill or locality is
// retired, so applications, bookings and profiles that use it keep working. Every change needs a
// reason and goes to the catalogue history and the audit log.
import { useState, type FormEvent } from 'react';
import { Icon, Modal, StatusBadge, useConfirm } from '@skillsetu/ui/kit';
import { errorText, type Api } from '@skillsetu/ui/api';

export interface Skill { slug: string; trade: string; service: string; label: string; instruction: string; active: boolean }
export interface Locality { slug: string; name: string; city: string; lat: number; lng: number; active: boolean; professionals: number; bookings: number }

function useForm(onSaved: (m: string) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** action returns the toast text, or null when the person backed out of a confirmation. */
  const run = async (e: FormEvent, action: () => Promise<string | null>) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const message = await action();
      if (message) onSaved(message);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

export function PhysicalForm({ api, trade, name, required, onClose, onSaved }: { api: Api; trade: string; name: string; required: boolean; onClose: () => void; onSaved: (m: string) => void }) {
  const [reason, setReason] = useState('');
  const { busy, error, run } = useForm(onSaved);
  return (
    <Modal title={`Physical check · ${name}`} icon="MapPin" onClose={onClose}>
      <form className="modal-form" onSubmit={(e) => run(e, async () => {
        await api(`/market/staff/catalogue/trades/${trade}/physical-check`, { method: 'PATCH', body: { required: !required, reason } });
        return required ? `${name}: physical check no longer required.` : `${name}: a passed physical check is now required before approval.`;
      })}>
        <p>{required
          ? `Approving a ${name} skill currently needs a passed physical check. Turning this off lets verifiers approve on documents and video alone.`
          : `Turning this on blocks approval of ${name} skills until a verifier records a passed physical check. Professionals already approved are not affected.`}</p>
        <label className="field">Reason (recorded)<input minLength={5} maxLength={300} required value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="btn btn-primary btn-full" disabled={busy}>{busy ? 'Saving…' : required ? 'Stop requiring a physical check' : 'Require a physical check'}</button>
      </form>
    </Modal>
  );
}

export function SkillsSection({ skills, names, onEdit, onAdd }: { skills: Skill[]; names: Map<string, string>; onEdit: (s: Skill) => void; onAdd: () => void }) {
  return (
    <section className="table-panel u-mt-24" aria-labelledby="skills-heading">
      <div className="panel-heading">
        <h2 id="skills-heading">Skills professionals apply for</h2>
        <button className="btn btn-primary btn-small" onClick={onAdd}><Icon name="Plus" size={14} /> Add skill</button>
      </div>
      {skills.map((s) => (
        <div className="admin-row" key={s.slug}>
          <div className="admin-row-main">
            <strong>{s.label} · {names.get(s.trade) ?? s.trade}{s.active ? '' : ' · retired'}</strong>
            <small>{s.slug} · {s.service} · demonstration: {s.instruction}</small>
          </div>
          <StatusBadge status={s.active ? 'Approved' : 'Cancelled'} label={s.active ? 'Offered' : 'Retired'} />
          <button className="btn btn-outline btn-small" onClick={() => onEdit(s)} aria-label={'Edit skill ' + s.label}>Edit</button>
        </div>
      ))}
    </section>
  );
}

export function SkillForm({ api, skill, trades, onClose, onSaved }: { api: Api; skill?: Skill; trades: { slug: string; name: string }[]; onClose: () => void; onSaved: (m: string) => void }) {
  const confirm = useConfirm();
  const [slug, setSlug] = useState(skill?.slug ?? '');
  const [trade, setTrade] = useState(skill?.trade ?? trades[0]?.slug ?? '');
  const [service, setService] = useState(skill?.service ?? '');
  const [label, setLabel] = useState(skill?.label ?? '');
  const [instruction, setInstruction] = useState(skill?.instruction ?? '');
  const [active, setActive] = useState(skill?.active ?? true);
  const [reason, setReason] = useState('');
  const { busy, error, run } = useForm(onSaved);
  return (
    <Modal title={skill ? `Edit skill · ${skill.label}` : 'Add a skill'} icon="BadgeCheck" onClose={onClose}>
      <form className="modal-form" onSubmit={(e) => run(e, async () => {
        if (skill?.active && !active && !(await confirm({ title: `Retire ${skill.label}?`, body: 'New applicants can no longer choose it. Professionals already approved for it keep it.', confirm: 'Retire skill', cancel: 'Go back' }))) return null;
        if (skill) await api(`/market/staff/catalogue/skills/${skill.slug}`, { method: 'PATCH', body: { label, instruction, active, reason } });
        else await api('/market/staff/catalogue/skills', { body: { slug, trade, service, label, instruction, reason } });
        return skill ? `Skill saved: ${label}.` : `Skill added: ${label}.`;
      })}>
        {!skill && (
          <>
            <label>Code (lower case, hyphens)<input pattern="[a-z0-9]+(-[a-z0-9]+)*" minLength={3} maxLength={40} required value={slug} onChange={(e) => setSlug(e.target.value)} /></label>
            <label>Trade<select value={trade} onChange={(e) => setTrade(e.target.value)}>{trades.map((t) => <option key={t.slug} value={t.slug}>{t.name}</option>)}</select></label>
            <label>Service group<input minLength={2} maxLength={60} required value={service} onChange={(e) => setService(e.target.value)} placeholder="e.g. Geyser repair" /></label>
          </>
        )}
        <label>Name shown to applicants<input minLength={2} maxLength={60} required value={label} onChange={(e) => setLabel(e.target.value)} /></label>
        <label>Safe demonstration asked for in the video<textarea rows={2} minLength={10} maxLength={300} required value={instruction} onChange={(e) => setInstruction(e.target.value)} /></label>
        {skill && <label className="check-row"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Offered to new applicants</label>}
        <label>Reason (recorded)<input minLength={5} maxLength={300} required value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="btn btn-primary btn-full" disabled={busy}>{busy ? 'Saving…' : 'Save skill'}</button>
      </form>
    </Modal>
  );
}

export function LocalitiesSection({ localities, onEdit, onAdd }: { localities: Locality[]; onEdit: (l: Locality) => void; onAdd: () => void }) {
  const live = localities.filter((l) => l.active).length;
  return (
    <section className="table-panel u-mt-24" aria-labelledby="localities-heading">
      <div className="panel-heading">
        <h2 id="localities-heading">Pune localities</h2>
        <div className="row-actions u-wrap">
          <span className="muted">{live} served · {localities.length - live} retired</span>
          <button className="btn btn-primary btn-small" onClick={onAdd}><Icon name="Plus" size={14} /> Add locality</button>
        </div>
      </div>
      <div className="locality-admin-grid">
        {localities.map((l) => (
          <div className="admin-row" key={l.slug}>
            <div className="admin-row-main">
              <strong>{l.name}{l.active ? '' : ' · retired'}</strong>
              <small>{l.lat.toFixed(4)}, {l.lng.toFixed(4)} · {l.professionals} professionals · {l.bookings} bookings</small>
            </div>
            <button className="btn btn-outline btn-small" onClick={() => onEdit(l)} aria-label={'Edit locality ' + l.name}>Edit</button>
          </div>
        ))}
      </div>
      <p className="fine-print">Centres are approximate public points used for distance, not addresses. They must lie inside the Pune metropolitan area.</p>
    </section>
  );
}

export function LocalityForm({ api, locality, onClose, onSaved }: { api: Api; locality?: Locality; onClose: () => void; onSaved: (m: string) => void }) {
  const confirm = useConfirm();
  const [slug, setSlug] = useState(locality?.slug ?? '');
  const [name, setName] = useState(locality?.name ?? '');
  const [lat, setLat] = useState(String(locality?.lat ?? ''));
  const [lng, setLng] = useState(String(locality?.lng ?? ''));
  const [active, setActive] = useState(locality?.active ?? true);
  const [reason, setReason] = useState('');
  const { busy, error, run } = useForm(onSaved);
  return (
    <Modal title={locality ? `Edit locality · ${locality.name}` : 'Add a locality'} icon="MapPin" onClose={onClose}>
      <form className="modal-form" onSubmit={(e) => run(e, async () => {
        if (locality?.active && !active && !(await confirm({
          title: `Retire ${locality.name}?`,
          body: `Customers can no longer choose it for new bookings, and professionals cannot pick it as a new base. ${locality.professionals} professionals and ${locality.bookings} bookings that use it are not changed.`,
          confirm: 'Retire locality', cancel: 'Go back',
        }))) return null;
        const body = { name, lat: Number(lat), lng: Number(lng), reason };
        if (locality) await api(`/market/staff/catalogue/localities/${locality.slug}`, { method: 'PATCH', body: { ...body, active } });
        else await api('/market/staff/catalogue/localities', { body: { ...body, slug } });
        return locality ? `Locality saved: ${name}.` : `Locality added: ${name}.`;
      })}>
        {!locality && <label>Code (lower case, hyphens)<input pattern="[a-z][a-z\-]{1,39}" required value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="e.g. dhanori" /></label>}
        <label>Name<input minLength={2} maxLength={60} required value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Latitude (18.30 to 18.85)<input type="number" step="0.0001" min={18.3} max={18.85} required value={lat} onChange={(e) => setLat(e.target.value)} /></label>
        <label>Longitude (73.60 to 74.15)<input type="number" step="0.0001" min={73.6} max={74.15} required value={lng} onChange={(e) => setLng(e.target.value)} /></label>
        {locality && <label className="check-row"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Served (offered to customers and professionals)</label>}
        <label>Reason (recorded)<input minLength={5} maxLength={300} required value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="btn btn-primary btn-full" disabled={busy}>{busy ? 'Saving…' : 'Save locality'}</button>
      </form>
    </Modal>
  );
}
