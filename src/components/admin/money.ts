/** Pure: "KES 1,200" / "USD 4.99" / "—". */
export function formatMoney(amount: number | null | undefined, currency: string | null | undefined): string {
  if (amount == null || !currency) return "—";
  const decimals = Number.isInteger(amount) ? 0 : 2;
  return `${currency} ${amount.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: 2 })}`;
}
