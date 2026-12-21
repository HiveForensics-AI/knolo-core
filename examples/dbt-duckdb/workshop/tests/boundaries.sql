-- Check both controls as well as the two exactly on the cutoff.
with expected(parcel_id, old_cents, new_cents) as (
    values
        ('H-09', 0, 0),
        ('H-10', 0, 450),
        ('H-11', 450, 450),
        ('M-09', 0, 0),
        ('M-10', 450, 0),
        ('M-11', 450, 450)
)
select * from expected
except all
select parcel_id, old_cents, new_cents from {{ ref('parcel_fees') }}
