import { useEffect, useState } from 'react';
import { MessageSquareQuote } from 'lucide-react';
import { Modal } from './Modal';
import { CustomerReviewForm } from './CustomerReviewForm';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';

const REVIEW_INVITATION_AFTER_DAYS = 20;
const REVIEW_INVITATION_SNOOZE_DAYS = 30;

function snoozeKey(userId: string) {
  return `nexochek.review-invitation-snooze.v1.${userId}`;
}

function getSnoozedUntil(userId: string) {
  try {
    const stored = Number(localStorage.getItem(snoozeKey(userId)) || 0);
    return Number.isFinite(stored) ? stored : 0;
  } catch {
    return 0;
  }
}

function setSnoozedUntil(userId: string, value: number) {
  try { localStorage.setItem(snoozeKey(userId), String(value)); } catch { /* The invitation still closes for this app session. */ }
}

export function ReviewNudge() {
  const { user, trial, sessionStatus } = useAuth();
  const [visible, setVisible] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [invitationChecked, setInvitationChecked] = useState(false);
  const [reviewCheckCycle, setReviewCheckCycle] = useState(0);

  useEffect(() => {
    let active = true;
    const currentUser = user;
    const now = Date.now();
    const startTime = trial?.startedAt ? new Date(trial.startedAt).getTime() : Number.NaN;
    const dueTime = startTime + REVIEW_INVITATION_AFTER_DAYS * 24 * 60 * 60 * 1000;

    setVisible(false);
    setFormOpen(false);
    setInvitationChecked(false);
    if (!currentUser || currentUser.isDemo || sessionStatus !== 'active'
      || (trial?.status !== 'active' && trial?.status !== 'paid')
      || !Number.isFinite(startTime) || !supabase) {
      setInvitationChecked(true);
      return () => { active = false; };
    }

    const scheduledTime = now < dueTime ? dueTime : getSnoozedUntil(currentUser.id);
    if (scheduledTime > now) {
      const timer = window.setTimeout(() => setReviewCheckCycle((cycle) => cycle + 1), Math.min(scheduledTime - now + 50, 2_147_000_000));
      setInvitationChecked(true);
      return () => { active = false; window.clearTimeout(timer); };
    }

    void supabase.rpc('nexochek_has_submitted_customer_review').then(({ data, error }) => {
      if (!active) return;
      setVisible(!error && data === false);
      setInvitationChecked(true);
    }, () => {
      if (active) setInvitationChecked(true);
    });
    return () => { active = false; };
  }, [user?.id, user?.isDemo, sessionStatus, trial?.status, trial?.startedAt, reviewCheckCycle]);

  const postpone = () => {
    if (user && !user.isDemo) setSnoozedUntil(user.id, Date.now() + REVIEW_INVITATION_SNOOZE_DAYS * 24 * 60 * 60 * 1000);
    setVisible(false);
    setReviewCheckCycle((cycle) => cycle + 1);
  };

  if (!invitationChecked || !visible || !user || user.isDemo) return null;

  return <>
    <aside className="review-nudge" aria-label="Invitación para compartir una reseña">
      <span className="review-nudge-icon"><MessageSquareQuote size={17} /></span>
      <div className="review-nudge-copy"><strong>¿Cómo te va con NexoCheck?</strong><span>Ya pasaron 20 días desde que comenzó tu periodo de acceso. Si quieres, cuéntanos tu experiencia.</span></div>
      <button className="review-nudge-action" type="button" onClick={() => setFormOpen(true)}>Dejar reseña</button>
      <button className="review-nudge-later" type="button" onClick={postpone}>Más tarde</button>
    </aside>
    {formOpen && <Modal title="Comparte tu experiencia" eyebrow="20 DÍAS EN NEXOCHECK" onClose={() => setFormOpen(false)}>
      <CustomerReviewForm onSubmitted={() => setVisible(false)} onCancel={() => setFormOpen(false)} />
    </Modal>}
  </>;
}
