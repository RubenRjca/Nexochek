-- Keep both pseudonymous-hash tables private even to the API service role.
-- The SECURITY DEFINER RPC remains the only application access path.
revoke all on table public.device_trial_hashes, public.device_trial_hash_consents
  from public, anon, authenticated, service_role;
