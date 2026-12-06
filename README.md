# N-body gravitational dynamics

[![Live demo](https://img.shields.io/badge/live-demo-8ab4d8?style=flat-square)](https://richie-rich90454.github.io/n-body-sim/) [![Deploy](https://github.com/richie-rich90454/n-body-sim/actions/workflows/deploy.yml/badge.svg)](https://github.com/richie-rich90454/n-body-sim/actions/workflows/deploy.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-8a8a8a?style=flat-square)](LICENSE) [![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/) [![WebGPU](https://img.shields.io/badge/WebGPU-WGSL-4a4a4a?style=flat-square)](https://www.w3.org/TR/webgpu/) [![Star this repo](https://img.shields.io/badge/star-this%20repo-8ab4d8?style=flat-square&logo=github)](https://github.com/richie-rich90454/n-body-sim)

**Live demo:** [richie-rich90454.github.io/n-body-sim](https://richie-rich90454.github.io/n-body-sim/)

![N-body galaxy simulation with a bright nucleus and spiral disk](public/og-image.png)

A high-performance N-body particle simulation written in TypeScript. It uses **WebGPU compute shaders** for the primary physics path and falls back to a **multi-threaded CPU engine** built on Web Workers and `SharedArrayBuffer`. The project doubles as an educational resource for advanced placement physics and calculus, a hardware benchmark, and a demonstration of general-purpose GPU computing in the browser.

---

## Table of Contents

- [Who it is for](#who-it-is-for)
- [Architecture Overview](#architecture-overview)
- [Features](#features)
- [Physics and Numerical Methods](#physics-and-numerical-methods)
    - [Gravitational Force](#gravitational-force)
    - [Integration Schemes](#integration-schemes)
    - [Softening](#softening)
    - [Galaxy Initialization](#galaxy-initialization)
- [Parallel Execution](#parallel-execution)
    - [WebGPU Path](#webgpu-path)
    - [CPU Fallback](#cpu-fallback)
- [Control Parameters](#control-parameters)
- [Energy Drift Monitoring](#energy-drift-monitoring)
- [Project Structure](#project-structure)
- [Installation and Usage](#installation-and-usage)
- [Benchmark Mode](#benchmark-mode)
- [Cross-Origin Isolation (COOP/COEP)](#cross-origin-isolation-coopcoep)
- [Technology Stack](#technology-stack)
- [Support](#support)
- [License](#license)

---

## Who it is for

- Students and teachers in AP Physics C, AP Physics 1, and Calculus BC/AB who want to see the equations drive a live system.
- Graphics and systems engineers comparing a WebGPU compute path with a multi-threaded CPU fallback.
- Anyone benchmarking exact N-body force summation from 1,000 to 20,000 particles.

---

## Architecture Overview

The simulation is composed of loosely coupled modules. The following diagram shows the data flow and component relationships.

```mermaid
flowchart TD
    A[User Interface] --> B[lil-gui Control Panel]
    A --> C[Info Modal]
    C --> D[KaTeX and Mermaid Explanations]
    B --> E[SimConfig]
    E --> F[animationLoop]
    F --> G{WebGPU Available?}
    G -->|Yes| H[WebGPUForce]
    G -->|No| I[SimulationManager]
    I --> J[Web Workers]
    J --> K["SharedArrayBuffer (when isolated)"]
    H --> L[WGSL Compute Shaders]
    L --> M[GPU Buffers]
    M --> N[Staging Readback]
    N --> P[ParticleSystem]
    J --> O["leapfrog.ts (CPU)"]
    O --> P
    P --> Q[Three.js Renderer]
    Q --> R["PostFX (Bloom)"]
    R --> S[Screen]
    F --> T[Energy Worker]
    T --> U[Energy Drift Display]
    F --> V[Rotation Curve]
```

In the **GPU path**, the entire integration - force evaluation, half-kick, drift, and the second half-kick - runs on the GPU through custom WGSL compute shaders. The main thread uploads state when needed and reads back the integrated particle array through a staging buffer. In the **CPU fallback**, Web Workers compute forces while the main thread applies the leapfrog stages from `leapfrog.ts`. Particle color updates and post-processing are shared by both paths.

---

## Features

- **Exact $\mathcal{O}(N^2)$ direct gravitational force summation** - no tree-code approximations.
- **WebGPU acceleration** - custom WGSL compute shaders evaluate forces and run the full integration on the GPU. The force, kick, drift, and final kick stages are dispatched in order inside one compute pass.
- **CPU fallback** - a pool of Web Workers computes forces. When the page is cross-origin isolated, all workers read the same `SharedArrayBuffer` without copying; otherwise each message carries a snapshot of the current state. Workers return packed acceleration slices and recycle each transferred buffer between phases.
- **Symplectic integrators** - second-order leapfrog (Störmer-Verlet) by default, with an optional fourth-order Yoshida composition.
- **Real-time 3D visualization** - Three.js point sprites with diffraction spikes, `UnrealBloomPass` bloom, and a procedurally generated accretion-disk sprite for the black hole.
- **Rotation curve graph** - a canvas overlay showing binned tangential velocity versus galactocentric radius.
- **Energy drift monitoring** - total mechanical energy is computed asynchronously by a dedicated Web Worker and displayed as a percentage change.
- **Deterministic galaxy initialization** - the same seed produces the same initial positions, velocities, and masses.
- **Fully interactive controls** - a `lil-gui` panel exposes every physical and rendering parameter with descriptive tooltips.
- **Multi-level educational explanations** - content for AP Physics C, AP Physics 1, Calculus BC/AB, middle school, elementary school, and technical audiences, rendered with KaTeX and Mermaid.

---

## Physics and Numerical Methods

### Gravitational Force

The force between particles $i$ and $j$ follows Newton's law of universal gravitation with a softening length $\varepsilon$:

$$
\vec{F}_{ij} = G\,\frac{m_i m_j}{(r_{ij}^2 + \varepsilon^2)^{3/2}}\;\vec{r}_{ij}
$$

where $\vec{r}_{ij} = \vec{x}_j - \vec{x}*i$, $r*{ij} = \lVert\vec{r}_{ij}\rVert$, $G$ is the gravitational constant, and $\varepsilon$ is the softening parameter. The net force on particle $i$ is the vector sum over all $j \neq i$:

$$
\vec{F}_{\text{net},\,i} = \sum_{j \neq i} \vec{F}_{ij}
$$

Acceleration follows from Newton's second law, $\vec{a}_i = \vec{F}_{\text{net},\,i} / m_i$. The implementation uses Newton's third law to compute each pair once and applies equal and opposite accelerations to both particles.

### Integration Schemes

The default integrator is the **leapfrog (kick-drift-kick)** algorithm. For a substep of duration $\delta t = \Delta t / N_{\text{sub}}$:

```mermaid
flowchart LR
    A[Start: x0, v0] --> B["Compute a0 from x0"]
    B --> C["v_half = v0 + a0 * dt / 2"]
    C --> D["x1 = x0 + v_half * dt"]
    D --> E["Compute a1 from x1"]
    E --> F["v1 = v_half + a1 * dt / 2"]
    F --> G[End: x1, v1]
```

In mathematical form:

$$
\begin{aligned}
\vec{v}(t + \tfrac{\delta t}{2}) &= \vec{v}(t) + \vec{a}(t)\,\frac{\delta t}{2} \\[4pt]
\vec{x}(t + \delta t) &= \vec{x}(t) + \vec{v}(t + \tfrac{\delta t}{2})\,\delta t \\[4pt]
\vec{a}(t + \delta t) &\gets \text{computed from } \vec{x}(t + \delta t) \\[4pt]
\vec{v}(t + \delta t) &= \vec{v}(t + \tfrac{\delta t}{2}) + \vec{a}(t + \delta t)\,\frac{\delta t}{2}
\end{aligned}
$$

Leapfrog is **symplectic**: it preserves the geometric structure of the Hamiltonian $H = T + U$, producing bounded energy error over long runs instead of the unbounded drift typical of non-symplectic methods.

The optional **Yoshida-4** integrator composes three leapfrog stages into a fourth-order symplectic scheme. With

$$
w_1 = \frac{1}{2 - \sqrt[3]{2}}, \qquad w_0 = \frac{-\sqrt[3]{2}}{2 - \sqrt[3]{2}},
$$

the step is $\mathcal{S}(w_1\delta t)\,\mathcal{S}(w_0\delta t)\,\mathcal{S}(w_1\delta t)$, where $\mathcal{S}$ is one leapfrog step. The GPU evaluates the three stages directly; the CPU path applies the equivalent four kick-drift phases. The coefficients satisfy $2w_1 + w_0 = 1$.

### Softening

Without softening ($\varepsilon = 0$), the $r_{ij}^{-2}$ singularity produces arbitrarily large accelerations during close encounters, which violates energy conservation and causes unphysical ejections. The softening length $\varepsilon$ regularizes the force at small separations while leaving large-scale dynamics essentially unchanged.

### Galaxy Initialization

`initializeGalaxy` builds a central nucleus of mass 20,000 surrounded by an exponential disk with a total mass of 50,000. Disk particles receive circular velocities from the combined nucleus and disk potential, plus seeded radial, tangential, and vertical velocity dispersion. The seeded `mulberry32` generator makes the initial state reproducible. After generation, the code subtracts the center-of-mass position and velocity so the galaxy does not drift across the scene.

The nucleus is a normal gravitating particle; it is not pinned in place. The **Inject Black Hole** control promotes a random disk particle to a supermassive black hole, zeroes its velocity, and restores any previous black hole to a normal stellar mass so only one black hole exists at a time.

---

## Parallel Execution

The $\mathcal{O}(N^2)$ force evaluation is the computational bottleneck. The simulation selects one of two strategies based on browser capabilities.

### WebGPU Path

```mermaid
sequenceDiagram
    participant Main as Main Thread
    participant GPU as GPU
    participant Buf as Buffers (stateA, stateB, accel, staging)
    Main->>Buf: writeBuffer(stateA, initial data)
    loop for each substep and Yoshida-4 stage
        Main->>GPU: Submit command buffer (accel from stateA, leapfrog1, accel from stateB, leapfrog2)
        GPU->>Buf: Execute compute passes, write stateA
    end
    Main->>GPU: copyBufferToBuffer(stateA -> staging)
    GPU-->>Main: staging.mapAsync()
    Main->>Main: Read final state, swap render and physics buffers
    Main->>Main: ParticleSystem.update(renderBuffer)
```

- One invocation per particle is launched via `dispatchWorkgroups`.
- The acceleration shader stages 256-particle tiles through workgroup memory to reduce global memory traffic.
- The uniform buffer carries $G$, $\varepsilon^2$, $\delta t$, and $\delta t/2$; particle data lives in storage buffers.
- Two leapfrog shaders perform the half-kick plus drift and the second half-kick, reading one state buffer and writing another.
- Each stage is dispatched in order inside one compute pass; WebGPU inserts implicit memory barriers between dispatches. The final state is copied to a staging buffer and read back asynchronously. Double-buffered staging avoids overlapping `mapAsync` calls.

### CPU Fallback

```mermaid
sequenceDiagram
    participant Main as Main Thread
    box Shared Memory
    participant SAB as SharedArrayBuffer
    end
    participant W1 as Worker 1
    participant W2 as Worker 2
    participant Wn as Worker N

    Main->>SAB: Allocate and write initial particle data (x, v, m)
    loop for each substep
        Main->>W1: dispatch force chunk
        Main->>W2: dispatch force chunk
        Main->>Wn: dispatch force chunk
        W1->>SAB: Read all particle data (read-only)
        W2->>SAB: Read all particle data (read-only)
        Wn->>SAB: Read all particle data (read-only)
        W1-->>Main: packed acceleration
        W2-->>Main: packed acceleration
        Wn-->>Main: packed acceleration
        Main->>SAB: Apply first half-kick and drift (CPU, leapfrog.ts)
        Main->>W1: dispatch force chunk
        Main->>W2: dispatch force chunk
        Main->>Wn: dispatch force chunk
        W1->>SAB: Read updated particle data
        W2->>SAB: Read updated particle data
        Wn->>SAB: Read updated particle data
        W1-->>Main: packed acceleration
        W2-->>Main: packed acceleration
        Wn-->>Main: packed acceleration
        Main->>SAB: Apply second half-kick (CPU)
    end
    Main->>Main: ParticleSystem.update()
```

- When cross-origin isolation is available, a single `SharedArrayBuffer` holds positions, velocities, and masses for all particles.
- Workers receive the index range they own and return transferable, packed acceleration slices; the manager recycles each buffer between phases.
- The manager waits for every worker before applying each kick, so all workers read the same coordinate snapshot for each force evaluation.
- Without isolation, worker messages carry a copy of the particle array instead of sharing memory.

Both paths implement the same physics, but floating-point summation order and shader compilation can differ. Results are **numerically equivalent rather than bit-identical**.

---

## Control Parameters

| Parameter | Range | Default | Description |
| :-- | :-- | :-- | :-- |
| **G constant** | 1.0 - 4.0 | 2.0 | Scales gravitational interaction strength. |
| **Softening $\varepsilon$** | 1.0 - 50.0 | 10.0 | Smoothing length added to the squared distance. |
| **Singular mass** | 5,000 - 500,000 | 150,000 | Mass assigned to the injected black hole. |
| **Time step $\Delta t$** | 0.005 - 0.05 | 0.016 | Base integration step; smaller values reduce truncation error. |
| **Sub-steps per frame** | 1 - 5 | 2 | Integration substeps per rendered frame. |
| **Integrator** | `leapfrog`, `yoshida4` | `leapfrog` | Second-order or fourth-order symplectic scheme. |
| **Time scale** | 0.1 - 3.0 | 1.0 | Multiplier for simulation speed. |
| **Point size** | 2.0 - 6.0 | 4.0 | Rendered star radius, scaled by depth in the vertex shader. |
| **Bloom intensity** | 0.0 - 3.0 | 1.5 | Strength of `UnrealBloomPass`; reduced automatically when zoomed out. |
| **Auto rotate** | Boolean | true | Rotates the camera around the galaxy. |
| **Particle count** | 1,000 - 20,000 | 6,000 | Number of simulated bodies; resets the simulation when released. |
| **Random seed** | 1 - 99,999 | 12,345 | Seed for galaxy initialization; resets the simulation when released. |
| **Pause simulation** | Boolean | false | Freezes physics updates while leaving camera controls active. |

---

## Energy Drift Monitoring

Total mechanical energy is computed as:

$$
E_{\text{total}} = \sum_i \frac{1}{2} m_i v_i^2 - \sum_{i < j} G\,\frac{m_i m_j}{\sqrt{r_{ij}^2 + \varepsilon^2}}
$$

This $\mathcal{O}(N^2)$ calculation runs in a dedicated Web Worker so it never blocks the main thread. The main loop requests a fresh sample roughly every 500 ms and displays the relative drift since the last baseline reset. The baseline resets when the galaxy is rebuilt or a black hole is injected. Larger time steps, close encounters, and higher particle counts increase drift.

---

## Project Structure

```
src/
├── math/
│   ├── PhysicsEngine.ts            # Galaxy initialization, STRIDE, seeded RNG
│   ├── force.ts                    # Direct O(N^2) force kernel (CPU)
│   ├── PhysicsEngine.test.ts       # Two-body force tests
│   └── initializeGalaxy.test.ts    # Center-of-mass tests
├── simulation/
│   ├── SimulationManager.ts        # CPU worker pool and integrator phases
│   ├── physics.worker.ts           # Worker entry point for force evaluation
│   ├── WebGPUForce.ts              # WebGPU device, pipelines, shaders, readback
│   ├── leapfrog.ts                 # Leapfrog and Yoshida-4 CPU kernels
│   ├── leapfrog.test.ts            # Energy-preservation tests
│   ├── energy.ts                   # Total mechanical energy
│   ├── energy.worker.ts            # Asynchronous energy worker
│   └── energy.test.ts              # Hand-computed energy tests
├── visuals/
│   ├── SceneRenderer.ts            # Three.js scene, camera, OrbitControls
│   ├── ParticleSystem.ts           # Multi-layer point rendering and star sprites
│   ├── PostFX.ts                   # Bloom post-processing
│   ├── UIController.ts             # lil-gui panel with tooltips
│   ├── RotCurve.ts                 # Rotation curve canvas overlay
│   └── shaders/                    # GLSL point and background-star shaders
├── script.ts                       # Application entry point
├── style.css                       # Overlay, modal, and panel styles
├── ui.ts                           # FPS and energy HUD, modal and tab logic
├── explanations.ts                 # KaTeX and Mermaid educational content
├── simulation.ts                   # Core state and GPU/CPU orchestration
└── vite-env.d.ts                   # TypeScript declarations for asset imports
```

---

## Installation and Usage

**Requirements:** Node.js 20.19 or newer, Bun 1.x (recommended), and a modern browser. WebGPU acceleration requires a browser with WebGPU enabled; other browsers use the CPU engine automatically.

Try the hosted build at [richie-rich90454.github.io/n-body-sim](https://richie-rich90454.github.io/n-body-sim/), or run it locally:

```bash
git clone https://github.com/richie-rich90454/n-body-sim.git
cd n-body-sim
bun install
bun run dev       # development server with HMR
bun run build     # production build into dist/
bun run preview   # serve the production build locally
bun run test      # run the Vitest suite
```

Open the printed URL, then use the mouse or trackpad to rotate, zoom, and pan. The `lil-gui` panel on the right controls every parameter. The information button in the top-left corner opens the multi-level explanation panel.

---

## Benchmark Mode

Append `?benchmark` to the URL to skip the UI and run the physics loop as fast as possible. The console reports steps per second and energy drift once per second:

```
https://<host>/<base>/?benchmark
```

---

## Cross-Origin Isolation (COOP/COEP)

The CPU fallback uses `SharedArrayBuffer` when the document is **cross-origin isolated**, which lets multiple Web Workers read the same particle data without copying. Browsers expose `SharedArrayBuffer` only when the server sends these headers on every response:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

When both headers are present, `self.crossOriginIsolated` is `true`. If they are missing, the simulation still runs, but worker messages carry copies of the particle array instead of sharing memory. WebGPU acceleration is unaffected.

### Vite dev and preview servers

`vite.config.ts` applies the headers to both `server` and `preview`, so `bun run dev` and `bun run preview` work without extra configuration:

```ts
const isolationHeaders = {
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Embedder-Policy": "require-corp",
};

export default defineConfig({
    server: { headers: isolationHeaders },
    preview: { headers: isolationHeaders },
});
```

### Static hosts

For hosts that read a `_headers` or `headers` config file, add both headers to all routes.

**Netlify** (`public/_headers`):

```
/*
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: require-corp
```

**Vercel** (`vercel.json`):

```json
{
    "headers": [
        {
            "source": "/(.*)",
            "headers": [
                { "key": "Cross-Origin-Opener-Policy", "value": "same-origin" },
                { "key": "Cross-Origin-Embedder-Policy", "value": "require-corp" }
            ]
        }
    ]
}
```

### nginx

```nginx
add_header Cross-Origin-Opener-Policy "same-origin" always;
add_header Cross-Origin-Embedder-Policy "require-corp" always;
```

### GitHub Pages caveat

GitHub Pages does not support custom HTTP headers, so a `github.io` deployment cannot be cross-origin isolated. The simulation still works through the non-shared CPU fallback. For full multi-threaded CPU performance, deploy to a host that allows custom headers.

---

## Technology Stack

| Category            | Technology                                          |
| ------------------- | --------------------------------------------------- |
| Language            | TypeScript 7.0                                      |
| Build Tool          | Vite 8.4                                            |
| GPU Acceleration    | WebGPU (WGSL compute shaders, `dispatchWorkgroups`) |
| CPU Parallelism     | Web Workers, `SharedArrayBuffer` (when isolated)    |
| 3D Rendering        | Three.js 0.187, custom GLSL point sprites           |
| Post-Processing     | Three.js addons (`UnrealBloomPass`)                 |
| Color Interpolation | chroma-js 3.3                                       |
| Diagrams & Notation | Mermaid 12.4, KaTeX 0.19                            |
| UI Controls         | lil-gui 0.21                                        |
| Code Formatting     | oxfmt 0.81                                          |
| Testing             | Vitest 5.1                                          |
| Type Packages       | `@webgpu/types`, `@types/three`, `@types/chroma-js` |

---

## Support

If this simulation is useful for a class, a benchmark, or a paper, star the repository so other people can find it. Bug reports and pull requests are welcome.

[Star this repository](https://github.com/richie-rich90454/n-body-sim) · [Report an issue](https://github.com/richie-rich90454/n-body-sim/issues)

---

## License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details.
