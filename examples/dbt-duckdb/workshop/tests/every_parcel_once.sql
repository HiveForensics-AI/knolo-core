-- A missing rate drops a row. A duplicate rate multiplies it.
with expected as (
    select parcel_id from {{ ref('parcels') }}
),
actual as (
    select parcel_id from {{ ref('parcel_fees') }}
)
(select * from expected except all select * from actual)
union all
(select * from actual except all select * from expected)
