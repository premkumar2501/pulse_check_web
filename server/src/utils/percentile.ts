function selectKth(values: number[], target: number): number {
  let left = 0;
  let right = values.length - 1;

  while (left <= right) {
    const pivot = values[Math.floor((left + right) / 2)];
    if (pivot === undefined) throw new RangeError("Cannot select from an empty array.");

    let lower = left;
    let current = left;
    let upper = right;

    while (current <= upper) {
      const value = values[current];
      if (value === undefined) throw new RangeError("Invalid selection range.");
      if (value < pivot) {
        const lowerValue = values[lower];
        if (lowerValue === undefined) {
          throw new RangeError("Invalid selection range.");
        }
        values[lower] = value;
        values[current] = lowerValue;
        lower += 1;
        current += 1;
      } else if (value > pivot) {
        const upperValue = values[upper];
        if (upperValue === undefined) {
          throw new RangeError("Invalid selection range.");
        }
        [values[current], values[upper]] = [upperValue, value];
        upper -= 1;
      } else {
        current += 1;
      }
    }

    if (target < lower) right = lower - 1;
    else if (target > upper) left = upper + 1;
    else return pivot;
  }

  throw new RangeError("Selection index is out of range.");
}

/**
 * Returns a linearly interpolated percentile. `p` is expressed from 0 to 100.
 */
export function percentile(values: number[], p: number): number {
  if (values.length === 0) {
    throw new RangeError("Cannot calculate a percentile of an empty array.");
  }
  if (!Number.isFinite(p) || p < 0 || p > 100) {
    throw new RangeError("Percentile must be between 0 and 100.");
  }
  if (values.some((value) => !Number.isFinite(value))) {
    throw new RangeError("Percentile values must be finite numbers.");
  }

  const sortedCopy = [...values];
  const rank = (p / 100) * (sortedCopy.length - 1);
  const lowerIndex = Math.floor(rank);
  const upperIndex = Math.ceil(rank);
  const lowerValue = selectKth(sortedCopy, lowerIndex);
  if (lowerIndex === upperIndex) return lowerValue;

  const upperValue = selectKth(sortedCopy, upperIndex);
  return lowerValue + (upperValue - lowerValue) * (rank - lowerIndex);
}
