-- ============================================================================
-- supabase/seed.sql
-- Realistic, clearly fictional demo data exercising every module, as
-- required before Phase 1 is considered done. Run after the migrations
-- (see scripts/run_migrations.sh for local dev, or `supabase db reset` on
-- a real Supabase project, which runs this file automatically).
--
-- This file drives every mutation through the same RPC functions the app
-- uses (fn_assign_worker, fn_record_payment, fn_issue_invoice, ...) rather
-- than raw INSERTs into cached/derived columns, so seeding this data is
-- itself a first end-to-end test of the transactional layer.
-- ============================================================================

do $$
declare
  v_org uuid;
  v_user_arjun uuid; v_user_priya uuid; v_user_suresh uuid; v_user_kavita uuid; v_user_ramesh uuid;
  v_cust_tarang uuid; v_cust_horizon uuid; v_cust_nextgen uuid; v_cust_bluewave uuid;
  v_proj_tarang_active uuid; v_proj_horizon_atrisk uuid; v_proj_nextgen_upcoming uuid; v_proj_tarang_completed uuid;
  v_acct_cash uuid; v_acct_bank uuid; v_acct_upi uuid;
  v_cat_salaries uuid; v_cat_tools uuid; v_cat_materials uuid; v_cat_food uuid; v_cat_fuel uuid;
  v_cat_groceries uuid; v_cat_taxi uuid; v_cat_transport uuid; v_cat_accommodation uuid; v_cat_rent uuid;
  v_cat_utilities uuid; v_cat_office uuid; v_cat_repairs uuid; v_cat_vendor uuid; v_cat_compliance uuid;
  v_cat_recurring uuid; v_cat_nonrecurring uuid; v_cat_misc uuid;
  v_vendor_safety uuid; v_vendor_tools uuid; v_vendor_materials uuid; v_vendor_transport uuid;
  v_emp_ids uuid[] := '{}';
  v_emp_id uuid;
  v_names text[] := array[
    'Ramesh Kumar','Suresh Yadav','Vijay Singh','Anil Sharma','Manoj Verma','Rajesh Gupta',
    'Sanjay Mishra','Deepak Joshi','Ashok Pandey','Vikram Chauhan','Naveen Reddy','Prakash Nair',
    'Mahesh Patil','Ganesh Shinde','Santosh More','Ravi Kulkarni','Dinesh Jadhav','Sunil Pawar',
    'Arun Deshmukh','Kiran Bhosale','Yogesh Salunkhe','Nitin Gaikwad','Pankaj Thakur','Rakesh Chavan'
  ];
  v_trades text[] := array[
    'electrician','plumber','fitter','welder','helper','technician','supervisor',
    'electrician','fitter','welder','helper','helper',
    'plumber','technician','welder','fitter','helper','electrician',
    'supervisor','helper','fitter','welder','technician','helper'
  ];
  v_wage_methods text[] := array[
    'daily','daily','daily','daily','daily','monthly',
    'hourly','daily','hourly','daily','daily','daily',
    'daily','monthly','hourly','daily','daily','daily',
    'monthly','daily','hourly','daily','monthly','daily'
  ];
  v_rates numeric[] := array[
    850,800,900,950,600,28000,
    120,880,130,920,610,590,
    820,26000,135,910,605,860,
    32000,595,125,905,27000,600
  ];
  i int;
  v_assignment_id uuid;
  v_day date;
  v_status text;
  v_quotation_id uuid;
  v_invoice_id uuid;
  v_invoice2_id uuid;
  v_invoice3_id uuid;
  v_payroll_period_id uuid;
  v_entry_id uuid;
  v_advance_id uuid;
  v_emp_advance_id uuid;
  v_item_welder uuid; v_item_drill uuid; v_item_helmet uuid; v_item_cement uuid; v_item_steel uuid;
  v_item_generator uuid; v_item_van uuid; v_item_grinder uuid; v_item_scaffold uuid; v_item_safety_shoes uuid;
  v_po_id uuid;
  v_lead_id uuid;
  v_doc_id uuid;
  v_lead_won_id uuid;
  v_cust_metro uuid;
  v_proj_metro uuid;
