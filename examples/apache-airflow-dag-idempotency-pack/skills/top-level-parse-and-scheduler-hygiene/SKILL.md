# Avoiding TopLevelDagParsing Bottlenecks in Airflow

## Keep Module-Level Imports & Queries Out of DAG Files
The Airflow DAG File Processor re-imports every Python file in `dags/` every 30 seconds (`TopLevelDagParsing`).
- Never call `Variable.get()`, `Connection.get()`, HTTP APIs, or SQL queries at module top level; fetch them inside task callables or Jinja templates (`{{ var.value.my_key }}`) so they execute only at task runtime.
- Defer heavy imports (`pandas`, `torch`, `boto3`, warehouse SDKs) inside task functions or `@task.virtualenv` / `KubernetesPodOperator` containers so scheduler CPU stays low and DAG parsing completes under 1 second.\n