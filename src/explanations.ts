// src/explanations.ts
import pkg from "../package.json";

let mermaidModule: typeof import("mermaid") | null = null;

const SYSTEM_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

async function getMermaid(): Promise<typeof import("mermaid")> {
    if (!mermaidModule) {
        mermaidModule = await import("mermaid");
        mermaidModule.default.initialize({
            startOnLoad: false,
            theme: "dark",
            layout: "dagre",
            fontFamily: SYSTEM_FONT,
            themeVariables: {
                background: "#1f1f1f",
                primaryColor: "#2a2a2a",
                primaryTextColor: "#e6e6e6",
                primaryBorderColor: "#4a4a4a",
                lineColor: "#6b6b6b",
                secondaryColor: "#262626",
                tertiaryColor: "#222222",
                mainBkg: "#2a2a2a",
                nodeBorder: "#4a4a4a",
                clusterBkg: "#262626",
                clusterBorder: "#3a3a3a",
                edgeLabelBackground: "#1f1f1f",
                actorFontFamily: SYSTEM_FONT,
                noteFontFamily: SYSTEM_FONT,
                messageFontFamily: SYSTEM_FONT,
                signalFontFamily: SYSTEM_FONT,
                fontSize: "12px",
            },
        });
    }
    return mermaidModule;
}

export async function runMermaidDiagrams(nodes: HTMLElement[]): Promise<void> {
    if (nodes.length === 0) return;
    const mermaid = await getMermaid();
    await mermaid.default.run({ nodes });
}

let katexPromise: Promise<typeof import("katex")> | null = null;

function loadKatex(): Promise<typeof import("katex")> {
    katexPromise ??= Promise.all([import("katex"), import("katex/dist/katex.min.css")]).then(
        ([katex]) => katex,
    );
    return katexPromise;
}

function mermaidDiagram(code: string): string {
    return `<pre class="mermaid">${code}</pre>`;
}

type DepMap = Record<string, string>;
const allPkg: DepMap = {
    ...(pkg.dependencies as DepMap),
    ...(pkg.devDependencies as DepMap),
};

function ver(npmName: string): string {
    const v = allPkg[npmName];
    return v ? `v${v.replace(/^[\^~]/, "")}` : "";
}

function badge(displayName: string, npmName?: string): string {
    const v = npmName ? ver(npmName) : "";
    return `<span class="tech-badge">${displayName}${v ? ` ${v}` : ""}</span>`;
}

const depOrder = [
    "three",
    "lil-gui",
    "katex",
    "chroma-js",
    "mermaid",
    "typescript",
    "vite",
    "oxfmt",
    "vitest",
    "@types/three",
    "@types/chroma-js",
    "@webgpu/types",
];

function depItem(npmName: string): string {
    const v = allPkg[npmName];
    if (!v) return "";
    const isDev = npmName in (pkg.devDependencies as DepMap);
    return `<li><code>${npmName}</code> ${v}${isDev ? " (dev)" : ""}</li>`;
}

const depList = depOrder.map(depItem).filter(Boolean).join("\n      ");