begin

  ----------------------------------------------------------------------------
  -- Organization + settings
  ----------------------------------------------------------------------------
  insert into organizations (name) values ('Shree Balaji Manpower & Projects Pvt. Ltd.') returning id into v_org;

  insert into company_settings (
    organization_id, legal_name, display_name, address_line1, address_line2, city, state, state_code, pincode,
    gstin, pan, phone, email, website, bank_name, bank_account_name, bank_account_no, bank_ifsc, bank_branch, upi_id,
    authorised_signatory_name, authorised_signatory_designation, default_gst_rate
  ) values (
    v_org, 'Shree Balaji Manpower & Projects Private Limited', 'Shree Balaji Manpower & Projects',
    'Plot No. 47, MIDC Industrial Area', 'Near Kalyan Phata', 'Kalyan', 'Maharashtra', '27', '421301',
    '27AABCS1234A1Z5', 'AABCS1234A', '+91 98200 12345', 'accounts@shreebalajimp.example', 'https://shreebalajimp.example',
    'HDFC Bank', 'Shree Balaji Manpower & Projects Pvt Ltd', '50200012345678', 'HDFC0001234', 'Kalyan Branch', 'shreebalaji@hdfcbank',
    'Arjun Mehta', 'Director', 18.00
  );

  ----------------------------------------------------------------------------
  -- Five users with equal access
  ----------------------------------------------------------------------------
  insert into auth.users (email, raw_user_meta_data) values
    ('arjun.mehta@shreebalajimp.example', jsonb_build_object('organization_id', v_org, 'display_name', 'Arjun Mehta'))
    returning id into v_user_arjun;
  insert into auth.users (email, raw_user_meta_data) values
    ('priya.nair@shreebalajimp.example', jsonb_build_object('organization_id', v_org, 'display_name', 'Priya Nair'))
    returning id into v_user_priya;
  insert into auth.users (email, raw_user_meta_data) values
    ('suresh.iyer@shreebalajimp.example', jsonb_build_object('organization_id', v_org, 'display_name', 'Suresh Iyer'))
    returning id into v_user_suresh;
  insert into auth.users (email, raw_user_meta_data) values
    ('kavita.rao@shreebalajimp.example', jsonb_build_object('organization_id', v_org, 'display_name', 'Kavita Rao'))
    returning id into v_user_kavita;
  insert into auth.users (email, raw_user_meta_data) values
    ('ramesh.pillai@shreebalajimp.example', jsonb_build_object('organization_id', v_org, 'display_name', 'Ramesh Pillai'))
    returning id into v_user_ramesh;

  -- Since 0020 the auth trigger only creates a profile for the very first user.
  insert into profiles (id, organization_id, display_name, email, role)
  select id, v_org, raw_user_meta_data->>'display_name', email, 'admin'
  from auth.users
  where id in (v_user_arjun, v_user_priya, v_user_suresh, v_user_kavita, v_user_ramesh)
  on conflict (id) do nothing;

  update profiles set phone = '+91 90000 00001' where id = v_user_arjun;
  update profiles set phone = '+91 90000 00002' where id = v_user_priya;
  update profiles set phone = '+91 90000 00003' where id = v_user_suresh;
  update profiles set phone = '+91 90000 00004' where id = v_user_kavita;
  update profiles set phone = '+91 90000 00005' where id = v_user_ramesh;

  ----------------------------------------------------------------------------
  -- Expense categories (spec's required list)
  ----------------------------------------------------------------------------
  insert into expense_categories (organization_id, name, is_system) values (v_org, 'Salaries and Wages', true) returning id into v_cat_salaries;
  insert into expense_categories (organization_id, name, is_system) values (v_org, 'Tools and Equipment', true) returning id into v_cat_tools;
  insert into expense_categories (organization_id, name, is_system) values (v_org, 'Materials and Consumables', true) returning id into v_cat_materials;
  insert into expense_categories (organization_id, name, is_system) values (v_org, 'Food and Worker Meals', true) returning id into v_cat_food;
  insert into expense_categories (organization_id, name, is_system) values (v_org, 'Fuel', true) returning id into v_cat_fuel;
  insert into expense_categories (organization_id, name, is_system) values (v_org, 'Groceries', true) returning id into v_cat_groceries;
  insert into expense_categories (organization_id, name, is_system) values (v_org, 'Taxi and Local Travel', true) returning id into v_cat_taxi;
  insert into expense_categories (organization_id, name, is_system) values (v_org, 'Vehicle / Transport', true) returning id into v_cat_transport;
  insert into expense_categories (organization_id, name, is_system) values (v_org, 'Accommodation', true) returning id into v_cat_accommodation;
  insert into expense_categories (organization_id, name, is_system) values (v_org, 'Rent', true) returning id into v_cat_rent;
  insert into expense_categories (organization_id, name, is_system) values (v_org, 'Utilities', true) returning id into v_cat_utilities;
  insert into expense_categories (organization_id, name, is_system) values (v_org, 'Office Costs', true) returning id into v_cat_office;
  insert into expense_categories (organization_id, name, is_system) values (v_org, 'Repairs and Maintenance', true) returning id into v_cat_repairs;
  insert into expense_categories (organization_id, name, is_system) values (v_org, 'Vendor / Subcontractor Payments', true) returning id into v_cat_vendor;
  insert into expense_categories (organization_id, name, is_system) values (v_org, 'Compliance / Fees', true) returning id into v_cat_compliance;
  insert into expense_categories (organization_id, name, is_system) values (v_org, 'Recurring Expenses', true) returning id into v_cat_recurring;
  insert into expense_categories (organization_id, name, is_system) values (v_org, 'Non-recurring Expenses', true) returning id into v_cat_nonrecurring;
  insert into expense_categories (organization_id, name, is_system, is_miscellaneous) values (v_org, 'Miscellaneous', true, true) returning id into v_cat_misc;

  ----------------------------------------------------------------------------
  -- Financial accounts
  ----------------------------------------------------------------------------
  insert into financial_accounts (organization_id, name, account_type, opening_balance, current_balance, created_by)
    values (v_org, 'Cash in Hand', 'cash', 50000, 50000, v_user_priya) returning id into v_acct_cash;
  insert into financial_accounts (organization_id, name, account_type, account_number, ifsc, opening_balance, current_balance, created_by)
    values (v_org, 'HDFC Bank - Current A/C', 'bank', '50200012345678', 'HDFC0001234', 2500000, 2500000, v_user_priya) returning id into v_acct_bank;
  insert into financial_accounts (organization_id, name, account_type, opening_balance, current_balance, created_by)
    values (v_org, 'Company UPI', 'upi', 25000, 25000, v_user_priya) returning id into v_acct_upi;

  ----------------------------------------------------------------------------
  -- Vendors
  ----------------------------------------------------------------------------
  insert into vendors (organization_id, legal_name, display_name, contact_person, phone, email, gstin, materials_services_supplied, created_by, updated_by)
    values (v_org, 'SafeGuard Safety Equipment Pvt Ltd', 'SafeGuard Safety Equipment', 'Meena Kulkarni', '+91 98220 11111', 'sales@safeguard.example', '27AACCS5678B1Z1', 'PPE, safety gear', v_user_ramesh, v_user_ramesh)
    returning id into v_vendor_safety;
  insert into vendors (organization_id, legal_name, display_name, contact_person, phone, email, gstin, materials_services_supplied, created_by, updated_by)
    values (v_org, 'Bharat Tools & Hardware', 'Bharat Tools & Hardware', 'Ravi Shah', '+91 98220 22222', 'orders@bharattools.example', '27AACCB4321C1Z9', 'Tools, hardware', v_user_ramesh, v_user_ramesh)
    returning id into v_vendor_tools;
  insert into vendors (organization_id, legal_name, display_name, contact_person, phone, email, gstin, materials_services_supplied, created_by, updated_by)
    values (v_org, 'Om Sai Building Materials', 'Om Sai Building Materials', 'Ganesh Patil', '+91 98220 33333', 'omsai.materials@example.com', '27AACCO8765D1Z4', 'Cement, steel, construction materials', v_user_ramesh, v_user_ramesh)
    returning id into v_vendor_materials;
  insert into vendors (organization_id, legal_name, display_name, contact_person, phone, email, materials_services_supplied, created_by, updated_by)
    values (v_org, 'Reliable Transport Services', 'Reliable Transport', 'Asif Khan', '+91 98220 44444', 'reliable.transport@example.com', 'Vehicle hire, logistics', v_user_ramesh, v_user_ramesh)
    returning id into v_vendor_transport;

  ----------------------------------------------------------------------------
  -- Customers (fictional, Tata-like / HP-like as the spec asks for)
  ----------------------------------------------------------------------------
  insert into customers (organization_id, legal_name, display_name, gstin, pan, billing_address_line1, billing_city, billing_state, billing_state_code, billing_pincode, payment_terms_days, credit_period_days, created_by, updated_by)
    values (v_org, 'Tarang Steel & Energy Limited', 'Tarang Steel & Energy', '27TARNG1234A1Z5', 'TARNG1234A', 'Plot 12, Steel Complex, Taloja MIDC', 'Navi Mumbai', 'Maharashtra', '27', '410208', 30, 45, v_user_arjun, v_user_arjun)
    returning id into v_cust_tarang;
  insert into customers (organization_id, legal_name, display_name, gstin, pan, billing_address_line1, billing_city, billing_state, billing_state_code, billing_pincode, payment_terms_days, credit_period_days, created_by, updated_by)
    values (v_org, 'Horizon Petro Industries Pvt. Ltd.', 'Horizon Petro Industries', '24HORIZ5678B1Z2', 'HORIZ5678B', 'Refinery Road, GIDC Estate', 'Vadodara', 'Gujarat', '24', '390003', 45, 60, v_user_arjun, v_user_arjun)
    returning id into v_cust_horizon;
  insert into customers (organization_id, legal_name, display_name, gstin, pan, billing_address_line1, billing_city, billing_state, billing_state_code, billing_pincode, payment_terms_days, credit_period_days, created_by, updated_by)
    values (v_org, 'NextGen Realty Developers Pvt. Ltd.', 'NextGen Realty Developers', '27NXGEN9988C1Z7', 'NXGEN9988C', 'Tower A, Business Bay, BKC', 'Mumbai', 'Maharashtra', '27', '400051', 30, 30, v_user_arjun, v_user_arjun)
    returning id into v_cust_nextgen;
  insert into customers (organization_id, legal_name, display_name, gstin, pan, billing_address_line1, billing_city, billing_state, billing_state_code, billing_pincode, payment_terms_days, credit_period_days, created_by, updated_by)
    values (v_org, 'BlueWave Textiles Limited', 'BlueWave Textiles', '27BLUEW4455D1Z3', 'BLUEW4455D', 'Textile Park, MIDC Bhiwandi', 'Bhiwandi', 'Maharashtra', '27', '421302', 30, 30, v_user_arjun, v_user_arjun)
    returning id into v_cust_bluewave;

  insert into customer_contacts (organization_id, customer_id, name, designation, phone, email, is_primary)
    values (v_org, v_cust_tarang, 'Rohit Kapoor', 'Plant Manager', '+91 99000 11111', 'rohit.kapoor@tarangsteel.example', true);
  insert into customer_contacts (organization_id, customer_id, name, designation, phone, email, is_primary)
    values (v_org, v_cust_horizon, 'Neha Desai', 'Procurement Head', '+91 99000 22222', 'neha.desai@horizonpetro.example', true);
  insert into customer_contacts (organization_id, customer_id, name, designation, phone, email, is_primary)
    values (v_org, v_cust_nextgen, 'Aditya Rane', 'Site Engineer', '+91 99000 33333', 'aditya.rane@nextgenrealty.example', true);

  ----------------------------------------------------------------------------
  -- Leads across pipeline stages, incl. one already won (linked below) and one lost
  ----------------------------------------------------------------------------
  insert into leads (organization_id, company_name, contact_person, phone, email, city, state, source, service_required, estimated_value, expected_start_date, assigned_to, stage, next_follow_up_date, created_by, updated_by)
    values (v_org, 'Konkan Coastal Infra Ltd.', 'Vivek Sawant', '+91 98111 00001', 'vivek@konkaninfra.example', 'Ratnagiri', 'Maharashtra', 'Referral', 'manpower', 850000, current_date + 30, v_user_suresh, 'new_lead', current_date + 3, v_user_suresh, v_user_suresh);
  insert into leads (organization_id, company_name, contact_person, phone, email, city, state, source, service_required, estimated_value, expected_start_date, assigned_to, stage, next_follow_up_date, created_by, updated_by)
    values (v_org, 'Sahyadri Food Processing Pvt Ltd', 'Meenal Kale', '+91 98111 00002', 'meenal@sahyadrifood.example', 'Nashik', 'Maharashtra', 'Website enquiry', 'maintenance', 420000, current_date + 20, v_user_kavita, 'contacted', current_date + 5, v_user_kavita, v_user_kavita);
  insert into leads (organization_id, company_name, contact_person, phone, email, city, state, source, service_required, estimated_value, expected_start_date, assigned_to, stage, next_follow_up_date, created_by, updated_by)
    values (v_org, 'Pune Metro Allied Works', 'Sameer Joshi', '+91 98111 00003', 'sameer@punemetroallied.example', 'Pune', 'Maharashtra', 'Trade show', 'hybrid', 3200000, current_date + 45, v_user_arjun, 'requirement_received', current_date + 7, v_user_arjun, v_user_arjun);
  insert into leads (organization_id, company_name, contact_person, phone, email, city, state, source, service_required, estimated_value, expected_start_date, assigned_to, stage, next_follow_up_date, created_by, updated_by)
    values (v_org, 'Deccan Cold Chain Logistics', 'Farid Shaikh', '+91 98111 00004', 'farid@deccancoldchain.example', 'Aurangabad', 'Maharashtra', 'Referral', 'fixed_project', 1650000, current_date + 15, v_user_suresh, 'quotation_sent', current_date + 2, v_user_suresh, v_user_suresh)
    returning id into v_lead_id;
  insert into leads (organization_id, company_name, contact_person, phone, email, city, state, source, service_required, estimated_value, expected_start_date, assigned_to, stage, lost_reason, created_by, updated_by)
    values (v_org, 'Konkan Marine Engineering', 'Dilip Bhagat', '+91 98111 00005', 'dilip@konkanmarine.example', 'Alibaug', 'Maharashtra', 'Cold call', 'manpower', 500000, current_date - 10, v_user_ramesh, 'lost', 'Went with a lower-cost local contractor', v_user_ramesh, v_user_ramesh);
  insert into leads (organization_id, company_name, contact_person, phone, email, city, state, source, service_required, estimated_value, expected_start_date, assigned_to, stage, next_follow_up_date, created_by, updated_by)
    values (v_org, 'Om Precision Engineering Works', 'Suhas Kelkar', '+91 98111 00006', 'suhas@omprecision.example', 'Pune', 'Maharashtra', 'Referral', 'manpower', 275000, current_date + 10, v_user_kavita, 'on_hold', current_date + 14, v_user_kavita, v_user_kavita);

  insert into sales_activities (organization_id, lead_id, activity_type, subject, notes, activity_date, created_by)
    values (v_org, v_lead_id, 'site_visit', 'Site survey at Aurangabad cold-storage facility', 'Discussed staffing needs for 3-month contract', now() - interval '5 days', v_user_suresh);
  insert into sales_activities (organization_id, lead_id, activity_type, subject, notes, activity_date, due_date, created_by)
    values (v_org, v_lead_id, 'follow_up_task', 'Confirm quotation received', 'Call to check on Deccan Cold Chain quotation status', now(), current_date + 2, v_user_suresh);

  ----------------------------------------------------------------------------
  -- One lead taken all the way to Won, exercising the "create a customer
  -- and project from the same lead data without duplicate entry" flow
  -- (spec section 2) via fn_convert_lead_to_customer + fn_mark_lead_won.
  ----------------------------------------------------------------------------
  insert into leads (organization_id, company_name, contact_person, phone, email, address, city, state, pincode, source, service_required, estimated_value, expected_start_date, assigned_to, stage, created_by, updated_by)
    values (v_org, 'Metro Green Facility Services', 'Anita Kulkarni', '+91 98111 00007', 'anita@metrogreenfs.example', 'Unit 4, Green Business Park', 'Thane', 'Maharashtra', '400604', 'Referral', 'maintenance', 380000, current_date + 12, v_user_arjun, 'negotiation', v_user_arjun, v_user_arjun)
    returning id into v_lead_won_id;
  select fn_convert_lead_to_customer(v_lead_won_id, v_user_arjun) into v_cust_metro;
  insert into projects (
    organization_id, project_code, project_name, customer_id, site_address, site_city, site_state, site_pincode,
    place_of_supply_state, project_type, description, status, priority, start_date, planned_end_date,
    project_manager_id, contract_value_excl_gst, gst_rate, planned_budget, billing_method, payment_terms, created_by, updated_by
  ) values (
    v_org, 'PRJ-2026-0004', 'Metro Green - Facility Maintenance Contract', v_cust_metro, 'Unit 4, Green Business Park', 'Thane', 'Maharashtra', '400604',
    'Maharashtra', 'maintenance', 'Ongoing facility maintenance staffing, pre-filled from the won lead', 'draft', 'low', current_date + 12, current_date + 375,
    v_user_suresh, 380000, 18, 300000, 'monthly', 'Monthly invoicing, 30-day terms', v_user_arjun, v_user_arjun
  ) returning id into v_proj_metro;
  perform fn_mark_lead_won(v_lead_won_id, v_cust_metro, v_proj_metro, v_user_arjun);

  ----------------------------------------------------------------------------
  -- Projects: upcoming, active, at-risk, completed
  ----------------------------------------------------------------------------
  insert into projects (
    organization_id, project_code, project_name, customer_id, site_address, site_city, site_state, site_pincode,
    place_of_supply_state, project_type, description, status, priority, contract_number, contract_date,
    start_date, planned_end_date, project_manager_id, contract_value_excl_gst, gst_rate, planned_budget,
    billing_method, payment_terms, created_by, updated_by
  ) values (
    v_org, 'PRJ-2026-0001', 'Tarang Steel - Turbine Hall Manpower Supply', v_cust_tarang, 'Steel Complex, Taloja MIDC', 'Navi Mumbai', 'Maharashtra', '410208',
    'Maharashtra', 'manpower_supply', 'Ongoing manpower supply for turbine hall maintenance and fabrication work', 'active', 'high', 'TSE/CW/2026/014', current_date - 75,
    current_date - 70, current_date + 110, v_user_suresh, 4200000, 18, 3300000,
    'monthly', 'Monthly invoicing, payment within 30 days', v_user_arjun, v_user_arjun
  ) returning id into v_proj_tarang_active;

  insert into projects (
    organization_id, project_code, project_name, customer_id, site_address, site_city, site_state, site_pincode,
    place_of_supply_state, project_type, description, status, priority, contract_number, contract_date,
    start_date, planned_end_date, project_manager_id, contract_value_excl_gst, gst_rate, planned_budget,
    billing_method, payment_terms, created_by, updated_by
  ) values (
    v_org, 'PRJ-2026-0002', 'Horizon Petro - Pipeline Fabrication Project', v_cust_horizon, 'Refinery Road, GIDC Estate', 'Vadodara', 'Gujarat', '390003',
    'Gujarat', 'hybrid', 'Fabrication and installation of process pipeline, billed as a fixed contract plus supplied labour', 'at_risk', 'critical', 'HPI/PIPE/2026/009', current_date - 100,
    current_date - 95, current_date - 5, v_user_suresh, 6800000, 18, 5200000,
    'milestone', 'Milestone-based invoicing, 45-day payment terms', v_user_arjun, v_user_arjun
  ) returning id into v_proj_horizon_atrisk;

  insert into projects (
    organization_id, project_code, project_name, customer_id, site_address, site_city, site_state, site_pincode,
    place_of_supply_state, project_type, description, status, priority, contract_number, contract_date,
    start_date, planned_end_date, project_manager_id, contract_value_excl_gst, gst_rate, planned_budget,
    billing_method, payment_terms, created_by, updated_by
  ) values (
    v_org, 'PRJ-2026-0003', 'NextGen Realty - Phase 2 Site Contract', v_cust_nextgen, 'Business Bay, BKC', 'Mumbai', 'Maharashtra', '400051',
    'Maharashtra', 'milestone', 'Phase 2 electrical and plumbing fit-out for a 12-floor commercial tower', 'upcoming', 'medium', 'NXG/P2/2026/003', current_date + 5,
    current_date + 20, current_date + 200, v_user_suresh, 5100000, 18, 3900000,
    'milestone', 'Milestone-based invoicing, 30-day payment terms', v_user_arjun, v_user_arjun
  ) returning id into v_proj_nextgen_upcoming;

  insert into projects (
    organization_id, project_code, project_name, customer_id, site_address, site_city, site_state, site_pincode,
    place_of_supply_state, project_type, description, status, priority, contract_number, contract_date,
    start_date, planned_end_date, actual_end_date, project_manager_id, contract_value_excl_gst, gst_rate, planned_budget,
    billing_method, payment_terms, progress_percent, created_by, updated_by
  ) values (
    v_org, 'PRJ-2025-0011', 'Tarang Steel - Annual Maintenance Shutdown 2025', v_cust_tarang, 'Steel Complex, Taloja MIDC', 'Navi Mumbai', 'Maharashtra', '410208',
    'Maharashtra', 'maintenance', 'Annual shutdown maintenance manpower and materials', 'completed', 'medium', 'TSE/AMC/2025/031', '2025-11-01',
    '2025-11-10', '2025-12-05', '2025-12-03', v_user_suresh, 980000, 18, 820000,
    'fixed', 'Payment within 30 days of completion', 100, v_user_arjun, v_user_arjun
  ) returning id into v_proj_tarang_completed;

  -- Staffing requirements + milestones + progress
  insert into project_staffing_requirements (organization_id, project_id, trade, required_count) values
    (v_org, v_proj_tarang_active, 'electrician', 3), (v_org, v_proj_tarang_active, 'fitter', 3),
    (v_org, v_proj_tarang_active, 'helper', 4), (v_org, v_proj_tarang_active, 'supervisor', 1),
    (v_org, v_proj_horizon_atrisk, 'welder', 4), (v_org, v_proj_horizon_atrisk, 'fitter', 3),
    (v_org, v_proj_horizon_atrisk, 'helper', 3), (v_org, v_proj_horizon_atrisk, 'technician', 1);

  insert into project_milestones (organization_id, project_id, title, planned_date, actual_date, status, sequence, weight_percent, created_by) values
    (v_org, v_proj_horizon_atrisk, 'Pipe spool fabrication complete', current_date - 60, current_date - 55, 'completed', 1, 30, v_user_suresh),
    (v_org, v_proj_horizon_atrisk, 'Site installation - Phase 1', current_date - 20, null, 'delayed', 2, 40, v_user_suresh),
    (v_org, v_proj_horizon_atrisk, 'Hydro testing and handover', current_date + 20, null, 'pending', 3, 30, v_user_suresh),
    (v_org, v_proj_tarang_active, 'Monthly manpower review - Month 1', current_date - 40, current_date - 40, 'completed', 1, 50, v_user_suresh),
    (v_org, v_proj_tarang_active, 'Monthly manpower review - Month 2', current_date - 10, current_date - 10, 'completed', 2, 50, v_user_suresh);

  insert into project_progress_updates (organization_id, project_id, update_date, progress_percent, notes, blockers, responsible_person_id, created_by) values
    (v_org, v_proj_horizon_atrisk, current_date - 5, 55, 'Fabrication done, installation behind schedule', 'Awaiting shutdown window from customer for tie-in', v_user_suresh, v_user_suresh),
    (v_org, v_proj_tarang_active, current_date - 2, 65, 'Steady progress, on track', null, v_user_suresh, v_user_suresh);

  update projects set status = 'at_risk' where id = v_proj_horizon_atrisk; -- explicit, matches milestone delay above

  -- Company funding allocations (not expenses) + customer advances
  perform fn_allocate_project_funding(v_org, v_proj_tarang_active, v_acct_bank, 500000, current_date - 65, 'Initial working capital allocation', v_user_priya);
  perform fn_allocate_project_funding(v_org, v_proj_horizon_atrisk, v_acct_bank, 800000, current_date - 90, 'Fabrication phase working capital', v_user_priya);

  select fn_record_customer_advance(v_org, v_cust_horizon, v_proj_horizon_atrisk, current_date - 92, 600000, 'bank_transfer', v_acct_bank, 'NEFT-HPI-0091', 'Mobilisation advance', v_user_priya) into v_advance_id;
  perform fn_record_customer_advance(v_org, v_cust_tarang, v_proj_tarang_active, current_date - 72, 300000, 'bank_transfer', v_acct_bank, 'NEFT-TSE-0044', 'Mobilisation advance', v_user_priya);

  ----------------------------------------------------------------------------
  -- Employees (24 workers across trades / wage methods)
  ----------------------------------------------------------------------------
  for i in 1..array_length(v_names, 1) loop
    insert into employees (
      organization_id, employee_code, full_name, phone, city, state, trade, skill_level,
      years_experience, employment_type, joining_date, status, wage_method, base_rate,
      bank_account_no, bank_ifsc, payment_preference, created_by, updated_by
    ) values (
      v_org, 'EMP-' || lpad(i::text, 4, '0'), v_names[i], '+91 97' || lpad((100000 + i)::text, 6, '0'),
      case when i % 3 = 0 then 'Navi Mumbai' when i % 3 = 1 then 'Kalyan' else 'Vadodara' end,
      case when i % 3 = 2 then 'Gujarat' else 'Maharashtra' end,
      v_trades[i],
      case when v_trades[i] = 'supervisor' then 'supervisor' when v_trades[i] = 'helper' then 'helper' when i % 4 = 0 then 'highly_skilled' else 'skilled' end,
      (2 + (i % 12))::numeric, case when i % 5 = 0 then 'permanent' else 'temporary' end,
      current_date - ((200 + i * 7))::int, 'available', v_wage_methods[i], v_rates[i],
      '5090001' || lpad(i::text, 5, '0'), 'HDFC0001234', 'bank', v_user_kavita, v_user_kavita
    ) returning id into v_emp_id;
    v_emp_ids := v_emp_ids || v_emp_id;
  end loop;

  -- Certificates for a couple of workers, one expiring soon (feeds the document-expiry notification)
  insert into employee_skills (organization_id, employee_id, skill_name, certificate_number, issuing_authority, issue_date, expiry_date)
    values (v_org, v_emp_ids[4], 'Certified Welder (Grade 2)', 'CW-2023-4471', 'National Skill Development Corporation', current_date - 500, current_date + 18);
  insert into employee_skills (organization_id, employee_id, skill_name, certificate_number, issuing_authority, issue_date, expiry_date)
    values (v_org, v_emp_ids[1], 'Electrical Safety (LOTO) Training', 'ES-2024-0092', 'Internal Safety Cell', current_date - 200, current_date + 400);

  ----------------------------------------------------------------------------
  -- Assignments: employees 1-12 -> Tarang active project; 13-20 -> Horizon at-risk;
  -- 21-24 -> historical, on the now-completed shutdown project (already released).
  ----------------------------------------------------------------------------
  for i in 1..12 loop
    perform fn_assign_worker(
      v_org, v_proj_tarang_active, v_emp_ids[i], v_trades[i], current_date - 70, null, 'Day',
      null, case v_wage_methods[i] when 'hourly' then v_rates[i] * 1.4 else v_rates[i] * 1.3 end,
      null, null, 'Company vehicle', false, 'Initial mobilisation', false, null, v_user_suresh
    );
  end loop;

  for i in 13..20 loop
    perform fn_assign_worker(
      v_org, v_proj_horizon_atrisk, v_emp_ids[i], v_trades[i], current_date - 90, null, 'Day',
      null, case v_wage_methods[i] when 'hourly' then v_rates[i] * 1.4 else v_rates[i] * 1.3 end,
      null, null, 'Site accommodation provided', true, 'Fabrication crew', false, null, v_user_suresh
    );
  end loop;

  for i in 21..24 loop
    v_assignment_id := fn_assign_worker(
      v_org, v_proj_tarang_completed, v_emp_ids[i], v_trades[i], '2025-11-10'::date, null, 'Day',
      null, v_rates[i] * 1.3, null, null, null, false, 'Shutdown crew', false, null, v_user_suresh
    );
    perform fn_release_assignment(v_assignment_id, '2025-12-05'::date, 'Shutdown work completed', v_user_suresh);
  end loop;

  ----------------------------------------------------------------------------
  -- Attendance for a completed payroll month (August 2026) for employees 1-20,
  -- approved, then calculated/paid/locked. Sundays = weekly off; a few
  -- absences/half-days/overtime scattered in for realism.
  ----------------------------------------------------------------------------
  for i in 1..20 loop
    v_day := '2026-08-01'::date;
    while v_day <= '2026-08-31'::date loop
      if extract(dow from v_day) = 0 then
        v_status := 'weekly_off';
      elsif (i + extract(day from v_day)::int) % 17 = 0 then
        v_status := 'absent';
      elsif (i + extract(day from v_day)::int) % 13 = 0 then
        v_status := 'half_day';
      elsif (i + extract(day from v_day)::int) % 29 = 0 then
        v_status := 'sick_leave';
      else
        v_status := 'present';
      end if;

      perform fn_upsert_attendance_row(
        v_org, v_emp_ids[i], case when i <= 12 then v_proj_tarang_active else v_proj_horizon_atrisk end,
        null, v_day, 'Day', null, null, v_status, true,
        case v_status when 'present' then 8 when 'half_day' then 4 else 0 end,
        case when v_status = 'present' and (i + extract(day from v_day)::int) % 9 = 0 then 2 else 0 end,
        'Seed data: standard shift', 'Standard day', v_user_suresh
      );
      v_day := v_day + 1;
    end loop;
  end loop;

  update attendance set approved_by = v_user_suresh, approved_at = now() - interval '2 days'
   where organization_id = v_org and attendance_date between '2026-08-01' and '2026-08-31';

  ----------------------------------------------------------------------------
  -- A few days of the CURRENT (September, in-progress) period, left mostly
  -- unapproved to populate "pending attendance approvals".
  ----------------------------------------------------------------------------
  for i in 1..20 loop
    for v_day in select generate_series('2026-09-01'::date, '2026-09-18'::date, '1 day')::date loop
      if extract(dow from v_day) <> 0 then
        perform fn_upsert_attendance_row(
          v_org, v_emp_ids[i], case when i <= 12 then v_proj_tarang_active else v_proj_horizon_atrisk end,
          null, v_day, 'Day', '09:00', '17:30', 'present', false, null, null, null, null, v_user_suresh
        );
      end if;
    end loop;
  end loop;
  -- approve roughly the first half of September so the dashboard shows a
  -- realistic mix of approved (feeds payroll estimate) vs pending
  update attendance set approved_by = v_user_suresh, approved_at = now() - interval '1 day'
   where organization_id = v_org and attendance_date between '2026-09-01' and '2026-09-10';

  ----------------------------------------------------------------------------
  -- Payroll: calculate, adjust, approve, pay (mostly), lock.
  ----------------------------------------------------------------------------
  insert into payroll_periods (organization_id, label, start_date, end_date, payroll_day_rule, status, created_by)
    values (v_org, 'August 2026', '2026-08-01', '2026-08-31', 'calendar_days', 'draft', v_user_priya)
    returning id into v_payroll_period_id;

  perform fn_calculate_payroll_period(v_payroll_period_id, v_user_priya);

  -- A bonus for one worker, a deduction for another, both with reasons
  select id into v_entry_id from payroll_entries where payroll_period_id = v_payroll_period_id and employee_id = v_emp_ids[1];
  perform fn_add_payroll_adjustment(v_entry_id, 'bonus', 1500, 'Diwali bonus - discretionary', v_user_arjun);

  select id into v_entry_id from payroll_entries where payroll_period_id = v_payroll_period_id and employee_id = v_emp_ids[3];
  perform fn_add_payroll_adjustment(v_entry_id, 'deduction', 300, 'Damaged safety helmet - cost recovery', v_user_suresh);

  -- Salary advance for one worker, recovered against this payroll run
  insert into employee_advances (organization_id, employee_id, advance_date, amount, reason, balance, created_by)
    values (v_org, v_emp_ids[5], '2026-08-05', 2000, 'Personal emergency advance', 2000, v_user_priya)
    returning id into v_emp_advance_id;
  select id into v_entry_id from payroll_entries where payroll_period_id = v_payroll_period_id and employee_id = v_emp_ids[5];
  perform fn_record_advance_repayment(v_emp_advance_id, v_entry_id, 1000, v_user_priya);

  perform fn_approve_payroll_period(v_payroll_period_id, v_user_priya);

  -- Pay everyone except the last two entries (left unpaid/partial to populate the unpaid-salary report)
  for v_entry_id, i in
    select id, row_number() over (order by employee_id) from payroll_entries where payroll_period_id = v_payroll_period_id
  loop
    if i <= 18 then
      perform fn_record_payroll_payment(v_entry_id, (select net_pay from payroll_entries where id = v_entry_id), 'NEFT-PAY-AUG26-' || i, v_acct_bank, v_user_priya);
    elsif i = 19 then
      perform fn_record_payroll_payment(v_entry_id, round((select net_pay from payroll_entries where id = v_entry_id) * 0.5, 2), 'NEFT-PAY-AUG26-PARTIAL', v_acct_bank, v_user_priya);
    end if;
  end loop;

  perform fn_lock_payroll_period(v_payroll_period_id, v_user_priya);

  ----------------------------------------------------------------------------
  -- Inventory: tools, consumables, an asset; purchases, issues, consumption,
  -- damage, repair, transfer, and a manual adjustment.
  ----------------------------------------------------------------------------
  insert into inventory_items (organization_id, item_code, name, item_type, category, unit, reorder_level, purchase_price, current_value, storage_location, created_by, updated_by)
    values (v_org, 'ITM-0001', 'Welding Machine (250A)', 'tool', 'Welding Equipment', 'nos', 2, 32000, 28000, 'Main Store - Kalyan', v_user_ramesh, v_user_ramesh) returning id into v_item_welder;
  insert into inventory_items (organization_id, item_code, name, item_type, category, unit, reorder_level, purchase_price, current_value, storage_location, created_by, updated_by)
    values (v_org, 'ITM-0002', 'Heavy Duty Drill Machine', 'tool', 'Power Tools', 'nos', 3, 6500, 5500, 'Main Store - Kalyan', v_user_ramesh, v_user_ramesh) returning id into v_item_drill;
  insert into inventory_items (organization_id, item_code, name, item_type, category, unit, reorder_level, purchase_price, current_value, storage_location, created_by, updated_by)
    values (v_org, 'ITM-0003', 'Safety Helmets', 'consumable', 'PPE', 'nos', 10, 250, 250, 'Main Store - Kalyan', v_user_ramesh, v_user_ramesh) returning id into v_item_helmet;
  insert into inventory_items (organization_id, item_code, name, item_type, category, unit, reorder_level, purchase_price, current_value, storage_location, created_by, updated_by)
    values (v_org, 'ITM-0004', 'Cement (OPC 53 Grade)', 'consumable', 'Construction Material', 'bags', 50, 380, 380, 'Horizon Petro Site Store', v_user_ramesh, v_user_ramesh) returning id into v_item_cement;
  insert into inventory_items (organization_id, item_code, name, item_type, category, unit, reorder_level, purchase_price, current_value, storage_location, created_by, updated_by)
    values (v_org, 'ITM-0005', 'MS Steel Rods (12mm)', 'consumable', 'Construction Material', 'kg', 200, 62, 62, 'Horizon Petro Site Store', v_user_ramesh, v_user_ramesh) returning id into v_item_steel;
  insert into inventory_items (organization_id, item_code, name, item_type, category, unit, reorder_level, purchase_price, current_value, storage_location, created_by, updated_by)
    values (v_org, 'ITM-0006', 'Diesel Generator (15 kVA)', 'asset', 'Power Equipment', 'nos', 1, 285000, 250000, 'Tarang Steel Site', v_user_ramesh, v_user_ramesh) returning id into v_item_generator;
  insert into inventory_items (organization_id, item_code, name, item_type, category, unit, reorder_level, purchase_price, current_value, storage_location, created_by, updated_by)
    values (v_org, 'ITM-0007', 'Pickup Van (Tata Ace)', 'asset', 'Vehicles', 'nos', 1, 650000, 580000, 'Kalyan Office', v_user_ramesh, v_user_ramesh) returning id into v_item_van;
  insert into inventory_items (organization_id, item_code, name, item_type, category, unit, reorder_level, purchase_price, current_value, storage_location, created_by, updated_by)
    values (v_org, 'ITM-0008', 'Angle Grinder', 'tool', 'Power Tools', 'nos', 3, 3200, 2800, 'Main Store - Kalyan', v_user_ramesh, v_user_ramesh) returning id into v_item_grinder;
  insert into inventory_items (organization_id, item_code, name, item_type, category, unit, reorder_level, purchase_price, current_value, storage_location, created_by, updated_by)
    values (v_org, 'ITM-0009', 'Scaffolding Pipes (3m)', 'tool', 'Scaffolding', 'nos', 20, 850, 780, 'Main Store - Kalyan', v_user_ramesh, v_user_ramesh) returning id into v_item_scaffold;
  insert into inventory_items (organization_id, item_code, name, item_type, category, unit, reorder_level, purchase_price, current_value, storage_location, created_by, updated_by)
    values (v_org, 'ITM-0010', 'Safety Shoes', 'consumable', 'PPE', 'pairs', 10, 650, 650, 'Main Store - Kalyan', v_user_ramesh, v_user_ramesh) returning id into v_item_safety_shoes;

  -- Direct/petty purchases (no formal PO)
  perform fn_receive_inventory(v_org, v_item_welder, 3, 32000, null, current_date - 200, v_user_ramesh);
  perform fn_receive_inventory(v_org, v_item_drill, 5, 6500, null, current_date - 200, v_user_ramesh);
  perform fn_receive_inventory(v_org, v_item_generator, 1, 285000, null, current_date - 300, v_user_ramesh);
  perform fn_receive_inventory(v_org, v_item_van, 1, 650000, null, current_date - 400, v_user_ramesh);
  perform fn_receive_inventory(v_org, v_item_grinder, 4, 3200, null, current_date - 150, v_user_ramesh);
  perform fn_receive_inventory(v_org, v_item_scaffold, 60, 850, null, current_date - 150, v_user_ramesh);
  perform fn_receive_inventory(v_org, v_item_safety_shoes, 30, 650, null, current_date - 60, v_user_ramesh);

  -- Formal PO -> receipt flow for the helmets + bulk construction material
  insert into purchase_orders (organization_id, vendor_id, project_id, po_date, expected_delivery_date, status, created_by, updated_by)
    values (v_org, v_vendor_safety, v_proj_horizon_atrisk, current_date - 95, current_date - 88, 'draft', v_user_ramesh, v_user_ramesh) returning id into v_po_id;
  insert into purchase_order_items (organization_id, purchase_order_id, inventory_item_id, description, quantity, unit, rate, tax_rate, tax_amount, total)
    values (v_org, v_po_id, v_item_helmet, 'Safety Helmets', 40, 'nos', 250, 18, 1800, 11800);
  update purchase_orders set subtotal = 10000, tax_total = 1800, grand_total = 11800 where id = v_po_id;
  perform fn_send_purchase_order(v_po_id, v_user_ramesh);
  perform fn_receive_purchase_order(v_po_id, current_date - 88, 'GRN-0001', 'SG-INV-3321',
    jsonb_build_array(jsonb_build_object('purchase_order_item_id', (select id from purchase_order_items where purchase_order_id = v_po_id), 'quantity_received', 40, 'unit_cost', 250)),
    v_user_ramesh);
  perform fn_record_purchase_payment((select id from purchase_receipts where purchase_order_id = v_po_id), 10000, v_acct_bank, v_user_priya);

  insert into purchase_orders (organization_id, vendor_id, project_id, po_date, expected_delivery_date, status, created_by, updated_by)
    values (v_org, v_vendor_materials, v_proj_horizon_atrisk, current_date - 80, current_date - 75, 'draft', v_user_ramesh, v_user_ramesh) returning id into v_po_id;
  insert into purchase_order_items (organization_id, purchase_order_id, inventory_item_id, description, quantity, unit, rate, tax_rate, tax_amount, total)
    values (v_org, v_po_id, v_item_cement, 'OPC 53 Grade Cement', 300, 'bags', 380, 18, 20520, 134520);
  update purchase_orders set subtotal = 114000, tax_total = 20520, grand_total = 134520 where id = v_po_id;
  perform fn_send_purchase_order(v_po_id, v_user_ramesh);
  perform fn_receive_purchase_order(v_po_id, current_date - 75, 'GRN-0002', 'OSB-INV-9081',
    jsonb_build_array(jsonb_build_object('purchase_order_item_id', (select id from purchase_order_items where purchase_order_id = v_po_id), 'quantity_received', 300, 'unit_cost', 380)),
    v_user_ramesh);
  perform fn_record_purchase_payment((select id from purchase_receipts where purchase_order_id = v_po_id), 80000, v_acct_bank, v_user_priya); -- partial payment on purpose

  -- Issues, consumption, transfer, damage, repair, adjustment
  perform fn_issue_inventory(v_org, v_item_welder, 2, v_proj_horizon_atrisk, null, false, 'Fabrication crew', v_user_suresh);
  perform fn_issue_inventory(v_org, v_item_drill, 2, v_proj_tarang_active, null, false, 'Electrical crew', v_user_suresh);
  perform fn_issue_inventory(v_org, v_item_generator, 1, v_proj_tarang_active, null, false, 'Site power backup', v_user_suresh);
  perform fn_issue_inventory(v_org, v_item_grinder, 2, v_proj_horizon_atrisk, v_emp_ids[15], false, 'Issued to fitter for spool work', v_user_suresh);
  perform fn_issue_inventory(v_org, v_item_helmet, 40, v_proj_horizon_atrisk, null, false, 'Crew PPE', v_user_suresh);
  perform fn_issue_inventory(v_org, v_item_safety_shoes, 20, v_proj_tarang_active, null, false, 'Crew PPE', v_user_suresh);
  perform fn_consume_inventory(v_org, v_item_cement, 220, v_proj_horizon_atrisk, false, 'Used in foundation work', v_user_suresh);
  perform fn_receive_inventory(v_org, v_item_steel, 1500, 62, null, current_date - 70, v_user_ramesh);
  perform fn_issue_inventory(v_org, v_item_steel, 1500, v_proj_horizon_atrisk, null, false, 'Issued to fabrication crew', v_user_suresh);
  perform fn_consume_inventory(v_org, v_item_steel, 1100, v_proj_horizon_atrisk, false, 'Consumed in spool fabrication', v_user_suresh);
  perform fn_transfer_inventory(v_org, v_item_drill, 1, v_proj_tarang_active, v_proj_horizon_atrisk, 'Reassigned to fabrication crew for a week', v_user_suresh);
  perform fn_mark_inventory_condition(v_org, v_item_grinder, 1, 'damaged', v_proj_horizon_atrisk, v_emp_ids[15], 'Dropped on site, casing cracked', v_user_suresh);
  perform fn_mark_inventory_condition(v_org, v_item_welder, 1, 'under_repair', v_proj_tarang_active, null, 'Intermittent arc fault, sent for service', v_user_suresh);
  perform fn_adjust_inventory(v_org, v_item_scaffold, 4, 'decrease', 'Physical count short by 4 pipes at year-end stock check', v_user_ramesh);

  -- Bring the helmet stock down near the reorder level so low-stock reporting has something to show
  perform fn_consume_inventory(v_org, v_item_helmet, 32, v_proj_horizon_atrisk, false, 'Worn out / end of life, replaced', v_user_suresh);

  ----------------------------------------------------------------------------
  -- Expenses: approved+paid (actual cost), one submitted (pending), one
  -- recurring template confirmed into a real expense, one with no project
  -- (explicit acknowledgement, per spec section on unassigned expenses)
  ----------------------------------------------------------------------------
  insert into expenses (organization_id, expense_date, amount, category_id, project_id, vendor_id, description, payment_method, paid_from_account_id, status, entered_by, approved_by, approved_at, created_by, updated_by)
    values (v_org, current_date - 20, 18500, v_cat_food, v_proj_horizon_atrisk, null, 'Worker meals - fabrication crew, 2 weeks', 'cash', v_acct_cash, 'paid', v_user_suresh, v_user_priya, now() - interval '18 days', v_user_suresh, v_user_priya);
  insert into expenses (organization_id, expense_date, amount, category_id, project_id, vendor_id, description, payment_method, paid_from_account_id, status, entered_by, approved_by, approved_at, created_by, updated_by)
    values (v_org, current_date - 15, 9200, v_cat_fuel, v_proj_tarang_active, null, 'Diesel for generator and site vehicle', 'cash', v_acct_cash, 'paid', v_user_suresh, v_user_priya, now() - interval '13 days', v_user_suresh, v_user_priya);
  insert into expenses (organization_id, expense_date, amount, category_id, project_id, vendor_id, description, payment_method, paid_from_account_id, status, entered_by, approved_by, approved_at, created_by, updated_by)
    values (v_org, current_date - 10, 42000, v_cat_accommodation, v_proj_horizon_atrisk, null, 'Site accommodation rent for fabrication crew - August', 'bank_transfer', v_acct_bank, 'paid', v_user_suresh, v_user_priya, now() - interval '9 days', v_user_suresh, v_user_priya);
  insert into expenses (organization_id, expense_date, amount, category_id, project_id, vendor_id, description, payment_method, status, entered_by, created_by, updated_by)
    values (v_org, current_date - 3, 6400, v_cat_transport, v_proj_tarang_active, v_vendor_transport, 'Local transport for material movement', 'bank_transfer', 'submitted', v_user_suresh, v_user_suresh, v_user_suresh);
  insert into expenses (organization_id, expense_date, amount, category_id, project_id, description, payment_method, paid_from_account_id, status, entered_by, approved_by, approved_at, no_project_ack, created_by, updated_by)
    values (v_org, current_date - 8, 15000, v_cat_office, null, 'Office printer + stationery restock', 'upi', v_acct_upi, 'paid', v_user_kavita, v_user_arjun, now() - interval '7 days', true, v_user_kavita, v_user_arjun);

  insert into recurring_expense_templates (organization_id, name, category_id, amount, frequency, start_date, next_due_date, reminder_days_before, created_by)
    values (v_org, 'Kalyan Office Rent', v_cat_rent, 35000, 'monthly', '2026-01-01', current_date + 2, 5, v_user_priya);
  perform fn_confirm_recurring_expense((select id from recurring_expense_templates where name = 'Kalyan Office Rent'), v_user_priya);

  ----------------------------------------------------------------------------
  -- Quotations -> one converted to invoice, one sent, one draft
  ----------------------------------------------------------------------------
  insert into quotations (organization_id, customer_id, project_id, quotation_date, valid_until, status, scope, payment_terms,
    subtotal, discount_total, taxable_value, tax_total, round_off, grand_total, created_by, updated_by)
    values (v_org, v_cust_bluewave, null, current_date - 12, current_date + 18, 'accepted', 'Manpower supply for textile unit maintenance - 2 months', '30 days from invoice date',
    360000, 0, 360000, 64800, 0, 424800, v_user_arjun, v_user_arjun)
    returning id into v_quotation_id;
  insert into quotation_items (organization_id, quotation_id, sr_no, description, hsn_sac, quantity, unit, rate, taxable_value, gst_rate, gst_amount, total)
    values (v_org, v_quotation_id, 1, 'Skilled electricians - 2 months (2 nos)', '998519', 2, 'month', 90000, 180000, 18, 32400, 212400);
  insert into quotation_items (organization_id, quotation_id, sr_no, description, hsn_sac, quantity, unit, rate, taxable_value, gst_rate, gst_amount, total)
    values (v_org, v_quotation_id, 2, 'Helpers - 2 months (4 nos)', '998519', 4, 'month', 45000, 180000, 18, 32400, 212400);
  select fn_convert_quotation_to_invoice(v_quotation_id, v_user_arjun) into v_invoice3_id;

  insert into quotations (organization_id, customer_id, project_id, quotation_date, valid_until, status, scope, payment_terms,
    subtotal, discount_total, taxable_value, tax_total, round_off, grand_total, created_by, updated_by)
    values (v_org, v_cust_nextgen, v_proj_nextgen_upcoming, current_date - 5, current_date + 25, 'draft', 'Phase 2 electrical and plumbing fit-out', '30 days from invoice date',
    5100000, 0, 5100000, 918000, 0, 6018000, v_user_arjun, v_user_arjun)
    returning id into v_quotation_id;
  insert into quotation_items (organization_id, quotation_id, sr_no, description, hsn_sac, quantity, unit, rate, taxable_value, gst_rate, gst_amount, total)
    values (v_org, v_quotation_id, 1, 'Phase 2 electrical and plumbing fit-out - fixed contract', '995466', 1, 'lump sum', 5100000, 5100000, 18, 918000, 6018000);
  perform fn_send_quotation(v_quotation_id, v_user_arjun);

  insert into quotations (organization_id, customer_id, quotation_date, valid_until, status, scope,
    subtotal, discount_total, taxable_value, tax_total, round_off, grand_total, created_by, updated_by)
    values (v_org, v_cust_tarang, current_date - 1, current_date + 29, 'draft', 'Additional manpower for Q4 turnaround',
    650000, 0, 650000, 117000, 0, 767000, v_user_arjun, v_user_arjun);

  ----------------------------------------------------------------------------
  -- GST invoices on the active projects: one intra-state (Maharashtra ->
  -- CGST+SGST), one inter-state (Gujarat -> IGST). Payments + an advance
  -- application demonstrate the balance math end to end.
  ----------------------------------------------------------------------------
  insert into invoices (organization_id, invoice_number, invoice_date, due_date, customer_id, project_id, billing_name, billing_address,
    customer_gstin, place_of_supply_state, tax_type, status, subtotal, taxable_value, cgst_amount, sgst_amount, tax_total, grand_total, created_by, updated_by)
    values (v_org, 'DRAFT-TMP0001', current_date - 40, current_date - 10, v_cust_tarang, v_proj_tarang_active, 'Tarang Steel & Energy Limited', 'Plot 12, Steel Complex, Taloja MIDC, Navi Mumbai',
    '27TARNG1234A1Z5', 'Maharashtra', 'intra_state', 'draft', 700000, 700000, 63000, 63000, 126000, 826000, v_user_arjun, v_user_arjun)
    returning id into v_invoice_id;
  insert into invoice_items (organization_id, invoice_id, sr_no, description, hsn_sac, quantity, unit, rate, taxable_value, gst_rate, cgst_amount, sgst_amount, total)
    values (v_org, v_invoice_id, 1, 'Manpower supply - July 2026', '998519', 1, 'month', 700000, 700000, 18, 63000, 63000, 826000);
  perform fn_issue_invoice(v_invoice_id, v_user_arjun);
  update invoices set invoice_date = current_date - 40, due_date = current_date - 10 where id = v_invoice_id; -- keep original dates after numbering
  perform fn_record_payment(v_org, v_cust_tarang, current_date - 15, 826000, 'bank_transfer', v_acct_bank, 'NEFT-TSE-0051', 'Full settlement of July invoice',
    jsonb_build_array(jsonb_build_object('invoice_id', v_invoice_id, 'amount', 826000)), v_user_priya);

  insert into invoices (organization_id, invoice_number, invoice_date, due_date, customer_id, project_id, billing_name, billing_address,
    customer_gstin, place_of_supply_state, tax_type, status, subtotal, taxable_value, igst_amount, tax_total, grand_total, created_by, updated_by)
    values (v_org, 'DRAFT-TMP0002', current_date - 30, current_date + 15, v_cust_horizon, v_proj_horizon_atrisk, 'Horizon Petro Industries Pvt. Ltd.', 'Refinery Road, GIDC Estate, Vadodara',
    '24HORIZ5678B1Z2', 'Gujarat', 'inter_state', 'draft', 1200000, 1200000, 216000, 216000, 1416000, v_user_arjun, v_user_arjun)
    returning id into v_invoice2_id;
  insert into invoice_items (organization_id, invoice_id, sr_no, description, hsn_sac, quantity, unit, rate, taxable_value, gst_rate, igst_amount, total)
    values (v_org, v_invoice2_id, 1, 'Milestone 1 - Pipe spool fabrication', '995466', 1, 'milestone', 1200000, 1200000, 18, 216000, 1416000);
  perform fn_issue_invoice(v_invoice2_id, v_user_arjun);
  update invoices set invoice_date = current_date - 30, due_date = current_date + 15 where id = v_invoice2_id;
  perform fn_apply_advance(v_advance_id, v_invoice2_id, 600000, v_user_priya);
  perform fn_record_payment(v_org, v_cust_horizon, current_date - 10, 400000, 'bank_transfer', v_acct_bank, 'NEFT-HPI-0102', 'Partial payment against Milestone 1',
    jsonb_build_array(jsonb_build_object('invoice_id', v_invoice2_id, 'amount', 400000)), v_user_priya);

  -- An overdue invoice (unpaid, due date already passed) to populate the
  -- overdue-receivables card, ageing report and the notification centre
  insert into invoices (organization_id, invoice_number, invoice_date, due_date, customer_id, project_id, billing_name, billing_address,
    customer_gstin, place_of_supply_state, tax_type, status, subtotal, taxable_value, cgst_amount, sgst_amount, tax_total, grand_total, created_by, updated_by)
    values (v_org, 'DRAFT-TMP0003', current_date - 60, current_date - 25, v_cust_tarang, v_proj_tarang_active, 'Tarang Steel & Energy Limited', 'Plot 12, Steel Complex, Taloja MIDC, Navi Mumbai',
    '27TARNG1234A1Z5', 'Maharashtra', 'intra_state', 'draft', 350000, 350000, 31500, 31500, 63000, 413000, v_user_arjun, v_user_arjun)
    returning id into v_invoice_id;
  insert into invoice_items (organization_id, invoice_id, sr_no, description, hsn_sac, quantity, unit, rate, taxable_value, gst_rate, cgst_amount, sgst_amount, total)
    values (v_org, v_invoice_id, 1, 'Manpower supply - June 2026', '998519', 1, 'month', 350000, 350000, 18, 31500, 31500, 413000);
  perform fn_issue_invoice(v_invoice_id, v_user_arjun);
  update invoices set invoice_date = current_date - 60, due_date = current_date - 25, status = 'overdue' where id = v_invoice_id;
  perform fn_recalc_invoice_totals(v_invoice_id);

  ----------------------------------------------------------------------------
  -- Documents (metadata only; storage_path points to where the file would
  -- live in the private bucket). One certificate-linked doc expires soon.
  ----------------------------------------------------------------------------
  insert into documents (organization_id, related_table, related_id, category, file_name, storage_path, mime_type, description, document_date, uploaded_by)
    values (v_org, 'projects', v_proj_tarang_active, 'contracts', 'Tarang-Steel-Manpower-MSA.pdf', v_org || '/projects/' || v_proj_tarang_active || '/contracts/Tarang-Steel-Manpower-MSA.pdf', 'application/pdf', 'Master service agreement', current_date - 75, v_user_arjun);
  insert into documents (organization_id, related_table, related_id, category, file_name, storage_path, mime_type, description, document_date, uploaded_by)
    values (v_org, 'projects', v_proj_horizon_atrisk, 'work_orders', 'Horizon-Petro-WorkOrder-009.pdf', v_org || '/projects/' || v_proj_horizon_atrisk || '/work_orders/Horizon-Petro-WorkOrder-009.pdf', 'application/pdf', 'Signed work order', current_date - 100, v_user_arjun);
  insert into documents (organization_id, related_table, related_id, category, file_name, storage_path, mime_type, description, document_date, expiry_date, uploaded_by)
    values (v_org, 'employees', v_emp_ids[4], 'certificates', 'Welding-Certificate-CW-2023-4471.pdf', v_org || '/employees/' || v_emp_ids[4] || '/certificates/Welding-Certificate.pdf', 'application/pdf', 'Certified welder grade 2', current_date - 500, current_date + 18, v_user_kavita)
    returning id into v_doc_id;
  insert into documents (organization_id, related_table, related_id, category, file_name, storage_path, mime_type, description, document_date, uploaded_by)
    values (v_org, 'invoices', v_invoice2_id, 'invoices', 'Invoice-HPI-Milestone1.pdf', v_org || '/invoices/' || v_invoice2_id || '/Invoice-HPI-Milestone1.pdf', 'application/pdf', 'Issued GST invoice', current_date - 30, v_user_priya);
  insert into documents (organization_id, related_table, related_id, category, file_name, storage_path, mime_type, description, document_date, uploaded_by)
    values (v_org, 'projects', v_proj_horizon_atrisk, 'site_photos', 'Fabrication-Yard-Progress-Aug.jpg', v_org || '/projects/' || v_proj_horizon_atrisk || '/site_photos/Fabrication-Yard-Progress-Aug.jpg', 'image/jpeg', 'Monthly progress photo', current_date - 5, v_user_suresh);

  ----------------------------------------------------------------------------
  -- Tasks
  ----------------------------------------------------------------------------
  insert into tasks (organization_id, title, description, related_table, related_id, assigned_to, due_date, priority, status, created_by)
    values (v_org, 'Follow up on Deccan Cold Chain quotation', 'Check if the quotation was received and discuss next steps', 'leads', v_lead_id, v_user_suresh, current_date + 2, 'high', 'open', v_user_suresh);
  insert into tasks (organization_id, title, description, related_table, related_id, assigned_to, due_date, priority, status, created_by)
    values (v_org, 'Renew welding certificate before expiry', 'Coordinate re-certification for Anil Sharma before the current certificate lapses', 'employees', v_emp_ids[4], v_user_kavita, current_date + 10, 'high', 'open', v_user_kavita);
  insert into tasks (organization_id, title, description, related_table, related_id, assigned_to, due_date, priority, status, created_by)
    values (v_org, 'Chase Horizon Petro milestone 1 balance', 'Balance still outstanding after partial payment', 'invoices', v_invoice2_id, v_user_priya, current_date + 5, 'medium', 'open', v_user_priya);

  ----------------------------------------------------------------------------
  -- Populate the notification centre from live state
  ----------------------------------------------------------------------------
  perform fn_refresh_notifications(v_org);

end
$$;
