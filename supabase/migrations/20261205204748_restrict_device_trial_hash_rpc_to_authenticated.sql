-- Supabase grants EXECUTE to service_role by default; the public RPC is
-- intentionally restricted to authenticated sessions only.
revoke all on function public.nexochek_claim_device_trial_with_hash(uuid, text, text, text)
  from public, anon, service_role;

grant execute on function public.nexochek_claim_device_trial_with_hash(uuid, text, text, text)
  to authenticated;
