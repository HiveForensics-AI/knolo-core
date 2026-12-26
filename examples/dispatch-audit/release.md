# Seabird dispatch for the morning shift

Release at most three vans. Each van leaves the depot once, visits its stops in
order, then returns. Stop IDs are one-based positions in the stops array. Each
row gives x, y and crates. All crates for one stop travel together. A van
carries at most nine crates. There is no charge for an unused van.

Round each Euclidean leg to the nearest integer before adding. Include both
depot legs. Use the smaller total among feasible plans. Integer coordinates
make a half-unit tie impossible.

```json
{
  "capacity": 9,
  "vehicles": 3,
  "depot": [10, 10],
  "stops": [[8, 4, 3], [15, 13, 2], [13, 7, 5], [15, 15, 2],
            [6, 3, 4], [4, 9, 3], [13, 9, 4]],
  "cost": "nearest-integer-per-leg"
}
```

# Survey mileage

For a fuel estimate, retain the fractional length of each leg. Round only the
full fleet total for display. This estimate can rank plans in a different order
from the morning dispatch rule. Always label which measure a number uses.
