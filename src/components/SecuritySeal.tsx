const TRUST_STATEMENT = 'Conexión Cifrada TLS/HTTPS • Cero Rastreo GPS • Datos Protegidos por Usuario';

export function SecuritySeal() {
  return (
    <p className="security-seal" aria-label={TRUST_STATEMENT}>
      {TRUST_STATEMENT}
    </p>
  );
}
