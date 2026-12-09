-- Règles fiscales VERSIONNÉES — valeurs INDICATIVES à confirmer (needs_confirmation = true).
-- Pour mettre à jour un barème : INSÉRER une nouvelle version avec une nouvelle valid_from (ne pas écraser l'historique).
insert into public.tax_rule_versions (id, country, legal_statuses, tax_regime, activity, valid_from, valid_to, contribution_rate_pct, label, source, needs_confirmation) values
 ('fr-micro-vente-2024',    'FR', array['micro_entrepreneur','ei'], 'micro', 'vente_marchandises',  '2024-01-01', null, 12.30, 'Micro — vente de marchandises',       'Barème URSSAF publié (à confirmer)', true),
 ('fr-micro-services-2024', 'FR', array['micro_entrepreneur','ei'], 'micro', 'prestation_services', '2024-01-01', null, 21.20, 'Micro — prestations de services (BIC)', 'Barème URSSAF publié (à confirmer)', true),
 ('fr-micro-liberal-2024',  'FR', array['micro_entrepreneur','ei'], 'micro', 'liberal',             '2024-01-01', null, 24.60, 'Micro — profession libérale (BNC)',    'Barème URSSAF publié (à confirmer)', true),
 ('fr-micro-artisan-2024',  'FR', array['micro_entrepreneur','ei'], 'micro', 'artisan',             '2024-01-01', null, 21.20, 'Micro — artisan (BIC services)',       'Barème URSSAF publié (à confirmer)', true)
on conflict (id) do nothing;
