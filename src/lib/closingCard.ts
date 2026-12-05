import type { CurrencyCode } from '../types';
import { formatMoney } from './format';

export interface ClosingCardSummary {
  period: 'daily' | 'weekly';
  rangeLabel: string;
  currency: CurrencyCode;
  gross: number;
  expenses: number;
  maintenanceReserve: number;
  net: number;
  goal: number;
}

function roundedRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

function drawText(context: CanvasRenderingContext2D, text: string, x: number, y: number, font: string, color: string) {
  context.font = font;
  context.fillStyle = color;
  context.fillText(text, x, y);
}

export async function downloadClosingCard(summary: ClosingCardSummary) {
  if (typeof document === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const context = canvas.getContext('2d');
  if (!context) return;

  const background = context.createLinearGradient(0, 0, 1200, 630);
  background.addColorStop(0, '#121b30');
  background.addColorStop(.62, '#1b2340');
  background.addColorStop(1, '#292343');
  context.fillStyle = background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.globalAlpha = .24;
  context.fillStyle = '#8d7cff';
  context.beginPath();
  context.arc(1080, 65, 200, 0, Math.PI * 2);
  context.fill();
  context.globalAlpha = 1;

  roundedRect(context, 40, 36, 1120, 558, 30);
  context.fillStyle = 'rgba(255,255,255,.045)';
  context.fill();
  context.strokeStyle = 'rgba(224,229,255,.14)';
  context.lineWidth = 2;
  context.stroke();

  const periodLabel = summary.period === 'daily' ? 'CIERRE DIARIO' : 'CIERRE SEMANAL';
  drawText(context, `NEXOCHEK  ·  ${periodLabel}`, 78, 98, '800 22px system-ui, sans-serif', '#c9c3ff');
  drawText(context, summary.rangeLabel, 78, 135, '500 20px system-ui, sans-serif', '#aab4c9');
  drawText(context, 'GANANCIA LIBRE REAL', 78, 195, '800 18px system-ui, sans-serif', '#9daac2');
  drawText(context, formatMoney(summary.net, summary.currency), 76, 285, '750 66px system-ui, sans-serif', '#ffffff');

  const cards = [
    { label: 'INGRESO BRUTO + PROPINA', value: summary.gross, color: '#7aa8ff' },
    { label: 'GASTOS REGISTRADOS', value: summary.expenses, color: '#ff9b84' },
    { label: 'RESERVA MANTENIMIENTO', value: summary.maintenanceReserve, color: '#c0a7ff' },
  ];
  cards.forEach((card, index) => {
    const x = 78 + index * 340;
    roundedRect(context, x, 338, 314, 102, 16);
    context.fillStyle = 'rgba(255,255,255,.055)';
    context.fill();
    drawText(context, card.label, x + 20, 376, '750 14px system-ui, sans-serif', '#aeb8cb');
    drawText(context, formatMoney(card.value, summary.currency), x + 20, 417, '700 25px system-ui, sans-serif', card.color);
  });

  const goalPercent = summary.goal > 0 ? Math.max(0, Math.round(summary.net / summary.goal * 100)) : 0;
  const goalReached = summary.goal > 0 && summary.net >= summary.goal;
  drawText(context, summary.goal > 0 ? `META ${summary.period === 'daily' ? 'DIARIA' : 'SEMANAL'}` : 'META SIN CONFIGURAR', 78, 493, '800 15px system-ui, sans-serif', '#aeb8cb');
  if (summary.goal > 0) {
    drawText(context, `${formatMoney(summary.net, summary.currency)} de ${formatMoney(summary.goal, summary.currency)}  ·  ${goalPercent}%`, 78, 529, '650 18px system-ui, sans-serif', '#ffffff');
    const trackX = 78;
    const trackY = 550;
    const trackWidth = 620;
    roundedRect(context, trackX, trackY, trackWidth, 11, 6);
    context.fillStyle = 'rgba(232,237,249,.16)';
    context.fill();
    roundedRect(context, trackX, trackY, Math.max(4, trackWidth * Math.min(100, goalPercent) / 100), 11, 6);
    context.fillStyle = goalReached ? '#68d0a9' : '#9585ff';
    context.fill();
    drawText(context, goalReached ? 'META ALCANZADA' : 'SIGUE AVANZANDO', 780, 555, '800 16px system-ui, sans-serif', goalReached ? '#83dfbb' : '#c9c3ff');
  } else {
    drawText(context, 'Activa una meta en Ajustes para medir el cumplimiento.', 78, 529, '500 18px system-ui, sans-serif', '#d0d7e5');
  }

  drawText(context, 'Bruto = ingresos + propinas · libre real después de gastos, comisiones, desgaste y reserva.', 78, 574, '500 13px system-ui, sans-serif', '#8996ad');
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  const href = blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png');
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = `nexochek-cierre-${summary.period}-${new Date().toISOString().slice(0, 10)}.png`;
  anchor.click();
  if (blob) window.setTimeout(() => URL.revokeObjectURL(href), 2_000);
}
