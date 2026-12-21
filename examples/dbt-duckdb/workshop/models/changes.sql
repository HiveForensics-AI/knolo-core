{{ config(post_hook="copy (select * from {{ this }} order by parcel_id) to 'changes.csv' (header, format csv)") }}

select *
from {{ ref('parcel_fees') }}
where delta_cents <> 0
