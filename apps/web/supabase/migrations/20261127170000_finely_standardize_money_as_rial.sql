-- Finely originally accepted amounts as the selected display unit. Normalize the
-- existing personal-finance rows once: every stored amount becomes Iranian rial.
update finely.accounts set opening_balance = opening_balance * 10;
update finely.transactions set amount = amount * 10;
update finely.budgets set monthly_limit = monthly_limit * 10;
update finely.goals set target_amount = target_amount * 10;
update finely.goal_contributions set amount = amount * 10;
update finely.installments set monthly_amount = monthly_amount * 10;
update finely.installments set total_amount = total_amount * 10 where total_amount is not null;
update finely.installment_payments set amount = amount * 10;
update finely.investment_transactions set amount_paid = amount_paid * 10 where amount_paid is not null;
