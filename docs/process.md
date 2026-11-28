# Invoice review process

## Decisions
- `aprobar`: invoice is valid.
- `rechazar`: invoice breaks a rule.
- `revision_humana`: needs a person to decide.

## Rules
1. Supplier must exist and be active.
2. Invoice must reference a purchase order (PO). No PO → `revision_humana`.
3. The PO must belong to the same supplier and be open.
4. Amount must match the PO within 1% tolerance, same currency.
5. Invoice number + supplier must not be already processed (duplicate).
6. Amount > 5,000 USD → `revision_humana` even if valid (guardrail).