export const eq = {
    F_ij: String.raw`F_{ij} = G \cdot \frac{m_i \cdot m_j}{r_{ij}^2}`,
    F_net: String.raw`\vec{F}_{\text{net}, i} = \sum_{j \neq i} \vec{F}_{ij}`,
    leapfrog1: String.raw`\begin{aligned} \vec{v}(t + \frac{\Delta t}{2}) &= \vec{v}(t) + \vec{a}(t) \cdot \frac{\Delta t}{2} \\ \vec{x}(t + \Delta t) &= \vec{x}(t) + \vec{v}(t + \frac{\Delta t}{2}) \cdot \Delta t \end{aligned}`,
    leapfrog2: String.raw`\vec{v}(t + \Delta t) = \vec{v}(t + \frac{\Delta t}{2}) + \vec{a}(t + \Delta t) \cdot \frac{\Delta t}{2}`,
    force_soft: String.raw`\vec{F}_{ij} = G \cdot \frac{m_i \cdot m_j}{(r_{ij}^2 + \varepsilon^2)^{3/2}} \cdot \vec{r}_{ij}`,
    energy: String.raw`E_{\text{total}} = \sum_i \frac{1}{2} m_i v_i^2 - \sum_{i < j} G \frac{m_i m_j}{\sqrt{r_{ij}^2 + \varepsilon^2}}`,
    F_simple: String.raw`F = G \frac{m_1 m_2}{r^2}`,
    v_half: String.raw`v_{\text{half}} = v + a \cdot \frac{\Delta t}{2}`,
    x_new: String.raw`x_{\text{new}} = x + v_{\text{half}} \cdot \Delta t`,
    F_basic: String.raw`F = G \frac{m_1 m_2}{r^2}`,
    accel: String.raw`a = \frac{F}{m}`,
    velocity_update: String.raw`v_{\text{new}} = v + a \cdot \Delta t`,
    position_update: String.raw`x_{\text{new}} = x + v \cdot \Delta t`,
    accel_vec: String.raw`\vec{a}_i = \frac{\vec{F}_{\text{net}, i}}{m_i}`,
    sigma_f: String.raw`\Sigma F = m a`,
};

const architectureDiagram = `
flowchart TD
    A[User Interface] --> B[lil-gui Control Panel]
    A --> C[Info Modal]
    C --> D[KaTeX Explanations]
    B --> E[SimConfig]
    E --> F[animationLoop]
    F --> G{WebGPU Available?}
    G -->|Yes| H[WebGPUForce]
    G -->|No| I[SimulationManager]
    I --> J[Web Workers]
    J --> K[SharedArrayBuffer]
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
`;

const leapfrogDiagram = `
flowchart LR
    A[Start: x0, v0] --> B[Compute a0 from x0]
    B --> C[v_half = v0 + a0 * dt / 2]
    C --> D[x1 = x0 + v_half * dt]
    D --> E[Compute a1 from x1]
    E --> F[v1 = v_half + a1 * dt / 2]
    F --> G[End: x1, v1]
`;

const gpuPathDiagram = `
sequenceDiagram
    participant Main as Main Thread
    participant GPU as GPU
    participant Buf as Buffers (stateA, stateB, accel, staging)
    Main->>Buf: writeBuffer(stateA, initial data)
    loop for each substep and Yoshida-4 stage
        Main->>GPU: Submit command buffer (accel from stateA, leapfrog1, accel from stateB, leapfrog2)
        GPU->>Buf: executes the dispatches in one compute pass, writes stateA
    end
    Main->>GPU: copyBufferToBuffer(stateA -> staging)
    GPU-->>Main: staging.mapAsync()
    Main->>Main: read final state, swap render/physics buffers
    Main->>Main: ParticleSystem.update(renderBuffer)
`;

const cpuPathDiagram = `
sequenceDiagram
    participant Main as Main Thread
    box Shared Memory
    participant SAB as SharedArrayBuffer
    end
    participant W1 as Worker 1
    participant W2 as Worker 2
    participant Wn as Worker N

    Main->>SAB: allocate & write initial particle data (x,v,m)
    loop for each substep
        Main->>W1: dispatch force chunk
        Main->>W2: dispatch force chunk
        Main->>Wn: dispatch force chunk
        activate W1
        activate W2
        activate Wn
        W1->>SAB: read all particle data (read-only)
        W2->>SAB: read all particle data (read-only)
        Wn->>SAB: read all particle data (read-only)
        W1-->>Main: packed acceleration
        W2-->>Main: packed acceleration
        Wn-->>Main: packed acceleration
        deactivate W1
        deactivate W2
        deactivate Wn
        Main->>SAB: apply first half-kick & drift (CPU)
        Main->>W1: dispatch force chunk
        Main->>W2: dispatch force chunk
        Main->>Wn: dispatch force chunk
        activate W1
        activate W2
        activate Wn
        W1->>SAB: read updated particle data
        W2->>SAB: read updated particle data
        Wn->>SAB: read updated particle data
        W1-->>Main: packed acceleration
        W2-->>Main: packed acceleration
        Wn-->>Main: packed acceleration
        deactivate W1
        deactivate W2
        deactivate Wn
        Main->>SAB: apply second half-kick (CPU)
    end
    Main->>Main: ParticleSystem.update()
`;

