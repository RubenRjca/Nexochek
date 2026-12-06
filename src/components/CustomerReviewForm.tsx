import { useState, type FormEvent } from 'react';
import { Check, Send, ShieldCheck, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { CUSTOMER_REVIEW_MAX_LENGTH, normalizeCustomerReview, validateCustomerReview } from '../lib/customerReviews';
import { supabase } from '../lib/supabase';

interface CustomerReviewFormProps {
  onSubmitted?: () => void;
  onCancel?: () => void;
}

function serverErrorCopy(message?: string) {
  const detail = (message || '').toLowerCase();
  if (/ya comparti[oó]|ya enviaste|duplicate|unique constraint/.test(detail)) return 'Esta cuenta ya compartió una reseña.';
  if (/groser[ií]a|insulto/.test(detail)) return 'La reseña no puede contener groserías ni insultos.';
  if (/tel[eé]fono|correo|enlace/.test(detail)) return 'No incluyas enlaces ni datos de contacto o personales.';
  if (/inicia sesi[oó]n|cuenta registrada|verificad/.test(detail)) return 'Inicia sesión con una cuenta registrada para compartir una reseña.';
  if (/reseña debe tener|caracteres|experiencia|contenido/.test(detail)) return message || 'Revisa el contenido e inténtalo de nuevo.';
  return 'No pudimos enviar la reseña. Revisa tu conexión e inténtalo de nuevo.';
}

export function CustomerReviewForm({ onSubmitted, onCancel }: CustomerReviewFormProps) {
  const { user, isConfigured, sessionStatus } = useAuth();
  const [rating, setRating] = useState(5);
  const [content, setContent] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const canSubmit = Boolean(user && !user.isDemo && isConfigured && sessionStatus === 'active' && supabase);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (!canSubmit || !user || !supabase) {
      setError('Necesitas una cuenta registrada y una sesión activa para enviar una reseña.');
      return;
    }
    const validationError = validateCustomerReview(rating, content);
    if (validationError) {
      setError(validationError);
      return;
    }

    setBusy(true);
    try {
      const { error: submitError } = await supabase.rpc('nexochek_submit_customer_review', {
        p_rating: rating,
        p_content: normalizeCustomerReview(content),
      });
      if (submitError) {
        setError(serverErrorCopy(submitError.message));
        return;
      }
      setSubmitted(true);
      onSubmitted?.();
    } catch {
      setError('No pudimos enviar la reseña. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  if (!canSubmit) {
    const next = encodeURIComponent('/app');
    return <div className="customer-review-auth-required">
      <ShieldCheck size={19} />
      <div><strong>Reseñas de cuentas reales</strong><p>Para compartir una opinión necesitas una cuenta registrada y una sesión activa. Nunca mostramos tu correo completo.</p></div>
      <Link className="button button-soft button-small" to={`/login?next=${next}`}>Iniciar sesión</Link>
    </div>;
  }

  return <form className="customer-review-form" onSubmit={(event) => { void submit(event); }}>
    {submitted ? <div className="customer-review-success" role="status">
      <span><Check size={17} /></span>
      <div><strong>Gracias por compartir tu experiencia.</strong><p>Tu reseña ya está publicada junto a un nombre de perfil abreviado; tu correo no se muestra.</p></div>
    </div> : <>
      <div className="review-form-rating">
        <span className="review-form-label" id="review-rating-label">Tu calificación</span>
        <div className="review-rating-buttons" role="group" aria-labelledby="review-rating-label">
          {[1, 2, 3, 4, 5].map((value) => <button
            className={`review-rating-button${value <= rating ? ' is-selected' : ''}`}
            type="button"
            key={value}
            aria-label={`${value} ${value === 1 ? 'estrella' : 'estrellas'}`}
            aria-pressed={rating === value}
            onClick={() => setRating(value)}
          ><Star size={20} fill={value <= rating ? 'currentColor' : 'none'} /></button>)}
        </div>
      </div>
      <label className="review-form-label" htmlFor="customer-review-content">Tu experiencia</label>
      <textarea
        id="customer-review-content"
        className="customer-review-textarea"
        value={content}
        onChange={(event) => { setContent(event.target.value); setError(''); }}
        minLength={20}
        maxLength={CUSTOMER_REVIEW_MAX_LENGTH}
        rows={5}
        required
        placeholder="¿Qué te ha servido de NexoCheck en tu jornada?"
      />
      <div className="review-form-meta"><span>20–500 caracteres · sin insultos, enlaces ni datos personales</span><span>{content.length}/{CUSTOMER_REVIEW_MAX_LENGTH}</span></div>
      <p className="review-form-privacy"><ShieldCheck size={14} /> Aparecerá tu nombre de perfil abreviado con una insignia de cuenta. No se publica tu correo.</p>
      {error && <p className="customer-review-error" role="alert">{error}</p>}
    </>}
    <div className="customer-review-form-actions">
      {onCancel && <button className="button button-soft" type="button" onClick={onCancel}>{submitted ? 'Listo' : 'Cancelar'}</button>}
      {!submitted && <button className="button button-primary" type="submit" disabled={busy || !content.trim()}>{busy ? 'Enviando…' : <><Send size={15} /> Publicar reseña</>}</button>}
    </div>
  </form>;
}
