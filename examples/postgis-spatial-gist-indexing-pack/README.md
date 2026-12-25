# PostGIS GiST/SP-GiST Spatial Indexing, SRID Alignment & Geometry Validity Knowledge Pack

Geospatial PostgreSQL engineering patterns for PostGIS GiST index usage, geography vs geometry SRID tradeoffs, and topology validation.

## Included Skills
- `postgis-gist-index-and-sargable-predicates` - GiST Spatial Index Usage, ST_DWithin Sargability & KNN Ordering
- `postgis-srid-geography-vs-geometry` - SRID Alignment, Geography vs Projected Geometry & Transform Costs
- `postgis-geometry-validity-and-topology` - ST_IsValid Enforcement, ST_MakeValid Repair & Spatial Clustering

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 1d237c95550cedc3c528cb5adf2d941868b1c1b8b5b14a8544343c16fc1d0ce3`)
- Verified `stateRoot`: `sha256-4f63d1b7476477eb244685f44f189fe2805f4659af4a2c8d51e19643c9b89126`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/postgis-spatial-gist-indexing-pack/build.mjs
node examples/postgis-spatial-gist-indexing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
