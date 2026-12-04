import { useState } from 'react';
import { ArrowRight, Bot, Check, ChevronRight, HelpCircle, MessageCircle, Send, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useBackDismissal, useBackNavigation } from '../context/BackButtonContext';

type Answer = { title: string; body: string; action?: string; href?: string };
const questions: Answer[] = [
  { title: '¿Cómo se calcula mi ganancia libre?', body: 'Sumamos tus cobros y propinas, y restamos los gastos, las comisiones de tus plataformas y el costo por kilómetro que configures. Así ves cuánto te queda de verdad.', action: 'Ver mis estadísticas', href: '/app/data' },
  { title: '¿Cómo registro una propina?', body: 'Pulsa “Registrar movimiento”, elige Ingreso y escribe la propina en su campo. Se suma a tu ingreso, pero se mantiene separada para que siempre sepas cuánto recibiste.', action: 'Ir a Hoy', href: '/app' },
  { title: '¿Cómo cambio la moneda o la tasa?', body: 'Abre Ajustes → Región y moneda. Elige tu país y edita la tasa de referencia por USD. La tasa manual queda guardada en este dispositivo y se aplica a tu vista de referencia.', action: 'Abrir Ajustes', href: '/app/settings' },
  { title: '¿Cómo agrego mi plataforma?', body: 'Ve a Ajustes → Canales de trabajo. Puedes ponerle nombre, color, insignia y comisión. Tus movimientos conservarán la comisión aplicada al registrarlos.', action: 'Configurar canales', href: '/app/settings' },
  { title: '¿Mis datos están respaldados?', body: 'En modo de prueba los datos se guardan en este dispositivo. En una cuenta conectada a Supabase, se sincronizan de forma privada. También puedes descargar un respaldo JSON desde Ajustes.', action: 'Ver opciones de respaldo', href: '/app/settings' },
];

export function HelpAssistant() {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Answer | null>(null);
  const [query, setQuery] = useState('');
  const { hasBackDismissals } = useBackNavigation();
  const navigate = useNavigate();
  useBackDismissal(open, () => setOpen(false), 30);
  const suggestions = query.trim()
    ? questions.filter((item) => `${item.title} ${item.body}`.toLowerCase().includes(query.toLowerCase())).slice(0, 3)
    : questions.slice(0, 4);

  const useAction = (answer: Answer) => {
    if (answer.href) navigate(answer.href, { replace: hasBackDismissals });
    setOpen(false);
    setSelected(null);
  };

  return (
    <>
      {open && <div className="help-panel protected-copy" role="dialog" aria-label="Centro de ayuda">
        <div className="help-panel-header"><div className="help-avatar"><Bot size={18} /></div><div><strong>Te acompaño</strong><span>Ayuda Nexochek · siempre aquí</span></div><button className="icon-button" aria-label="Cerrar ayuda" onClick={() => setOpen(false)}><X size={17} /></button></div>
        <div className="help-thread">
          <div className="assistant-message"><span className="assistant-dot"><Bot size={13} /></span><p>¡Hola! 👋 Soy tu guía de Nexochek. ¿Qué necesitas resolver hoy?</p></div>
          {selected && <div className="answer-card"><strong>{selected.title}</strong><p>{selected.body}</p>{selected.action && <button className="inline-link" onClick={() => useAction(selected)}>{selected.action} <ArrowRight size={14} /></button>}</div>}
          <div className="help-questions-label"><HelpCircle size={13} /> PREGUNTAS FRECUENTES</div>
          <div className="help-question-list">
            {suggestions.length ? suggestions.map((item) => <button key={item.title} className="help-question" onClick={() => { setSelected(item); setQuery(''); }}>{item.title}<ChevronRight size={14} /></button>) : <p className="no-results">No encontré esa respuesta. Prueba “tasa”, “propina” o “comisión”.</p>}
          </div>
        </div>
        <form className="help-input" onSubmit={(event) => { event.preventDefault(); const match = questions.find((item) => `${item.title} ${item.body}`.toLowerCase().includes(query.toLowerCase())); if (match) setSelected(match); }}>
          <input aria-label="Escribe tu pregunta" placeholder="Escribe una pregunta…" value={query} onChange={(event) => setQuery(event.target.value)} />
          <button aria-label="Enviar pregunta" type="submit"><Send size={16} /></button>
        </form>
      </div>}
      <button className={`help-fab${open ? ' active' : ''}`} aria-label={open ? 'Cerrar ayuda' : 'Abrir ayuda'} onClick={() => { setOpen((value) => !value); setSelected(null); }}>
        {open ? <X size={20} /> : <><MessageCircle size={20} /><span className="help-fab-label">¿Necesitas ayuda?</span><span className="help-check"><Check size={10} /></span></>}
      </button>
    </>
  );
}
