# Deferrable Sensors, Pools & XCom Size Limits

## Preventing Worker Slot Starvation
- Replace long-running `mode="poke"` sensors with **deferrable operators** (`deferrable=True`, backed by the Airflow Triggerer) or `mode="reschedule"` so waiting tasks never occupy Celery/K8s worker slots for hours.
- Never pass DataFrames or megabyte JSON blobs through XCom (which bloats the Airflow metadata Postgres database); write artifacts to S3/GCS and pass only the object URI and SHA-256 digest in XCom.
- Assign shared external databases/APIs dedicated Airflow **Pools** to bound concurrent connection bursts across independent DAGs.\n