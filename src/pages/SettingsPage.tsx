import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ArrowDownToLine, ArrowUpRight, BadgeCheck, Bike, Check, ChevronDown, Cloud, Copy, FileSpreadsheet, Globe2, ImagePlus, LogOut, Palette, Plus, RefreshCcw, Save, ShieldCheck, SlidersHorizontal, Sparkles, Star, Trash2, UserRound, Users, Volume2, WalletCards } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import { SecuritySeal } from '../components/SecuritySeal';
import { PaymentAdminSettings } from '../components/PaymentAdminSettings';
import { SettingsNoticePreferences } from '../components/SettingsNoticePreferences';
import { COUNTRIES, REFERRAL_BONUS_DAYS, platformsForCountry } from '../data/defaults';
import { convertCurrencyAmount, countWorkdays, formatMoney, formatShortDate, getReferenceRate } from '../lib/format';
import { CONFIRMATION_SOUND_OPTIONS, isConfirmationSound, playConfirmationSound } from '../lib/confirmationSound';
import { createReferralShareUrl } from '../lib/shareLinks';
import { supabase } from '../lib/supabase';
import type { CountryCode, CurrencyCode, MaintenanceReserveMode, Platform, ThemeSkin } from '../types';

const cutoffDays = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const platformColors = ['#3978ff', '#f27b4c', '#34a788', '#8c69e9', '#d44e78', '#1599ad'];
const themeSkins: Array<{ id: ThemeSkin; name: string; detail: string }> = [
  { id: 'default', name: 'Predeterminado', detail: 'Paleta actual de Nexochek' },
  { id: 'emerald-carbon', name: 'Esmeralda Ejecutivo', detail: 'Carbono · verde esmeralda' },
  { id: 'night-cobalt', name: 'Azul Noche', detail: 'Cobalto · contraste nocturno' },
  { id: 'urban-ivory', name: 'Claro Urbano', detail: 'Marfil · tonos cálidos' },
];

function NumericSettingInput({ value, onCommit, ariaLabel, id, min = 0, precision = 2 }: { value: number; onCommit: (value: number) => void; ariaLabel: string; id?: string; min?: number; precision?: number }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  return <input id={id} aria-label={ariaLabel} inputMode="decimal" value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={() => {
    const parsed = Number(draft.trim().replace(',', '.'));
    if (draft.trim() && Number.isFinite(parsed) && parsed >= min) {
      const factor = 10 ** precision;
      const normalized = Math.round(parsed * factor) / factor;
      setDraft(String(normalized));
      onCommit(normalized);
    } else setDraft(String(value));
  }} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />;
}

function OptionalNumericSettingInput({ value, onCommit, ariaLabel, placeholder }: { value?: number; onCommit: (value: number | undefined) => void; ariaLabel: string; placeholder: string }) {
  const [draft, setDraft] = useState(value === undefined ? '' : String(value));
  useEffect(() => setDraft(value === undefined ? '' : String(value)), [value]);
  return <input aria-label={ariaLabel} inputMode="decimal" placeholder={placeholder} value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={() => {
    if (!draft.trim()) {
      setDraft('');
      onCommit(undefined);
      return;
    }
    const parsed = Number(draft.trim().replace(',', '.'));
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 999_999_999_999.99) {
      const normalized = Math.round(parsed * 100) / 100;
      setDraft(String(normalized));
      onCommit(normalized);
    } else setDraft(value === undefined ? '' : String(value));
  }} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />;
}

