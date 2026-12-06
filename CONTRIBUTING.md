# Contributing Guide

Thank you for your interest in contributing to **N-Body Gravitational Dynamics**. This project combines physics, numerical methods, and modern web technologies, so contributions of many kinds are valuable - whether it is fixing bugs, improving performance, enhancing visuals, or refining documentation.

---

## Table of Contents

- [Getting Started](#getting-started)
- [Development Setup](#development-setup)
- [Project Philosophy](#project-philosophy)
- [Types of Contributions](#types-of-contributions)
- [Coding Standards](#coding-standards)
- [Commit Guidelines](#commit-guidelines)
- [Pull Request Process](#pull-request-process)
- [Reporting Issues](#reporting-issues)

---

## Getting Started

1. Fork the repository
2. Clone the repository:

    ```bash
    git clone https://github.com/richie-rich90454/n-body-sim.git
    cd n-body-sim
    ```

3. Install dependencies with Bun (recommended):

    ```bash
    bun install
    ```

4. Start the development server:

    ```bash
    bun run dev
    ```

---

## Development Setup

### Requirements

- Node.js 20.19 or newer
- Bun 1.x (recommended package manager and script runner)
- A modern browser (Chrome, Edge, or Safari for WebGPU; any current browser for the CPU fallback)

### Build Commands

```bash
bun run dev          # development server (HMR)
bun run build        # production build
bun run preview      # preview the production build
bun run test         # run the Vitest suite
bun run format       # format the repository with oxfmt
bun run format:check # verify formatting without writing
```

---

## Project Philosophy

This project prioritizes:

- **Physical correctness** over shortcuts
- **Reproducible initialization** (the same seed produces the same initial state)
- **Performance transparency** (no hidden approximations)
- **Educational clarity** (clean math, readable structure)

Avoid introducing:

- Approximate solvers (e.g., Barnes-Hut) unless explicitly scoped
- Hidden state mutations
- Non-deterministic parallel logic

The CPU and GPU paths implement the same physics, but floating-point summation order differs. They are expected to agree numerically, not bit for bit.

---

## Types of Contributions

### Physics and Math

- Improve numerical stability
- Add new integration schemes (must be well-justified)
- Improve energy conservation

### Performance

- Optimize WebGPU shaders
- Improve memory layout and cache behavior
- Reduce CPU-GPU synchronization overhead

### Visuals

- Shader improvements
- Post-processing effects
- Better color mapping or particle rendering

### Features

- New UI controls
- Additional diagnostics (e.g., angular momentum)
- Better educational explanations

### Bug Fixes

- CPU/GPU mismatch issues
- Race conditions in workers
- Rendering artifacts

### Documentation

- README improvements
- Better explanations (AP through advanced levels)
- Code comments

---

## Coding Standards

### General

- Use **TypeScript strict mode**
- Prefer **pure functions** where possible
- Avoid unnecessary allocations in hot paths
- Keep simulation logic separate from rendering

### Formatting

`oxfmt` is enforced:

```bash
bun run format
```

### Naming

- Use descriptive names:
    - `computeAcceleration`
    - `doStuff` (avoid)

### Structure

- `simulation/` - physics and execution
- `visuals/` - rendering only
- `math/` - reusable math and initialization logic

---

## Commit Guidelines

Follow a clean, consistent format:

```
type(scope): short description
```

### Examples

- `feat(webgpu): add fused leapfrog compute pass`
- `fix(cpu): resolve worker synchronization bug`
- `docs(readme): correct LaTeX rendering`
- `perf(simulation): reduce buffer copies`

### Types

- `feat` - new feature
- `fix` - bug fix
- `perf` - performance improvement
- `docs` - documentation
- `refactor` - code restructuring
- `test` - tests
- `chore` - tooling and configuration

---

## Pull Request Process

1. Create a feature branch:

    ```bash
    git checkout -b feature/my-change
    ```

2. Make your changes

3. Ensure:
    - The production build succeeds (`bun run build`)
    - TypeScript reports no errors (`bunx tsc --noEmit`)
    - Tests pass (`bun run test`)
    - Formatting is clean (`bun run format:check`)
    - The CPU and GPU paths agree numerically

4. Commit and push:

    ```bash
    git push origin feature/my-change
    ```

5. Open a Pull Request with:
    - A clear description
    - Screenshots (if visual changes)
    - Performance notes (if applicable)

---

### Review Criteria

Your PR will be evaluated based on:

- Correctness (physics and logic)
- Performance impact
- Code clarity
- Consistency with the project architecture

---

## Reporting Issues

When opening an issue, include:

- A clear description
- Steps to reproduce
- Expected versus actual behavior
- Browser and OS
- Screenshots or logs if relevant

---

## Additional Notes

- Keep PRs focused - avoid mixing unrelated changes
- Large features should be discussed in an issue first
- Respect the existing architecture unless proposing a justified redesign

---

## Acknowledgement

Contributions help improve both the **technical quality** and **educational value** of this project. Thanks for taking the time to contribute.
