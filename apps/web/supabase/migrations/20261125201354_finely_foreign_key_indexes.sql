-- Keep the Finely schema fast without changing shared application schemas.
create index if not exists budgets_category_id_idx on finely.budgets(category_id);
create index if not exists goal_contributions_goal_id_idx on finely.goal_contributions(goal_id);
create index if not exists goal_contributions_user_id_idx on finely.goal_contributions(user_id);
create index if not exists installments_user_id_idx on finely.installments(user_id);
create index if not exists investment_transactions_investment_id_idx on finely.investment_transactions(investment_id);
create index if not exists transactions_account_id_idx on finely.transactions(account_id);
create index if not exists transactions_category_id_idx on finely.transactions(category_id);
create index if not exists transactions_to_account_id_idx on finely.transactions(to_account_id);
