import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BadgeCheck, MessageSquareQuote, ShieldCheck, Sparkles, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { CustomerReviewForm } from './CustomerReviewForm';
import { parseCustomerReviews, type CustomerReview } from '../lib/customerReviews';
import { supabase } from '../lib/supabase';

function reviewDate(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat('es', { month: 'short', year: 'numeric' }).format(date);
}

export function CustomerReviewsSection() {
  const { user, loading: authLoading, isConfigured, sessionStatus } = useAuth();
  const [reviews, setReviews] = useState<CustomerReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reviewStatus, setReviewStatus] = useState<'unknown' | 'submitted' | 'not-submitted'>('unknown');
  const [formOpen, setFormOpen] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);
  const canSubmit = Boolean(user && !user.isDemo && isConfigured && sessionStatus === 'active');

  const loadReviews = useCallback(async () => {
    if (!supabase) {
      setLoadError('Las reseñas no están disponibles en este momento.');
      setLoading(false);
      setReviewStatus('unknown');
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('nexochek_list_customer_reviews');
      if (error) {
        setLoadError('No pudimos cargar las reseñas ahora. Inténtalo de nuevo más tarde.');
        setReviews([]);
      } else {
        setLoadError('');
        setReviews(parseCustomerReviews(data));
      }
      if (canSubmit) {
        const statusResult = await supabase.rpc('nexochek_has_submitted_customer_review');
        setReviewStatus(statusResult.error ? 'unknown' : statusResult.data === true ? 'submitted' : 'not-submitted');
      } else {
        setReviewStatus('unknown');
      }
    } catch {
      setLoadError('No pudimos cargar las reseñas ahora. Inténtalo de nuevo más tarde.');
      setReviews([]);
      setReviewStatus('unknown');
    } finally {
      setLoading(false);
    }
  }, [canSubmit, user?.id]);

  useEffect(() => { void loadReviews(); }, [loadReviews]);

  const scrollReviews = (direction: -1 | 1) => {
    const track = trackRef.current;
    if (!track) return;
    const firstCard = track.querySelector<HTMLElement>('.customer-review-card');
    const amount = firstCard ? firstCard.offsetWidth + 16 : track.clientWidth * 0.82;
    track.scrollBy({ left: amount * direction, behavior: 'smooth' });
  };

  const accountLink = `/registro?next=${encodeURIComponent('/app')}`;

  return <section className="customer-reviews-section" id="resenas" aria-labelledby="customer-reviews-title">
    <div className="landing-container">
      <div className="customer-reviews-heading">
        <div>
          <span className="eyebrow"><MessageSquareQuote size={13} /> VOCES CON CUENTA</span>
          <h2 id="customer-reviews-title">Experiencias <span>reales.</span></h2>
          <p>Opiniones de personas registradas en NexoCheck. Sin correos publicados ni reseñas de muestra.</p>
        </div>
        {reviews.length > 0 && <div className="customer-review-controls" aria-label="Controles del carrusel">
          <button className="customer-review-arrow" type="button" aria-label="Ver reseñas anteriores" disabled={reviews.length < 2} onClick={() => scrollReviews(-1)}><ArrowLeft size={17} /></button>
          <button className="customer-review-arrow" type="button" aria-label="Ver más reseñas" disabled={reviews.length < 2} onClick={() => scrollReviews(1)}><ArrowRight size={17} /></button>
        </div>}
      </div>

      {loading ? <div className="customer-reviews-loading" role="status"><span className="review-loading-dot" /> Cargando reseñas…</div>
        : reviews.length > 0 ? <div className="customer-review-track" ref={trackRef} tabIndex={0} aria-label="Carrusel horizontal de reseñas reales">
          {reviews.map((review) => <article className="customer-review-card" key={review.id}>
            <div className="customer-review-card-top">
              <div className="customer-review-avatar" aria-hidden="true">{review.author_name.slice(0, 1).toLocaleUpperCase('es')}</div>
              <div className="customer-review-author"><strong>{review.author_name}</strong><span><BadgeCheck size={13} /> Cuenta registrada</span></div>
              <span className="customer-review-date">{reviewDate(review.created_at)}</span>
            </div>
            <div className="customer-review-stars" aria-label={`${review.rating} de 5 estrellas`}>
              {Array.from({ length: 5 }, (_, index) => <Star key={index} size={15} fill={index < review.rating ? 'currentColor' : 'none'} />)}
            </div>
            <p>{review.content}</p>
          </article>)}
        </div> : <div className="customer-reviews-empty">
          <div className="customer-reviews-empty-icon"><Sparkles size={19} /><Star size={17} /></div>
          <div><span className="eyebrow eyebrow-on-light">PRIMERAS VOCES, PRONTO</span><h3>{loadError ? 'Las reseñas volverán a estar disponibles.' : 'Este espacio espera la primera reseña real.'}</h3><p>{loadError || 'Cuando una persona registrada comparta su experiencia, la verás aquí. No usamos testimonios de ejemplo.'}</p></div>
          {!loadError && canSubmit && reviewStatus !== 'submitted' && <button className="button button-primary" type="button" onClick={() => setFormOpen((open) => !open)}>{formOpen ? 'Cerrar formulario' : 'Sé la primera persona en opinar'}</button>}
          {!loadError && canSubmit && reviewStatus === 'submitted' && <span className="customer-reviews-account-note"><ShieldCheck size={14} /> Ya compartiste una reseña. Gracias por participar.</span>}
          {!loadError && !canSubmit && !authLoading && isConfigured && <Link className="button button-soft" to={accountLink}>Crear una cuenta para reseñar</Link>}
          {!loadError && !canSubmit && !isConfigured && <span className="customer-reviews-account-note"><ShieldCheck size={14} /> Solo cuentas registradas y conectadas pueden publicar.</span>}
        </div>}

      {reviews.length > 0 && <div className="customer-reviews-footer">
        <span><ShieldCheck size={14} /> Cada reseña se valida en la interfaz y en el servidor.</span>
        {canSubmit && reviewStatus !== 'submitted' ? <button className="button button-soft button-small" type="button" onClick={() => setFormOpen((open) => !open)}>{formOpen ? 'Cerrar formulario' : 'Compartir mi experiencia'}</button>
          : canSubmit ? <span>Gracias por compartir tu reseña.</span>
            : !authLoading && isConfigured && <Link className="customer-review-signin" to={accountLink}>Crea tu cuenta o inicia sesión para reseñar</Link>}
      </div>}

      {formOpen && canSubmit && <div className="customer-review-form-card">
        <div className="customer-review-form-heading"><div><span className="eyebrow eyebrow-on-light">UNA OPINIÓN, UNA CUENTA</span><h3>Cuéntanos cómo te va.</h3></div><button className="customer-review-close" type="button" onClick={() => setFormOpen(false)}>Cerrar</button></div>
        <CustomerReviewForm onSubmitted={() => { void loadReviews(); }} onCancel={() => setFormOpen(false)} />
      </div>}
    </div>
  </section>;
}