export async function buildExplanations() {
    const katex = (await loadKatex()).default;
    const renderFormula = (tex: string, displayMode: boolean = true): string => {
        try {
            return katex.renderToString(tex, { displayMode, throwOnError: false });
        } catch {
            return `<span style="color:red">${tex}</span>`;
        }
    };
    const renderInline = (tex: string): string => renderFormula(tex, false);

    return {
        advanced: `
    <p>A high-performance N-body galaxy simulation built for <strong>AP Physics C: Mechanics</strong> and <strong>AP Calculus BC</strong>. It combines a symplectic integrator, rigorous vector calculus, and modern GPU acceleration to deliver physically accurate orbits and real-time interactivity.</p>
    <h3>Physics foundation</h3>
    <p><span class="highlight">Newton's Law of Universal Gravitation</span> in vector form: every pair of particles attracts each other along the line joining them. The magnitude is proportional to the product of their masses and inversely proportional to the square of their separation.</p>
    <div class="equation">${renderFormula(eq.F_ij)}</div>
    <p>By the <span class="highlight">superposition principle</span>, the net force on a particle is the vector sum of all individual gravitational forces. For N particles this requires ${renderInline("O(N^2)")} pairwise interactions per time step.</p>
    <div class="equation">${renderFormula(eq.F_net)}</div>
    <p>Acceleration follows from Newton's second law: ${renderInline(eq.accel_vec)}. The resulting equations of motion are a coupled system of second-order ordinary differential equations.</p>
    <h3>Numerical integration (AP Calculus BC)</h3>
    <p>Only the two-body problem has an analytical solution; for N > 2 we must approximate numerically. The simulation uses the <span class="highlight">Leapfrog (Störmer-Verlet) integrator</span>, a second-order symplectic method. Symplectic integrators preserve the geometric structure of Hamiltonian systems, giving excellent long-term energy conservation compared to simple Euler methods.</p>
    <p>The algorithm splits each time step ${renderInline("\\Delta t")} into a "kick-drift-kick" sequence:</p>
    <div class="equation">${renderFormula(eq.leapfrog1)}</div>
    <p>After positions are updated, accelerations are recomputed from the new configuration, and the second half-kick completes the velocity:</p>
    <div class="equation">${renderFormula(eq.leapfrog2)}</div>
    <p>The <span class="highlight">Sub-steps per frame</span> slider divides each Δt into multiple smaller increments, reducing truncation error without slowing visual playback. A larger Δt increases the local error, visible as a rise in the <span class="highlight">Energy Drift</span> percentage.</p>
    <h3>Softening and regularization</h3>
    <p>When particles nearly collide, the ${renderInline("1/r^2")} singularity causes arbitrarily large forces. We introduce a <span class="highlight">softening length ε</span> that smooths the force at small separations:</p>
    <div class="equation">${renderFormula(eq.force_soft)}</div>
    <p>This keeps the integration stable without affecting large-scale dynamics.</p>
    <h3>Galactic nucleus and black hole injection</h3>
    <p>A central <strong>nucleus particle</strong> of mass 20,000 dominates the mass budget near the center and keeps the inner orbits coherent. It is a normal gravitating body: the force solver integrates it like every other particle, so it can drift and respond to the disk. The visual black hole sprite is hidden until a black hole is injected.</p>
    <p>Clicking <span class="highlight">"Inject Black Hole"</span> turns a random disk particle into a supermassive black hole with mass <span class="highlight">Singular Mass</span> (default 150,000) and zeroes its velocity. If a black hole already exists, its original stellar mass is restored, so the simulation keeps a single black hole. Because the black hole can appear anywhere in the disk, it immediately scatters nearby stars as it plunges toward the nucleus, often ejecting them via the gravitational slingshot effect.</p>
    <h3>Energy and stability monitoring</h3>
    <p>Total mechanical energy is computed on-the-fly by a dedicated web worker:</p>
    <div class="equation">${renderFormula(eq.energy)}</div>
    <p>The percentage change since the last reset is displayed as <span class="highlight">Energy Drift</span>. A well-tuned leapfrog run with ε=10 and 2 substeps keeps drift small; larger time steps, close encounters, and high particle counts increase it.</p>
    <h3>Parallel and GPU acceleration</h3>
    <p>The ${renderInline("O(N^2)")} force calculation is the bottleneck. On <strong>WebGPU-capable browsers</strong> the entire integration - acceleration, half-kick, drift - runs on the GPU via custom WGSL compute shaders. The stages are dispatched in order inside one compute pass, with implicit memory barriers between them, keeping CPU-GPU synchronization overhead low. On unsupported browsers, the simulation falls back to a multi-threaded CPU implementation using <span class="highlight">Web Workers</span> and, when the page is cross-origin isolated, <span class="highlight">SharedArrayBuffer</span>. Both paths implement the same physics; floating-point summation order can differ, so results are numerically equivalent rather than bit-identical. The GPU path delivers a dramatic speed-up, allowing smooth playback at higher particle counts (up to 20,000).</p>
  `,
        intermediate: `
    <p>A multi-threaded particle simulation designed for <strong>AP Physics 1</strong> and <strong>AP Calculus AB</strong>. The core concepts are presented without vector calculus notation, though the underlying engine uses full 3D vectors.</p>
    <h3>Physics (AP Physics 1)</h3>
    <p><span class="highlight">Newton's Law of Universal Gravitation</span>: The attractive force between two point masses is proportional to the product of their masses and inversely proportional to the square of the distance between them.</p>
    <div class="equation">${renderFormula(eq.F_simple)}</div>
    <p>Each particle feels a <span class="highlight">net force</span> that is the vector sum of all pulls from every other particle. Newton's second law, ${renderInline(eq.sigma_f)}, gives the acceleration:</p>
    <div class="equation">${renderFormula(eq.accel)}</div>
    <p>Because the forces change continuously as positions change, we cannot solve for position vs. time with a simple formula.</p>
    <h3>Calculus (AP Calculus AB)</h3>
    <p>Acceleration is the derivative of velocity, and velocity is the derivative of position. To find the motion, we use <span class="highlight">numerical integration</span>: break time into tiny intervals ${renderInline("\\Delta t")} and assume the acceleration is nearly constant during each interval. This is like a Riemann sum - we add up many small changes to approximate the true motion.</p>
    <p>The <span class="highlight">Leapfrog method</span> improves accuracy by evaluating velocity at the midpoint of each step, giving much better energy conservation than the basic Euler method.</p>
    <div class="equation">${renderFormula(eq.v_half)}</div>
    <div class="equation">${renderFormula(eq.x_new)}</div>
    <p>A larger ${renderInline("\\Delta t")} makes the simulation run faster but increases the error, visible as a rise in the <span class="highlight">Energy Drift</span> number.</p>
    <h3>Galactic center and black hole</h3>
    <p>The simulation begins with a central heavy particle (mass 20,000) representing a galactic nucleus. It pulls on the other stars like any other body. The black hole sprite appears when you inject a black hole. Pressing <span class="highlight">"Inject Black Hole"</span> turns a random disk particle into a supermassive black hole (default 150,000) and restores the previous black hole, if any, to a normal star. This often flings nearby stars outward at high speed.</p>
    <h3>Controls</h3>
    <p><span class="highlight">G:</span> Scales the strength of gravity.</p>
    <p><span class="highlight">ε (softening):</span> Prevents unrealistically large accelerations during close encounters.</p>
    <p><span class="highlight">Δt:</span> Time step; decreasing it improves accuracy.</p>
    <p><span class="highlight">Sub-steps per frame:</span> Divides Δt into smaller increments for better accuracy without slowing visual playback.</p>
    <p><span class="highlight">Inject Black Hole:</span> Injects a supermassive black hole at a random disk particle.</p>
  `,
        middle: `
    <p>A computer model of a galaxy, explained with <strong>Algebra I & II</strong> and introductory physical science. No calculus needed!</p>
    <h3>Gravity: the inverse-square law</h3>
    <p>The gravitational force between two objects depends on their masses and the distance. If you double the distance, the force falls to one-quarter. That is an <span class="highlight">inverse-square relationship</span>.</p>
    <div class="equation">${renderFormula(eq.F_basic)}</div>
    <p>In the simulation, every star pulls on every other star. The computer adds up all these individual pulls to find the <span class="highlight">net force</span> on each star, which then determines how it accelerates.</p>
    <h3>From force to motion</h3>
    <p>From ${renderInline("F = ma")} we get acceleration. Then we update velocity and position over a tiny time step ${renderInline("\\Delta t")} (about 0.016 seconds):</p>
    <div class="equation">${renderFormula(eq.velocity_update)}</div>
    <div class="equation">${renderFormula(eq.position_update)}</div>
    <p>This repeats hundreds of times per second - like a flipbook - to create smooth motion. Adding up these tiny changes is called <span class="highlight">numerical integration</span>.</p>
    <h3>Why softening?</h3>
    <p>When stars get extremely close, the force would become enormous. We add a small number ε (epsilon) to the distance to keep everything stable and realistic.</p>
    <h3>Galaxy center</h3>
    <p>A very heavy star sits at the center (far heavier than a normal star). It pulls on all the other stars, keeping the galaxy together. A black hole picture appears when you inject a black hole. Pressing <span class="highlight">"Inject Black Hole"</span> turns a random star in the disk into an even heavier black hole, which can fling other stars away.</p>
    <h3>Sliders and buttons</h3>
    <p><span class="highlight">G:</span> Strength of gravity.</p>
    <p><span class="highlight">ε (softening):</span> Smooths out close encounters.</p>
    <p><span class="highlight">Δt:</span> Size of each time nudge; smaller gives smoother motion.</p>
    <p><span class="highlight">Inject Black Hole:</span> Creates a super-heavy object that warps nearby orbits.</p>
  `,
        basic: `
    <p>Watch stars orbit under gravity! No math required - just play and explore.</p>
    <h3>What is gravity?</h3>
    <p>Gravity pulls things together. <span class="highlight">More mass = stronger pull. Closer together = stronger pull.</span></p>
    <div class="equation">${renderFormula(eq.F_basic, true)}</div>
    <p>The equation shows that force depends on both masses and distance.</p>
    <h3>How does the simulation move stars?</h3>
    <p>The computer looks at all stars, calculates how hard they pull on each other, and nudges each star by a tiny amount. It does this over and over, like a flipbook, to create smooth motion.</p>
    <h3>The heavy star in the middle</h3>
    <p>A very heavy star sits at the center, like in a real galaxy. A black hole picture appears when you inject a black hole. Pressing <span class="highlight">"Inject Black Hole"</span> makes a random star in the disk super-heavy, which can throw other stars outward.</p>
    <h3>Sliders and buttons</h3>
    <p><span class="highlight">G:</span> Strength of gravity.</p>
    <p><span class="highlight">ε (epsilon):</span> Prevents stars from shooting away when too close.</p>
    <p><span class="highlight">Δt (delta t):</span> Size of the nudges; larger = faster but jerkier.</p>
    <p><span class="highlight">Inject Black Hole:</span> Creates a super-heavy star somewhere in the disk.</p>
    <h3>Colors</h3>
    <p>Stars glow with warm yellow-white colors when moving slowly, and become bright blue-white when moving very fast. The colors come from a map inspired by thermal (black-body) radiation - hotter = bluer, cooler = more yellow.</p>
  `,
        tech: `
    <h3>Rendering and visuals</h3>
    <p>${badge("Three.js", "three")}</p>
    <p>The galaxy is rendered with <strong>Points</strong> using custom GLSL shaders. Each star is a tiny sprite texture with diffraction spikes. The color of each star is driven by its <strong>kinetic energy</strong> (${renderInline("v^2")}), mapped through a <span class="highlight">chroma-js</span> yellow-white-blue scale, giving a physically motivated glow: slow stars appear warm, fast stars become blue-white.</p>
    <p>Multiple overlay layers - a warm bulge, cool dust lanes, and a faint halo - create realistic depth. An <strong>UnrealBloomPass</strong> adds bloom, with intensity automatically reduced when the camera is far away to prevent oversaturation.</p>
    <p>The black hole is a procedurally generated sprite resembling an asymmetric accretion disk (inspired by the M87* image). Its rotation and opacity are animated over time in the particle system's update loop.</p>

    <h3>UI and controls</h3>
    <p>${badge("lil-gui", "lil-gui")}</p>
    <p>All controls (G, ε, Δt, substeps, particle count, bloom, point size, auto-rotate, etc.) are generated by lil-gui with descriptive tooltips. The control panel and the modal share one neutral dark theme and the native system font stack, so the overlay reads as part of the same instrument.</p>

    <h3>Mathematical notation</h3>
    <p>${badge("KaTeX", "katex")}</p>
    <p>Equations are rendered at runtime using KaTeX, a fast LaTeX renderer that requires no external web fonts.</p>

    <h3>Build toolchain</h3>
    <p>${badge("Vite", "vite")} ${badge("TypeScript", "typescript")}</p>
    <p>Vite provides instant hot module replacement during development and optimized production builds. TypeScript enforces strict type safety throughout the codebase.</p>

    <h3>GPU acceleration (WebGPU)</h3>
    <p>${badge("WebGPU")} ${badge("WGSL")} ${badge("Compute Shaders")}</p>
    <p>On supported browsers, the ${renderInline("O(N^2)")} direct force calculation <strong>and the entire leapfrog integration</strong> run on the GPU via custom WGSL compute shaders. The stages are dispatched in order inside a single compute pass, keeping the CPU out of the substep loop. The final particle state is read back via a staging buffer, and a double-buffered scheme avoids overlapping <code>mapAsync</code> calls.</p>

    <h3>CPU fallback (multi-threaded)</h3>
    <p>${badge("Web Workers")} ${badge("SharedArrayBuffer")}</p>
    <p>If WebGPU is unavailable, the simulation automatically falls back to the optimized multi-threaded CPU engine. When the page is cross-origin isolated, particle data lives in a single <strong>SharedArrayBuffer</strong> shared with multiple Web Workers; otherwise each worker receives a copy of the current state. Each worker computes forces for a contiguous chunk of particles and returns only the acceleration rows it owns plus the partner terms beyond that chunk. The main thread recycles each transferred buffer between phases. The two leapfrog phases are globally synchronized via message counting, preserving the integrator's symplectic property. Color computations use pre-computed lookup tables (LUTs) generated by ${badge("chroma-js", "chroma-js")} to avoid per-frame chroma calls.</p>

    <h3>Energy drift monitoring</h3>
    <p>${badge("Web Worker")}</p>
    <p>Total mechanical energy is computed offline in a separate Web Worker so the main thread never stalls.</p>

    <h3>Performance monitoring</h3>
    <p>The simulation tracks:</p>
    <ul>
      <li><span class="highlight">FPS</span> and frame time (ms)</li>
      <li><span class="highlight">Energy Drift</span> - relative change in total energy since last reset, in percent</li>
    </ul>
    <p>Particle count can be increased up to 20,000 to stress-test the GPU/CPU and observe performance scaling.</p>

    <h3>Architecture diagram</h3>
    ${mermaidDiagram(architectureDiagram)}

    <h3>Leapfrog integration flow</h3>
    ${mermaidDiagram(leapfrogDiagram)}

    <h3>WebGPU compute pipeline</h3>
    ${mermaidDiagram(gpuPathDiagram)}

    <h3>CPU worker pipeline</h3>
    ${mermaidDiagram(cpuPathDiagram)}

    <h3>Dependencies</h3>
    <ul>
${depList}
    </ul>
  `,
    };
}
