-- Keep unchanged parcels in the model: a missing rate must differ from a zero fee.
with rated as (
    select
        p.parcel_id,
        p.route,
        p.grams,
        r.revision,
        r.receipt_id,
        case
            when p.grams > r.cutoff_g
              or (p.grams = r.cutoff_g and r.inclusive = 1)
            then r.fee_cents
            else 0
        end as cents
    from {{ ref('parcels') }} p
    join {{ ref('rate_cards') }} r on p.route = r.route
)
select
    a.parcel_id,
    a.route,
    a.grams,
    a.cents as old_cents,
    b.cents as new_cents,
    b.cents - a.cents as delta_cents,
    a.receipt_id as old_receipt,
    b.receipt_id as new_receipt
from rated a
join rated b using (parcel_id)
where a.revision = 'old' and b.revision = 'new'
