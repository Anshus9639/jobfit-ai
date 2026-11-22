alter table public.profiles
  add column if not exists razorpay_customer_id text,
  add column if not exists razorpay_subscription_id text;
