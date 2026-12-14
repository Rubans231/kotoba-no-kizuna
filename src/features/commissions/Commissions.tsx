import { useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { COMMISSION_DEFINITIONS } from '../../data/commissions';
import { claimCommission, claimable } from '../../lib/commissions';
import { Modal } from '../shell/Modal';
import '../../panels.css';
import './commissions.css';

function CommissionList() {
  const commissions = useBoundStore((s) => s.commissions);
  const gems = useBoundStore((s) => s.profile?.gems ?? 0);
  return (
    <>
      <div className="row row--between">
        <h2>Today's commissions</h2>
        <span className="commission__gems">{gems} gems</span>
      </div>
      <ul className="commissions">
        {COMMISSION_DEFINITIONS.map(({ commissionId, title, description, target, rewardGems }) => {
          const { progress = 0, completed = false, claimed = false } = commissions[commissionId] ?? {};
          return (
            <li key={commissionId} className={claimed ? 'commission commission--claimed' : 'commission'}>
              <div>
                <strong>{title}</strong>
                <p className="muted">{description}</p>
                <div className="progress" role="progressbar" aria-label={title} aria-valuenow={progress} aria-valuemax={target}>
                  <div style={{ width: `${(progress / target) * 100}%` }} />
                </div>
              </div>
              <div className="commission__reward">
                <span className="muted">
                  {progress} / {target}
                </span>
                <button className="btn btn--small btn--primary" disabled={!completed || claimed} onClick={() => claimCommission(commissionId)}>
                  {claimed ? 'Claimed' : `Claim ${rewardGems}`}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** As a page of its own, if Settings say so. */
export function CommissionsPage() {
  return (
    <div className="panel panel--narrow">
      <CommissionList />
    </div>
  );
}

/** Opens them over the chat. */
export function CommissionsButton() {
  const commissions = useBoundStore((s) => s.commissions);
  const [open, setOpen] = useState(false);
  const all = Object.values(commissions);
  const done = all.filter((c) => c.completed).length;
  const waiting = claimable(commissions);
  return (
    <>
      <button
        className="btn btn--small commissions-button"
        aria-haspopup="dialog"
        title={waiting > 0 ? `Commissions: ${waiting} to claim` : 'Commissions'}
        onClick={() => setOpen(true)}
      >
        <ClipboardCheck size={15} /> Commissions {done}/{all.length}
        {waiting > 0 && <i className="nav-item__dot" />}
      </button>
      {open && (
        <Modal label="Today's commissions" small onClose={() => setOpen(false)}>
          <CommissionList />
          <div className="row row--end">
            <button className="btn" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
