// Saf döviz çevirisi (istemci ve sunucu ortak). Kurlar: 1 USD/EUR = x TRY.
export function convertCurrency(amount: number, from: string, to: string, rates: { usdToTry: number; eurToTry: number }) {
  if (from === to) return amount;
  const tryRate = (c: string) => (c === 'TRY' ? 1 : c === 'USD' ? rates.usdToTry : c === 'EUR' ? rates.eurToTry : NaN);
  const a = tryRate(from), b = tryRate(to);
  if (!(a > 0) || !(b > 0)) return NaN;
  return (amount * a) / b;
}
