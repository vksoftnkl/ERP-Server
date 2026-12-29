# Salesman Commission (menu 333)

The monthly statement and its approval by head office. The schemes are kept by `sales/salesman-commission-scheme` (menu 332).

| File | What it does |
|---|---|
| `salesman-commission.engine.ts` | The sum: rule, share, slab, fixed amounts, returns, late and changed bills. No database. |
| `salesman-commission.sql.ts` | Reads the papers, the schemes and what was kept. |
| `salesman-commission.months.ts` | Which months are approved, which one is next. |
| `salesman-commission.present.ts` | Texts and rows for the screen, the paper and Excel; hides cost and profit; the figures key. |
| `salesman-commission.write.ts` | Writes the four tables of an approved month. |
| `salesman-commission.service.ts` | Rights, branch, one snapshot per answer, approval. |

- The figures are always those of the whole company: a part would pick a wrong slab. Branch and salesman only choose what is shown.
- Late, changed and cancelled papers enter only the month to approve next. Every approved paper is kept with its revision.
- A paper saved again with the same lines and salesmen keeps the rules it was kept under and adds nothing. The old lines come from the audit row of the amend; without that row it counts as changed. A salesman whose only papers are corrections without a figure is neither listed nor kept.
- A paper of an approved month that was cancelled takes back exactly the rupees paid for it. An amended one brings the difference at the rate that was paid; a part he had no rate for then is priced as a late bill. A return of a bill that was paid in an approved month takes its share back the same way; when that bill is cancelled as well, only the bill counts. These rows (`isCorrection`) touch no slab of the open month. The price is chosen in one place, `RuleBook.ruleFor`. A scheme that was stopped or re-dated still takes its old papers; one made after the approval does not.
- Goods of a kept paper are counted as they were at the approval: each kept row holds its items (`cmd_items`, type `KeptItem`, migration 20261229150000) with the unit the rule counts in, the size of every unit, qty, amount and stock cost. So another brand on the item card, a changed or deleted scheme, another size of a BOX or a new stock cost changes nothing for them (`RuleBook.wayOf`, `goodsOf`, `priceOf`). Only an item, or a salesman, that is new on the paper is looked up. The items are read only for an approval (`Period.forApproval`).
- An item sold on lines with and without a cost is kept as one, with the part that had none (`bare`, `bareQty`). While the bill still shows which line had no cost (`splitItems`), each line gives back what was paid for it. Once the bill was saved again with other costs nobody can tell: all of it together still gives back exactly what was paid, but one line alone can take anything from nothing to all of that item's commission on the bill (the cost is shared by qty, the part without a cost by amount).
- All returns of a paid bill together take back no more qty and profit of an item than were paid on (`Ledger`). A return takes what all of them together should have taken by now, less what they did take. So the order, the months, a return amended or cancelled later, and a return approved together with its bill make no difference once everything is back; `salesman-commission.returns.spec.ts` checks it on thousands of random bills. `cmd_items` holds what a return says; `tookQty` and `tookProfit` what it took, where that differs.
- A paper that changed is kept anew also when no figure of a rule changed but its items did (`isSameItems`).
- A paid bill whose row has no items is worked out by the masters of today, and named in the warning `ITEMS_NOT_KEPT`. The bill is named with its shop, to a shop user only when it is one of his own salesmen, as in the left out list.
- An amended paper is read line by line, since goods that are alike today can have been paid under different rules; other papers are added up (`mergedBillLines`).
- A fixed amount looks only at the papers of the month itself (`countsForFixed`), and once paid it stays paid. A return of a late bill is left out like the bill.
- Sales without a cost are kept apart (`cmd_no_cost`): they are neither cost nor profit. Months approved before migration 20261228180000 have 0 there. The code needs that migration and 20261229150000.
- A month without a paper and without a minus brought forward cannot be approved, and is passed over: the next month with papers can be.
- Approval takes a table lock before anything is read, so a second approval sees the first. It cannot be undone; there is no route for it.
- Two servers can still approve the same month. After the sync the earlier approval counts and the screen says so.
- No history screen: an approved month is never edited, and it holds who approved it, when, and the shops at that moment.

`salesman-commission.db.spec.ts` commits approvals, so it runs only on a throwaway database whose name ends in `_test` (see its head).
