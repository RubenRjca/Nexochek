export type CountryCode = 'VE' | 'CO' | 'PE';
export type CurrencyCode = 'VES' | 'COP' | 'PEN' | 'USD';
export type ThemeMode = 'light' | 'dark';
export type ThemeSkin = 'default' | 'emerald-carbon' | 'night-cobalt' | 'urban-ivory';
export type ConfirmationSoundId = 'default' | 'cash-register' | 'electronic' | 'funny' | 'nature' | 'lightning';
export type MaintenanceReserveMode = 'off' | 'percentage' | 'fixed';
export type MovementType = 'income' | 'expense';
export type PaymentMethod = 'cash' | 'transfer' | 'digital' | 'delivery' | 'mobile_payment' | 'zelle' | 'binance' | 'zinli' | 'nequi' | 'daviplata' | 'transfiya_breb' | 'yape' | 'plin' | 'card_pos';
export type GoalPeriod = 'daily' | 'weekly';

export interface Platform {
  id: string;
  name: string;
  color: string;
  commission: number;
  cutoffDay: number;
  badge: string;
  favorite?: boolean;
  logoData?: string;
  dailyGoal?: number;
}

export interface Movement {
  id: string;
  type: MovementType;
  amount: number;
  tip: number;
  platformId: string;
  paymentMethod: PaymentMethod;
  currency: CurrencyCode;
  category?: string;
  km?: number;
  note?: string;
  createdAt: string;
  commissionRate?: number;
  exchangeRate?: number;
}

export interface UserSettings {
  country: CountryCode;
  currency: CurrencyCode;
  exchangeRate: number;
  exchangeRateManual: boolean;
  dailyGoal: number;
  weeklyGoal: number;
  weekCycleDays: number;
  weekStartsOn: 0 | 1;
  vehicleType: string;
  wearCostPerKm: number;
  platforms: Platform[];
  avatar?: string;
  reminder: string;
  reminderDate: string;
  soundOnRegister: boolean;
  confirmationSound: ConfirmationSoundId;
  dailyPhrasesEnabled: boolean;
  maintenanceReserveMode: MaintenanceReserveMode;
  maintenanceReservePercent: number;
  maintenanceReserveDailyAmount: number;
}

export interface FinanceData {
  movements: Movement[];
  settings: UserSettings;
  theme: ThemeMode;
  skin: ThemeSkin;
  pendingSyncIds: string[];
  pendingDeleteIds: string[];
}

export interface AppUser {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  country: CountryCode;
  currency: CurrencyCode;
  avatar?: string;
  isDemo?: boolean;
}