export default function SettingsPage() {
  const { user, updateUser, signOutAll, trial } = useAuth();
  const { data, exchangeRates, updateSettings, setTheme, setSkin, exportBackup, exportCsv, resetDemo } = useFinance();
  const { settings } = data;
  const localCurrency = COUNTRIES[settings.country].currency;
  const localRateSnapshot = exchangeRates[settings.country];
  const localExchangeRate = localRateSnapshot?.rate || COUNTRIES[settings.country].initialRate;
  const selectedConfirmationSound = CONFIRMATION_SOUND_OPTIONS.find((option) => option.id === settings.confirmationSound) || CONFIRMATION_SOUND_OPTIONS[0];
  const accumulatedWorkdays = countWorkdays(data.movements);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [newPlatform, setNewPlatform] = useState({ name: '', commission: '0' });
  const [platformMessage, setPlatformMessage] = useState('');
  const [profileName, setProfileName] = useState(user?.name || '');
  const [avatarMessage, setAvatarMessage] = useState('');
  const avatarInput = useRef<HTMLInputElement>(null);
  const [referralCode, setReferralCode] = useState(() => user?.isDemo ? 'NEXO-RUTA26' : '');
  const [referralBonus, setReferralBonus] = useState(REFERRAL_BONUS_DAYS);
  const [registeredReferralCount, setRegisteredReferralCount] = useState(0);
  const [referralCount, setReferralCount] = useState(0);
  const [pendingReferralCount, setPendingReferralCount] = useState(0);
  const [planInfo, setPlanInfo] = useState({ name: 'Prueba de demostración', status: 'DEMO', detail: 'Datos locales · sin cobros activos' });
  const [securityBusy, setSecurityBusy] = useState(false);
  const [securityMessage, setSecurityMessage] = useState('');

  useEffect(() => setProfileName(user?.name || ''), [user?.name]);

  useEffect(() => {
    const client = supabase;
    if (!user || user.isDemo || !client) return;
    let active = true;
    const loadAccountDetails = async () => {
      const [{ data: code }, { count: invitedCount }, { count: rewardedCount }, { count: pendingCount }, { data: profile }, { data: subscription }] = await Promise.all([
        client.from('referral_codes').select('code,bonus_days').eq('owner_id', user.id).maybeSingle(),
        client.from('referrals').select('id', { count: 'exact', head: true }).eq('referrer_id', user.id).neq('status', 'cancelled'),
        client.from('referrals').select('id', { count: 'exact', head: true }).eq('referrer_id', user.id).eq('status', 'rewarded'),
        client.from('referrals').select('id', { count: 'exact', head: true }).eq('referrer_id', user.id).eq('status', 'pending'),
        client.from('profiles').select('plan_status').eq('id', user.id).maybeSingle(),
        client.from('user_subscriptions').select('status,ends_at,plan_id').eq('user_id', user.id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (!active) return;
      if (code?.code) setReferralCode(String(code.code));
      if (typeof code?.bonus_days === 'number') setReferralBonus(code.bonus_days);
      setRegisteredReferralCount(invitedCount || 0);
      setReferralCount(rewardedCount || 0);
      setPendingReferralCount(pendingCount || 0);
      const status = String(subscription?.status || profile?.plan_status || 'trial');
      const labels: Record<string, string> = { active: 'Plan activo', trial: 'Prueba gratuita', expired: 'Plan vencido', paused: 'Plan pausado' };
      const name = subscription?.plan_id ? String(subscription.plan_id) : status === 'trial' ? 'Prueba gratuita' : 'Acceso inicial';
      let readableName = name;
      if (subscription?.plan_id) {
        const { data: plan } = await client.from('plan_catalog').select('name').eq('id', subscription.plan_id).maybeSingle();
        if (active && plan?.name) readableName = String(plan.name);
      }
      const endsAt = subscription?.ends_at ? new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(String(subscription.ends_at))) : '';
      if (active) setPlanInfo({ name: readableName, status: labels[status] || status.toUpperCase(), detail: endsAt ? `Acceso hasta ${endsAt}` : 'Estado asociado a tu cuenta' });
    };
    void loadAccountDetails();
    return () => { active = false; };
  }, [user?.id, user?.isDemo]);

  const updatePlatform = (id: string, patch: Partial<Platform>) => updateSettings({ platforms: settings.platforms.map((platform) => platform.id === id ? { ...platform, ...patch } : platform) });
  const commitProfileName = () => { if (profileName.trim()) updateUser({ name: profileName.trim() }); };
  const addPlatform = () => {
    if (!newPlatform.name.trim()) return;
    if (settings.platforms.length >= 50) { setPlatformMessage('Llegaste al máximo de 50 empresas o canales por cuenta.'); return; }
    const platformId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    const id = `canal-${platformId}`;
    const color = platformColors[settings.platforms.length % platformColors.length];
    const platform: Platform = { id, name: newPlatform.name.trim(), color, commission: Math.min(100, Math.max(0, Number(newPlatform.commission) || 0)), cutoffDay: 0, badge: '✦', favorite: false };
    updateSettings({ platforms: [...settings.platforms, platform] });
    setPlatformMessage('Empresa personalizada agregada. Puedes fijarla con la estrella.');
    setNewPlatform({ name: '', commission: '0' });
  };

  const updateCountry = (value: CountryCode) => {
    const country = COUNTRIES[value];
    const exchangeRate = exchangeRates[value]?.rate || country.initialRate;
    const convertSetting = (amount: number) => convertCurrencyAmount(amount, settings.currency, settings.exchangeRate, country.currency, exchangeRate);
    const dailyGoal = convertSetting(settings.dailyGoal);
    const convertedPlatforms = settings.platforms.map((platform) => ({
      ...platform,
      dailyGoal: typeof platform.dailyGoal === 'number' && Number.isFinite(platform.dailyGoal)
        ? convertSetting(platform.dailyGoal)
        : undefined,
    }));
      updateSettings({
      country: value,
      currency: country.currency,
      exchangeRate,
      exchangeRateManual: false,
      dailyGoal,
      maintenanceReserveDailyAmount: convertSetting(settings.maintenanceReserveDailyAmount),
      wearCostPerKm: convertSetting(settings.wearCostPerKm),
      platforms: platformsForCountry(value, convertedPlatforms),
    });
    updateUser({ country: value, currency: country.currency });
  };

  const updateCurrency = (currency: CurrencyCode) => {
    if (currency === settings.currency) return;
    const exchangeRate = currency === 'USD'
      ? 1
      : currency === COUNTRIES[settings.country].currency
        ? exchangeRates[settings.country]?.rate || getReferenceRate(currency)
        : getReferenceRate(currency);
    const convertSetting = (amount: number) => convertCurrencyAmount(amount, settings.currency, settings.exchangeRate, currency, exchangeRate);
    const platforms = settings.platforms.map((platform) => ({
      ...platform,
      dailyGoal: typeof platform.dailyGoal === 'number' && Number.isFinite(platform.dailyGoal)
        ? convertSetting(platform.dailyGoal)
        : undefined,
    }));
    updateSettings({
      currency,
      exchangeRate,
      exchangeRateManual: false,
      dailyGoal: convertSetting(settings.dailyGoal),
      maintenanceReserveDailyAmount: convertSetting(settings.maintenanceReserveDailyAmount),
      wearCostPerKm: convertSetting(settings.wearCostPerKm),
      platforms,
    });
    updateUser({ currency });
  };

  const uploadAvatar = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { setAvatarMessage('Elige un archivo de imagen.'); return; }
    if (file.size > 1_500_000) { setAvatarMessage('La imagen debe pesar menos de 1,5 MB.'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const scale = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext('2d');
        if (!context) { setAvatarMessage('No pudimos procesar esta imagen.'); return; }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        let value = canvas.toDataURL('image/webp', 0.8);
        if (value.length > 600_000) value = canvas.toDataURL('image/jpeg', 0.68);
        updateSettings({ avatar: value });
        updateUser({ avatar: value });
        setAvatarMessage('Foto optimizada y actualizada.');
      };
      image.onerror = () => setAvatarMessage('No pudimos leer esta imagen. Prueba con otro archivo.');
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const uploadPlatformLogo = (id: string, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !file.type.startsWith('image/') || file.size > 600_000) return;
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const scale = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext('2d');
        if (!context) return;
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        let logoData = canvas.toDataURL('image/webp', 0.8);
        if (logoData.length > 850_000) logoData = canvas.toDataURL('image/png');
        if (logoData.length <= 1_000_000) updatePlatform(id, { logoData });
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const copyReferral = async () => {
    if (!referralCode) return;
    const invitation = createReferralShareUrl(referralCode);
    try { await navigator.clipboard.writeText(invitation); setCopied(true); window.setTimeout(() => setCopied(false), 1800); }
    catch { window.prompt('Copia tu enlace de invitación', invitation); }
  };

  const chooseSkin = (skin: ThemeSkin) => {
    setSkin(skin);
    if (skin === 'emerald-carbon' || skin === 'night-cobalt') setTheme('dark');
    if (skin === 'urban-ivory') setTheme('light');
  };

  const saveNotice = () => { setSaved(true); window.setTimeout(() => setSaved(false), 2200); };
  const closeAllSessions = async () => {
    if (!window.confirm('Se cerrará tu sesión actual y las demás sesiones activas. ¿Continuar?')) return;
    setSecurityBusy(true);
    setSecurityMessage('');
    try {
      const result = await signOutAll();
      if (result.error) setSecurityMessage(result.error);
    } catch {
      setSecurityMessage('No pudimos cerrar las sesiones de forma segura. Inténtalo de nuevo con conexión.');
    } finally {
      // signOutAll clears this browser's credentials even if revoking other sessions fails.
      window.location.replace('/login');
      setSecurityBusy(false);
    }
  };

  return <>
    <div className="page-heading"><div><div className="date-overline"><span className="date-pulse" />TU PERFIL, TU FORMA DE TRABAJAR</div><h1>Ajustes <span>a tu manera.</span></h1><p>Haz que Nexochek se adapte a tu realidad, no al revés.</p></div><button className="button button-soft" onClick={saveNotice}>{saved ? <Check size={16} /> : <Save size={16} />}{saved ? 'Preferencias guardadas' : 'Guardado automático'}</button></div>
    <div className="settings-layout"><aside className="settings-toc"><span className="panel-kicker">TU CUENTA</span><a href="#profile"><UserRound size={15} /> Perfil</a><a href="#region"><Globe2 size={15} /> Región y moneda</a><a href="#goals"><SlidersHorizontal size={15} /> Metas y actividad</a><a href="#platforms"><Bike size={15} /> Canales de trabajo</a><a href="#plan"><Users size={15} /> Plan y referidos</a><a href="#backup"><Cloud size={15} /> Respaldo y datos</a><a href="#appearance"><RefreshCcw size={15} /> Apariencia</a></aside><div className="settings-sections">
      <section className="panel settings-card" id="profile"><div className="settings-section-heading"><div className="settings-section-icon settings-icon-violet"><UserRound size={17} /></div><div><h2>Tu perfil</h2><p>Cómo te mostramos en tu espacio Nexochek.</p></div><span className="settings-lock"><ShieldCheck size={14} /> privado</span></div><div className="profile-settings-row"><button className="profile-avatar-edit" onClick={() => avatarInput.current?.click()} aria-label="Cambiar foto de perfil">{settings.avatar || user?.avatar ? <img src={settings.avatar || user?.avatar} alt="" draggable={false} /> : <span>{user?.name?.slice(0, 1).toUpperCase() || 'N'}</span>}<i><ImagePlus size={13} /></i></button><input ref={avatarInput} type="file" accept="image/*" className="visually-hidden" onChange={uploadAvatar} /><div><input className="profile-name-input" aria-label="Tu nombre de perfil" maxLength={120} value={profileName} onChange={(event) => setProfileName(event.target.value)} onBlur={commitProfileName} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} placeholder="Tu nombre de trabajo" /><span>{user?.email || user?.phone || 'Tu información personal se guarda en tu cuenta'}</span>{avatarMessage && <small className="settings-feedback">{avatarMessage}</small>}</div></div><div className="settings-inline-notice"><ShieldCheck size={14} /> No guardamos contraseñas de apps externas ni usamos GPS.</div></section>

      <section className="panel settings-card" id="region"><div className="settings-section-heading"><div className="settings-section-icon settings-icon-blue"><Globe2 size={17} /></div><div><h2>Región y moneda</h2><p>USD es la moneda inicial. Elige tu país y cambia la moneda cuando lo necesites.</p></div></div><div className="settings-form-grid"><div className="field-group"><label htmlFor="settings-country">País</label><select id="settings-country" value={settings.country} onChange={(event) => updateCountry(event.target.value as CountryCode)}>{(Object.entries(COUNTRIES) as [CountryCode, typeof COUNTRIES['VE']][]).map(([code, item]) => <option value={code} key={code}>{item.flag} {item.label}</option>)}</select></div><div className="field-group"><label htmlFor="settings-currency">Moneda de trabajo</label><select id="settings-currency" value={settings.currency} onChange={(event) => updateCurrency(event.target.value as CurrencyCode)}><option value="VES">VES · Bolívar venezolano</option><option value="COP">COP · Peso colombiano</option><option value="PEN">PEN · Sol peruano</option><option value="USD">USD · Dólar estadounidense</option></select></div></div><div className="exchange-rate-row"><div className="exchange-rate-icon"><RefreshCcw size={17} /></div><div className="exchange-rate-copy"><strong>Tasa local de referencia · {settings.exchangeRateManual ? 'manual' : 'oficial'}</strong><span>{settings.exchangeRateManual ? `Ajuste manual: 1 USD equivale a ${formatMoney(settings.exchangeRate, settings.currency)}.` : settings.currency === 'USD' ? `USD activo · 1 USD equivale a ${formatMoney(localExchangeRate, localCurrency)}.` : `1 USD equivale a esta cantidad de ${settings.currency}.`} {!settings.exchangeRateManual && 'Se consulta a diario; puedes corregir la tasa activa.'}</span></div><div className="exchange-input"><span>1 USD =</span>{settings.currency === 'USD' ? <strong className="exchange-rate-fixed">1</strong> : <NumericSettingInput ariaLabel="Tasa de cambio local por dólar" min={0.0001} precision={4} value={settings.exchangeRate} onCommit={(exchangeRate) => updateSettings({ exchangeRate, exchangeRateManual: true })} />}<small>{settings.currency}</small></div></div>{settings.exchangeRateManual && settings.currency !== 'USD' && <button className="exchange-rate-reset" type="button" onClick={() => updateSettings({ exchangeRate: settings.currency === localCurrency ? localExchangeRate : getReferenceRate(settings.currency), exchangeRateManual: false })}><RefreshCcw size={12} /> Usar referencia oficial</button>}<div className="exchange-footnote"><span><span className={`sync-dot${localRateSnapshot ? '' : ' sync-pending'}`} /> {settings.exchangeRateManual ? 'Tasa definida manualmente en esta cuenta.' : localRateSnapshot ? `${localRateSnapshot.source} · vigente ${formatShortDate(new Date(`${localRateSnapshot.date}T12:00:00`))}` : 'Respaldo local disponible; se actualizará al conectar.'}</span><span>{settings.currency === 'USD' ? `1 USD = ${formatMoney(localExchangeRate, localCurrency)}` : `Referencia activa: ${formatMoney(settings.exchangeRate, settings.currency)} / USD`}</span></div></section>

      <section className="panel settings-card" id="goals"><div className="settings-section-heading"><div className="settings-section-icon settings-icon-mint"><SlidersHorizontal size={17} /></div><div><h2>Metas y actividad</h2><p>Define tus objetivos y cómo se organiza tu semana.</p></div></div><div className="settings-form-grid three-settings-cols"><div className="field-group"><label htmlFor="daily-goal">Meta diaria</label><div className="settings-currency-input"><span>{settings.currency}</span><NumericSettingInput id="daily-goal" ariaLabel="Meta diaria" value={settings.dailyGoal} onCommit={(dailyGoal) => updateSettings({ dailyGoal })} /></div></div><div className="field-group"><label htmlFor="weekly-goal">Meta semanal</label><div className="settings-currency-input"><span>{settings.currency}</span><NumericSettingInput id="weekly-goal" ariaLabel="Meta semanal" value={settings.weeklyGoal} onCommit={(weeklyGoal) => updateSettings({ weeklyGoal })} /></div></div><div className="field-group"><label htmlFor="vehicle-type">Vehículo / modalidad</label><select id="vehicle-type" value={settings.vehicleType} onChange={(event) => updateSettings({ vehicleType: event.target.value })}><option>Moto</option><option>Bicicleta</option><option>Carro</option><option>Transporte público</option><option>A pie</option><option>Otro</option></select></div></div><div className="settings-form-grid three-settings-cols"><div className="field-group"><label htmlFor="week-start">Inicio de semana</label><select id="week-start" value={settings.weekStartsOn} onChange={(event) => updateSettings({ weekStartsOn: Number(event.target.value) as 0 | 1 })}><option value="1">Lunes — domingo</option><option value="0">Domingo — sábado</option></select></div><div className="field-group"><label htmlFor="week-cycle-days">Días por ciclo semanal</label><NumericSettingInput id="week-cycle-days" ariaLabel="Días por ciclo semanal" min={1} precision={0} value={settings.weekCycleDays} onCommit={(days) => updateSettings({ weekCycleDays: Math.min(31, Math.max(1, Math.round(days))) })} /></div><div className="field-group"><label htmlFor="wear-cost">Costo operativo por km <span className="optional-label">opcional</span></label><div className="settings-currency-input"><span>{settings.currency}</span><NumericSettingInput id="wear-cost" ariaLabel="Costo operativo por kilómetro" precision={4} value={settings.wearCostPerKm} onCommit={(wearCostPerKm) => updateSettings({ wearCostPerKm })} /></div></div></div><div className="field-hint goal-sync-help">Meta semanal = meta diaria × {settings.weekCycleDays} días. Cambiar cualquiera de las metas actualiza la otra.</div><div className="settings-form-grid two-settings-cols maintenance-reserve-grid"><div className="field-group"><label htmlFor="maintenance-reserve-mode">Reserva de mantenimiento</label><select id="maintenance-reserve-mode" value={settings.maintenanceReserveMode} onChange={(event) => updateSettings({ maintenanceReserveMode: event.target.value as MaintenanceReserveMode })}><option value="off">Desactivada</option><option value="percentage">Porcentaje de ingresos</option><option value="fixed">Monto fijo por jornada</option></select></div>{settings.maintenanceReserveMode === 'percentage' && <div className="field-group"><label htmlFor="maintenance-reserve-percent">Porcentaje a reservar</label><div className="settings-currency-input"><NumericSettingInput id="maintenance-reserve-percent" ariaLabel="Porcentaje de reserva de mantenimiento" min={0} precision={2} value={settings.maintenanceReservePercent} onCommit={(maintenanceReservePercent) => updateSettings({ maintenanceReservePercent: Math.min(100, maintenanceReservePercent) })} /><span>%</span></div></div>}{settings.maintenanceReserveMode === 'fixed' && <div className="field-group"><label htmlFor="maintenance-reserve-amount">Monto por jornada</label><div className="settings-currency-input"><span>{settings.currency}</span><NumericSettingInput id="maintenance-reserve-amount" ariaLabel="Monto fijo diario para mantenimiento" value={settings.maintenanceReserveDailyAmount} onCommit={(maintenanceReserveDailyAmount) => updateSettings({ maintenanceReserveDailyAmount })} /></div></div>}</div><div className="field-hint maintenance-reserve-help">{settings.maintenanceReserveMode === 'percentage' ? 'Se calcula sobre ingresos y propinas del día.' : settings.maintenanceReserveMode === 'fixed' ? 'Se aparta una vez por cada jornada con ingresos.' : 'La reserva es opcional y está desactivada.'} La ganancia libre real descuenta esta reserva. <strong>{accumulatedWorkdays} jornadas acumuladas</strong> con ingresos registrados.</div><div className="settings-form-grid two-settings-cols settings-reminder-grid"><div className="field-group"><label htmlFor="vehicle-reminder">Recordatorio del vehículo / actividad <span className="optional-label">opcional</span></label><input id="vehicle-reminder" placeholder="Ej. Cambio de aceite" value={settings.reminder} onChange={(event) => updateSettings({ reminder: event.target.value })} /></div><div className="field-group"><label htmlFor="vehicle-reminder-date">Fecha del recordatorio <span className="optional-label">opcional</span></label><input id="vehicle-reminder-date" type="date" value={settings.reminderDate} onChange={(event) => updateSettings({ reminderDate: event.target.value })} /></div></div><div className="field-hint reminder-help">La fecha aparecerá en tu vista Hoy. No compartimos tus datos con terceros.</div></section>

      <section className="panel settings-card platform-settings" id="platforms"><div className="settings-section-heading"><div className="settings-section-icon settings-icon-coral"><Bike size={17} /></div><div><h2>Canales de trabajo</h2><p>Fija accesos rápidos, ajusta comisiones o agrega una empresa personalizada.</p></div><span className="platforms-count">{settings.platforms.length} canales</span></div><div className="platform-config-list">{settings.platforms.map((platform) => <div className="platform-config-row" key={platform.id}><span className="platform-config-badge" style={{ backgroundColor: `${platform.color}18`, color: platform.color }}>{platform.logoData ? <img src={platform.logoData} alt="" draggable={false} /> : platform.badge}</span><div className="platform-config-fields"><div className="platform-main-fields"><input aria-label={`Nombre de ${platform.name}`} maxLength={80} value={platform.name} onChange={(event) => updatePlatform(platform.id, { name: event.target.value })} /><label className="color-picker-label" title="Color del canal"><input aria-label={`Color de ${platform.name}`} type="color" value={platform.color} onChange={(event) => updatePlatform(platform.id, { color: event.target.value })} /><span style={{ backgroundColor: platform.color }} /></label><label className="platform-logo-upload" title="Subir insignia"><input type="file" accept="image/*" onChange={(event) => uploadPlatformLogo(platform.id, event)} /><ImagePlus size={14} /></label></div><div className="platform-extra-fields"><label>Comisión <span><NumericSettingInput ariaLabel={`Comisión de ${platform.name}`} precision={3} value={platform.commission} onCommit={(commission) => updatePlatform(platform.id, { commission: Math.min(100, commission) })} /> %</span></label><label>Meta diaria propia <span className="platform-goal-input"><small>{settings.currency}</small><OptionalNumericSettingInput ariaLabel={`Meta diaria propia de ${platform.name}`} value={platform.dailyGoal} placeholder={String(settings.dailyGoal)} onCommit={(dailyGoal) => updatePlatform(platform.id, { dailyGoal })} /></span></label><label>Corte semanal <select aria-label={`Día de corte de ${platform.name}`} value={platform.cutoffDay} onChange={(event) => updatePlatform(platform.id, { cutoffDay: Number(event.target.value) })}>{cutoffDays.map((day, index) => <option key={day} value={index}>{day}</option>)}</select></label><label>Insignia <input aria-label={`Insignia de ${platform.name}`} maxLength={3} value={platform.badge} onChange={(event) => updatePlatform(platform.id, { badge: event.target.value })} /></label></div></div><button className={`platform-favorite${platform.favorite ? ' is-favorite' : ''}`} type="button" aria-label={platform.favorite ? `Quitar ${platform.name} de favoritos` : `Fijar ${platform.name} en favoritos`} title={platform.favorite ? 'Quitar de favoritos' : 'Fijar en favoritos'} aria-pressed={Boolean(platform.favorite)} onClick={() => updatePlatform(platform.id, { favorite: !platform.favorite })}><Star size={15} fill={platform.favorite ? 'currentColor' : 'none'} /></button><button className="platform-remove" aria-label={`Quitar canal ${platform.name}`} title={settings.platforms.length <= 1 ? 'Conserva al menos un canal de trabajo' : 'Eliminar canal'} disabled={settings.platforms.length <= 1} onClick={() => updateSettings({ platforms: settings.platforms.filter((item) => item.id !== platform.id) })}><Trash2 size={15} /></button></div>)}</div><div className="add-platform-row"><div className="add-platform-fields"><input aria-label="Nombre del nuevo canal" maxLength={80} placeholder="Nombre de la plataforma o canal" value={newPlatform.name} onChange={(event) => setNewPlatform({ ...newPlatform, name: event.target.value })} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addPlatform(); } }} /><div className="commission-add-input"><input aria-label="Comisión del nuevo canal" inputMode="decimal" placeholder="0" value={newPlatform.commission} onChange={(event) => setNewPlatform({ ...newPlatform, commission: event.target.value })} /><span>%</span></div></div><button className="button button-soft button-small" onClick={addPlatform} disabled={settings.platforms.length >= 50}><Plus size={15} /> Agregar empresa</button></div>{platformMessage && <p className="platform-feedback" role="status">{platformMessage}</p>}<div className="platform-help"><ImagePlus size={14} /> Catálogo según país. Edita nombre, color, comisión, meta diaria e insignia. Meta propia vacía usa la general; con 0 queda desactivada.</div></section>

      <section className="settings-pair"><article className="panel settings-card plan-settings protected-copy" id="plan"><div className="settings-section-heading"><div className="settings-section-icon settings-icon-violet"><WalletCards size={17} /></div><div><h2>Tu plan y referidos</h2><p>Comparte claridad con tu gente.</p></div></div><div className="plan-status-card"><span className="plan-status-mark"><BadgeCheck size={18} /></span><div><strong>{planInfo.name}</strong><span>{planInfo.detail}</span></div><span className="plan-active-pill">{planInfo.status}</span></div><div className="referral-code-card"><div><span>Tu código de invitación</span><strong>{referralCode || 'Cargando…'}</strong></div><button className="icon-button" onClick={() => { void copyReferral(); }} disabled={!referralCode} aria-label="Copiar enlace de invitación" title={copied ? 'Enlace copiado' : 'Copiar enlace de invitación'}>{copied ? <Check size={16} /> : <Copy size={16} />}</button></div><p className="referral-bonus-note"><Users size={14} /><span><strong>{registeredReferralCount} {registeredReferralCount === 1 ? 'invitado registrado' : 'invitados registrados'}</strong> · {referralCount} con recompensa{pendingReferralCount ? ` · ${pendingReferralCount} en validación` : ''} · {referralBonus} días por referido calificado.</span></p><p className="referral-qualification-note">Se requieren 5 movimientos nuevos de 1+ unidad, 3 ingresos (5+ unidades), tres fechas UTC y 48 horas. No se premian cuentas de una misma instalación.</p><Link className="settings-inline-link" to="/app/activate">Activar Pase Pago <ArrowUpRight size={14} /></Link></article>
        <article className="panel settings-card backup-settings" id="backup"><div className="settings-section-heading"><div className="settings-section-icon settings-icon-blue"><Cloud size={17} /></div><div><h2>Respaldo y datos</h2><p>Una copia de tus registros, en tus manos.</p></div></div><div className="backup-state"><span className="backup-cloud"><Cloud size={17} /></span><div><strong>{user?.isDemo ? 'Modo local activo' : 'Sincronización en la nube'}</strong><span>{user?.isDemo ? 'Esta prueba se guarda en este dispositivo.' : 'Datos asociados a tu cuenta segura.'}</span></div><span className={`backup-indicator${user?.isDemo ? ' backup-local' : ''}`} /></div><div className="backup-export-actions"><button className="button button-outline full-width" type="button" onClick={exportBackup}><ArrowDownToLine size={15} /> Descargar respaldo JSON</button><button className="button button-outline full-width" type="button" onClick={exportCsv}><FileSpreadsheet size={15} /> Exportar movimientos CSV</button></div>{user?.isDemo && <button className="settings-reset-link" onClick={() => { if (window.confirm('¿Restablecer los movimientos de demostración?')) resetDemo(); }}><RefreshCcw size={13} /> Restablecer datos demo</button>}</article></section>

      <section className="panel settings-card appearance-settings" id="appearance">
        <div className="settings-section-heading"><div className="settings-section-icon settings-icon-violet"><Palette size={17} /></div><div><h2>Apariencia</h2><p>Elige una paleta completa. El modo día/noche se conserva en el botón superior.</p></div></div>
        <div className="theme-skin-grid" role="group" aria-label="Skins de Nexochek">
          {themeSkins.map((skin) => <button className={`theme-skin-choice${data.skin === skin.id ? ' active' : ''}`} type="button" key={skin.id} aria-pressed={data.skin === skin.id} onClick={() => chooseSkin(skin.id)}>
            <span className={`theme-skin-preview skin-preview-${skin.id}`} aria-hidden="true"><i /><i /><i /><b /></span>
            <span className="theme-skin-copy"><strong>{skin.name}</strong><small>{skin.detail}</small></span>
            {data.skin === skin.id && <Check size={17} aria-hidden="true" />}
          </button>)}
        </div>
        <div className="settings-preference-list">
          <div className="settings-preference-row settings-preference-row--confirmation-sound">
            <span className="settings-preference-icon"><Volume2 size={17} /></span>
            <span className="settings-preference-copy"><strong>Tono de confirmación</strong><small>Al registrar ingresos o gastos desde el teclado numérico o el formulario.</small></span>
            <button className={`preference-switch${settings.soundOnRegister ? ' is-on' : ''}`} type="button" role="switch" aria-checked={settings.soundOnRegister} aria-label="Activar tono de confirmación" onClick={() => updateSettings({ soundOnRegister: !settings.soundOnRegister })}><span /></button>
            {settings.soundOnRegister && <select className="confirmation-sound-select" aria-label="Seleccionar tono de confirmación" value={selectedConfirmationSound.id} onChange={(event) => {
              const soundId = event.currentTarget.value;
              if (!isConfirmationSound(soundId)) return;
              updateSettings({ confirmationSound: soundId });
              playConfirmationSound(soundId);
            }}>
              {CONFIRMATION_SOUND_OPTIONS.map((option) => <option value={option.id} key={option.id}>{option.name}</option>)}
            </select>}
          </div>
          <div className="settings-preference-row">
            <span className="settings-preference-icon settings-preference-sparkle"><Sparkles size={17} /></span>
            <span className="settings-preference-copy"><strong>Frases diarias</strong><small>Frase del día en el menú lateral. Usa el archivo original de frases del proyecto.</small></span>
            <button className={`preference-switch${settings.dailyPhrasesEnabled ? ' is-on' : ''}`} type="button" role="switch" aria-checked={settings.dailyPhrasesEnabled} aria-label="Mostrar frases diarias" onClick={() => updateSettings({ dailyPhrasesEnabled: !settings.dailyPhrasesEnabled })}><span /></button>
          </div>
          <SettingsNoticePreferences />
        </div>
        <div className="settings-inline-notice"><Globe2 size={14} /> Nexochek está optimizada para móvil, tablet, laptop, PC y pantallas grandes.</div>
      </section>
      <PaymentAdminSettings />
      <SecuritySeal />
      <div className="settings-security"><ShieldCheck size={15} /><span>{user?.isDemo ? 'La cuenta demo se guarda solo en este dispositivo.' : `La seguridad de tu cuenta NexoCheck se valida en el servidor, con una sola sesión activa${trial?.deviceRegistered ? ' y este equipo registrado como activo' : ''}${trial?.status === 'active' && trial.remainingDays !== null ? `. Te quedan ${trial.remainingDays} ${trial.remainingDays === 1 ? 'día' : 'días'} de prueba` : ''}.`}</span><Link to="/privacidad">Privacidad <ChevronDown size={12} /></Link>{!user?.isDemo && <button className="session-revoke-button" type="button" disabled={securityBusy} onClick={closeAllSessions}><LogOut size={13} />{securityBusy ? 'Cerrando…' : 'Cerrar sesiones activas'}</button>}{securityMessage && <span className="security-feedback" role="alert">{securityMessage}</span>}</div>
    </div></div>

  </>;
}
