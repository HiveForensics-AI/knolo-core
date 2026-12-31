---
name: index-inheritance-and-dependency-confusion-defense
description: Configure devpi private index inheritance with mirror_whitelist carefully to prevent Python dependency confusion.
---
# devpi Index Inheritance & Dependency-Confusion Prevention

## Operational Guidance
- Keep private package names strictly out of mirror_whitelist on internal devpi indexes (mirror_whitelist_inheritance_intersection_type=intersection) so public PyPI uploads with identical names can never shadow internal packages.
- Use staged index inheritance (team/staging -> team/prod -> root/pypi) so newly built wheels pass integration tests on staging before atomic devpi push promotion to prod.
