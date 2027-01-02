---
name: under-constrained-signals-and-operators
description: Audit Circom and Halo2 circuits for unconstrained witness assignments, missing output wiring, and non-deterministic hints.
---
# Under-Constrained Signals, <-- vs <== & Unused Public Inputs

## Constraint Completeness
- Audit every unconstrained assignment (`<--` in `circom` or unconstrained advice column in Halo2) to prove that subsequent R1CS/PLONK polynomial constraints uniquely determine the witness value; never assume witness-generator code enforces soundness.
- Confirm every instantiated sub-component's output signals are actually constrained (especially `IsZero`, `LessThan`, `Num2Bits`) and verify public inputs participate in at least one non-trivial constraint so Groth16 optimizers do not strip them.
