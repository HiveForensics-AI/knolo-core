---
name: cypress-intercept-aliases-and-retryability
description: Eliminate timing flakes in Cypress by registering cy.intercept aliases before triggering actions and respecting command retryability rules.
---
# Cypress Deterministic Network Waits & Retryability

## Anti-Flake Patterns
- Ban arbitrary numeric sleeps (`cy.wait(3000)`) in `cypress` specs; register `cy.intercept('POST', '/api/orders').as('createOrder')` **before** clicking the submit button, then `cy.wait('@createOrder').its('response.statusCode').should('eq', 201)`.
- Keep queries and assertions chained cleanly (`cy.get('[data-cy=status]').should('contain', 'Paid')`) and avoid detaching DOM references across async re-renders by re-querying from stable `data-cy` attributes.
- Never assign return values of Cypress commands synchronously (`const text = cy.get(...)` fails); use `.then()` or aliases.
