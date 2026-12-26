export function formatNaira(amount: number): string {
  return `NGN ${new Intl.NumberFormat('en-NG').format(amount)}`
}
