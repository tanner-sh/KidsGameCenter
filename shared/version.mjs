// Stable, numeric product versions only. Storage and update protocols have separate counters.
export function validVersion(value) {
  return (
    typeof value === 'string' &&
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value) &&
    value.split('.').every((n) => Number.isSafeInteger(Number(n)))
  )
}
