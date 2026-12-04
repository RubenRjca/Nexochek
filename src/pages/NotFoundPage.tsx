import { ArrowLeft, Compass } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Brand } from '../components/Brand';

export default function NotFoundPage() {
  return <main className="not-found"><Brand /><div className="not-found-mark"><Compass size={34} /></div><span className="eyebrow eyebrow-on-light">CALLE SIN SALIDA</span><h1>Esta página tomó otro camino.</h1><p>La dirección no existe o ya no está disponible.</p><Link className="button button-dark" to="/"><ArrowLeft size={16} /> Volver al inicio</Link></main>;
}
