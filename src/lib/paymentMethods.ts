import type { CountryCode, PaymentMethod } from '../types';

export interface PaymentOption {
  id: PaymentMethod;
  label: string;
}

const optionsByCountry: Record<CountryCode, PaymentOption[]> = {
  VE: [
    { id: 'cash', label: 'Efectivo (Bs / USD)' },
    { id: 'mobile_payment', label: 'Pago Móvil' },
    { id: 'transfer', label: 'Transferencia' },
    { id: 'zelle', label: 'Zelle' },
    { id: 'binance', label: 'Binance' },
    { id: 'zinli', label: 'Zinli' },
  ],
  CO: [
    { id: 'cash', label: 'Efectivo' },
    { id: 'nequi', label: 'Nequi' },
    { id: 'daviplata', label: 'Daviplata' },
    { id: 'transfiya_breb', label: 'Transfiya / Bre-B' },
    { id: 'transfer', label: 'Transferencia' },
  ],
  PE: [
    { id: 'cash', label: 'Efectivo' },
    { id: 'yape', label: 'Yape' },
    { id: 'plin', label: 'Plin' },
    { id: 'transfer', label: 'Transferencia' },
    { id: 'card_pos', label: 'Tarjeta / POS' },
  ],
};

const legacyLabels: Partial<Record<PaymentMethod, string>> = {
  digital: 'Digital (registro anterior)',
  delivery: 'Encomienda (registro anterior)',
  mobile_payment: 'Pago Móvil',
  zelle: 'Zelle',
  binance: 'Binance',
  zinli: 'Zinli',
  nequi: 'Nequi',
  daviplata: 'Daviplata',
  transfiya_breb: 'Transfiya / Bre-B',
  yape: 'Yape',
  plin: 'Plin',
  card_pos: 'Tarjeta / POS',
};

export function paymentOptions(country: CountryCode) {
  return optionsByCountry[country];
}

export function paymentMethodLabel(method: PaymentMethod, country: CountryCode) {
  return optionsByCountry[country].find((option) => option.id === method)?.label || legacyLabels[method] || 'Otro';
}

export function paymentMethodIsCash(method: PaymentMethod) {
  return method === 'cash';
}
