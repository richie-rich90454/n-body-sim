import { initializeGalaxy, STRIDE } from "./math/PhysicsEngine";
import { SimulationManager } from "./simulation/SimulationManager";
import { createWebGPUForce, computeFullStep, WebGPUForce } from "./simulation/WebGPUForce";
import { SceneRenderer } from "./visuals/SceneRenderer";
import { ParticleSystem } from "./visuals/ParticleSystem";
import { PostFX } from "./visuals/PostFX";
import { SimConfig } from "./visuals/UIController";
import { showSharedArrayBufferNotice, updateEnergyDisplay, updateFPSDisplay } from "./ui";
import { RotCurve } from "./visuals/RotCurve";

const GALAXY_RADIUS = 400;
const BLACK_HOLE_INJECTION_RADIUS = GALAXY_RADIUS * 0.25;

export const config: SimConfig = {
    gravitationalConstant: 2,
    softeningEpsilon: 10.0,
    blackHoleMass: 150000,
    timeStep: 0.016,
    integrationSteps: 2,
    integrator: "leapfrog",
    bloomIntensity: 1.5,
    particleSize: 4.0,
    timeScale: 1.0,
    isPaused: false,
    autoRotate: true,
    particleCount: 6000,
    seed: 12345,
    injectBlackHole: () => {},
    resetGalaxy: () => {},
};

const renderer = new SceneRenderer();
const postFX = new PostFX(renderer.renderer, renderer.scene, renderer.camera);

let particleSystem: ParticleSystem;
let simManager: SimulationManager | null = null;
let webgpuForce: WebGPUForce | null = null;
let useGPU = false;
let blackHoleIndex = 0;
let blackHoleOriginalMass = 0;
let initialEnergy: number | null = null;
let energyDrift = 0;
let lastEnergyCheck = performance.now();
let rotCurve: RotCurve;

let renderBuffer: Float32Array;
let physicsBuffer: Float32Array;

let physicsBusy = false;
let resetPending = false;
let pendingInjection: {
    index: number;
    mass: number;
    previousIndex: number;
    previousMass: number;
} | null = null;
let gpuNeedsUpload = true;

let energyWorker: Worker | null = null;
let energyPending = false;
let energyResetPending = false;
let latestEnergy: number | null = null;

let simulationGeneration = 0;
let queuedParticleCount: number | null = null;
let creationPromise: Promise<void> | null = null;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function sanitizeBuffer(data: Float32Array) {
    for (let i = 0; i < data.length; i++) {
        if (!Number.isFinite(data[i])) {
            data[i] = 0;
        }
    }
}

function initEnergyWorker(buffer: ArrayBufferLike) {
    if (energyWorker) energyWorker.terminate();
    energyPending = false;
    energyResetPending = false;
    latestEnergy = null;
    energyWorker = new Worker(new URL("./simulation/energy.worker.ts", import.meta.url), {
        type: "module",
    });
    energyWorker.postMessage({ type: "init", buffer });
    energyWorker.postMessage({
        type: "params",
        G: config.gravitationalConstant,
        softeningSq: config.softeningEpsilon * config.softeningEpsilon,
    });
    energyWorker.onmessage = (e) => {
        const msg = e.data;
        if (msg.type !== "energy") return;
        energyPending = false;
        if (energyResetPending) {
            energyResetPending = false;
            requestEnergyCalculation();
            return;
        }
        latestEnergy = msg.energy;
    };
    energyWorker.onerror = (event) => {
        console.error("Energy worker failed:", event.message);
        energyPending = false;
    };
}

function requestEnergyCalculation() {
    if (!energyWorker || energyPending || !renderBuffer) return;
    energyWorker.postMessage({ type: "data", particles: renderBuffer.slice() });
    energyPending = true;
    energyWorker.postMessage({ type: "compute" });
}

export function updateEnergyMetrics(now: number = performance.now()) {
    if (latestEnergy !== null) {
        const currentEnergy = latestEnergy;
        latestEnergy = null;
        if (initialEnergy === null || initialEnergy === 0) {
            initialEnergy = currentEnergy;
            energyDrift = 0;
        } else {
            energyDrift = Math.abs((currentEnergy - initialEnergy) / initialEnergy) * 100;
        }
        updateEnergyDisplay(energyDrift);
    }

    if (now - lastEnergyCheck > 500) {
        lastEnergyCheck = now;
        requestEnergyCalculation();
    }
}

function resetEnergyBaseline() {
    initialEnergy = null;
    energyDrift = 0;
    latestEnergy = null;
    updateEnergyDisplay(0);
    if (!energyWorker) return;
    energyWorker.postMessage({
        type: "params",
        G: config.gravitationalConstant,
        softeningSq: config.softeningEpsilon * config.softeningEpsilon,
    });
    if (energyPending) {
        energyResetPending = true;
        return;
    }
    requestEnergyCalculation();
}

function setParticleMass(index: number, mass: number) {
    renderBuffer[index * STRIDE + 6] = mass;
    physicsBuffer[index * STRIDE + 6] = mass;
    if (!useGPU && simManager) simManager.setParticleMass(index, mass);
}

function applyBlackHoleInjection(): void {
    if (!pendingInjection) return;
    const { index, mass, previousIndex, previousMass } = pendingInjection;
    const originalMass = index === previousIndex ? previousMass : renderBuffer[index * STRIDE + 6];
    if (previousIndex > 0 && previousIndex !== index) {
        setParticleMass(previousIndex, previousMass);
    }
    blackHoleIndex = index;
    blackHoleOriginalMass = originalMass;
    setParticleMass(index, mass);
    renderBuffer[index * STRIDE + 3] = 0;
    renderBuffer[index * STRIDE + 4] = 0;
    renderBuffer[index * STRIDE + 5] = 0;
    physicsBuffer[index * STRIDE + 3] = 0;
    physicsBuffer[index * STRIDE + 4] = 0;
    physicsBuffer[index * STRIDE + 5] = 0;
    if (!useGPU && simManager) {
        simManager.particleData[index * STRIDE + 3] = 0;
        simManager.particleData[index * STRIDE + 4] = 0;
        simManager.particleData[index * STRIDE + 5] = 0;
        simManager.reset(simManager.particleData);
    }
    pendingInjection = null;
    resetEnergyBaseline();
}

function destroyWebGPU() {
    if (!webgpuForce) return;
    const { device } = webgpuForce;
    webgpuForce = null;
    device.destroy();
}

function fallbackToCPU(reason: string): void {
    if (!useGPU && simManager) return;
    console.warn("Falling back to CPU physics:", reason);
    useGPU = false;
    destroyWebGPU();
    if (renderBuffer) {
        if (simManager) {
            simManager.terminate();
            simManager = null;
        }
        const workerCount = navigator.hardwareConcurrency || 4;
        simManager = new SimulationManager(renderBuffer, workerCount);
        simManager.onUpdate = function (data) {
            sanitizeBuffer(data);
            renderBuffer = data;
            if (particleSystem) particleSystem.update(data, config.particleSize, blackHoleIndex);
        };
    }
    physicsBusy = false;
}

async function createSimulationInternal(particleCount: number) {
    simulationGeneration++;
    while (physicsBusy) {
        await sleep(1);
    }
    destroyWebGPU();
    if (simManager) {
        simManager.terminate();
        simManager = null;
    }

    const sharedMemory =
        typeof SharedArrayBuffer !== "undefined" && window.crossOriginIsolated === true;

    const initialData = initializeGalaxy(particleCount, GALAXY_RADIUS, config.seed);
    const workerCount = navigator.hardwareConcurrency || 4;

    let gpuForce: WebGPUForce | null = null;
    try {
        gpuForce = await createWebGPUForce(
            initialData.buffer as ArrayBuffer,
            initialData.length / STRIDE,
        );
    } catch (err) {
        console.warn("WebGPU init failed, falling back to CPU:", err);
        gpuForce = null;
    }
    if (gpuForce) {
        const force = gpuForce;
        const generation = simulationGeneration;
        useGPU = true;
        webgpuForce = force;
        force.device.lost.then(function (info) {
            console.warn("WebGPU device lost:", info);
            if (webgpuForce !== force || generation !== simulationGeneration) return;
            fallbackToCPU("device lost: " + info.message);
        });
        renderBuffer = new Float32Array(initialData);
        physicsBuffer = new Float32Array(initialData.length);
        gpuNeedsUpload = true;
    } else {
        useGPU = false;
        if (!sharedMemory) showSharedArrayBufferNotice();
        simManager = new SimulationManager(initialData, workerCount);
        renderBuffer = simManager.particleData;
        physicsBuffer = new Float32Array(initialData.length);
        simManager.onUpdate = (data) => {
            sanitizeBuffer(data);
            renderBuffer = data;
            if (particleSystem) particleSystem.update(data, config.particleSize, blackHoleIndex);
        };
    }

    if (particleSystem) {
        renderer.scene.remove(particleSystem.points);
        renderer.scene.remove(particleSystem.bulgePoints);
        renderer.scene.remove(particleSystem.dustPoints);
        renderer.scene.remove(particleSystem.haloPoints);
        if (particleSystem.blackHoleSprite) renderer.scene.remove(particleSystem.blackHoleSprite);
        if (particleSystem.backgroundStars) renderer.scene.remove(particleSystem.backgroundStars);
        particleSystem.dispose();
    }
    particleSystem = new ParticleSystem(particleCount);
    renderer.scene.add(particleSystem.points);
    renderer.scene.add(particleSystem.bulgePoints);
    renderer.scene.add(particleSystem.dustPoints);
    renderer.scene.add(particleSystem.haloPoints);
    if (particleSystem.blackHoleSprite) renderer.scene.add(particleSystem.blackHoleSprite);
    if (particleSystem.backgroundStars) renderer.scene.add(particleSystem.backgroundStars);

    const energyBuf = useGPU ? initialData.buffer : simManager!.particleData.buffer;
    initEnergyWorker(energyBuf);

    blackHoleIndex = 0;
    blackHoleOriginalMass = 0;
    pendingInjection = null;
    resetEnergyBaseline();
    if (!rotCurve && particleSystem) rotCurve = new RotCurve();
}

export function createSimulation(particleCount: number): Promise<void> {
    queuedParticleCount = particleCount;
    resetPending = true;
    if (creationPromise) return creationPromise;

    creationPromise = (async () => {
        try {
            while (queuedParticleCount !== null) {
                const count = queuedParticleCount;
                queuedParticleCount = null;
                await createSimulationInternal(count);
            }
        } catch (err) {
            console.error("Simulation reset failed:", err);
        } finally {
            queuedParticleCount = null;
            resetPending = false;
            creationPromise = null;
        }
    })();
    return creationPromise;
}

export async function stepOnce(): Promise<void> {
    if (resetPending || !renderBuffer) return;
    if (physicsBusy) return;

    const effectiveDt = config.timeStep * config.timeScale;
    const subSteps = config.integrationSteps;
    const subDt = effectiveDt / subSteps;
    const G = config.gravitationalConstant;
    const softSq = config.softeningEpsilon * config.softeningEpsilon;

    if (pendingInjection) {
        applyBlackHoleInjection();
        gpuNeedsUpload = true;
    }

    physicsBusy = true;
    try {
        if (useGPU && webgpuForce) {
            physicsBuffer.set(renderBuffer);
            const gotResult = await computeFullStep(
                webgpuForce,
                physicsBuffer,
                G,
                softSq,
                subDt,
                subSteps,
                physicsBuffer,
                config.integrator,
                true,
            );
            if (gotResult) {
                gpuNeedsUpload = false;
                sanitizeBuffer(physicsBuffer);
                const tmp = renderBuffer;
                renderBuffer = physicsBuffer;
                physicsBuffer = tmp;
                if (particleSystem)
                    particleSystem.update(renderBuffer, config.particleSize, blackHoleIndex);
            }
        } else if (!useGPU && simManager) {
            simManager.step({
                G,
                DT: effectiveDt,
                SOFTENING: config.softeningEpsilon,
                STEPS: subSteps,
                INTEGRATOR: config.integrator,
            });
            await simManager.waitForIdle();
        } else {
            fallbackToCPU("WebGPU force unavailable");
        }
    } catch (err) {
        fallbackToCPU("computeFullStep failed in stepOnce: " + err);
    } finally {
        physicsBusy = false;
    }
}

let lastTime = performance.now();
let frameCount = 0;
let fpsTimer = performance.now();
let rotCurveCounter = 0;

export function animationLoop() {
    requestAnimationFrame(animationLoop);
    if (!renderBuffer || !particleSystem) return;

    const now = performance.now();
    const deltaTime = Math.min(now - lastTime, 100);
    lastTime = now;
    frameCount++;
    if (now - fpsTimer >= 200) {
        const fps = Math.round((frameCount * 1000) / (now - fpsTimer));
        frameCount = 0;
        fpsTimer = now;
        updateFPSDisplay(fps.toString(), deltaTime.toFixed(2));
    }

    updateEnergyMetrics(now);

    const cameraPos = renderer.camera.position;
    const distToCenter = Math.sqrt(
        cameraPos.x * cameraPos.x + cameraPos.y * cameraPos.y + cameraPos.z * cameraPos.z,
    );
    const bloomFactor = 1.0 / (distToCenter / 300 + 1.0) + 0.3;
    postFX.setBloomIntensity(config.bloomIntensity * Math.max(0.5, bloomFactor));

    renderer.controls.autoRotate = config.autoRotate && !config.isPaused;

    const force = webgpuForce;
    if (!config.isPaused && !resetPending && pendingInjection) {
        applyBlackHoleInjection();
        gpuNeedsUpload = true;
    }
    if (!config.isPaused && !resetPending && useGPU && !force) {
        fallbackToCPU("WebGPU force unavailable");
    }

    if (!config.isPaused && useGPU && force && !physicsBusy && !resetPending) {
        const effectiveDt = config.timeStep * config.timeScale;
        const subSteps = config.integrationSteps;
        const subDt = effectiveDt / subSteps;
        const G = config.gravitationalConstant;
        const softSq = config.softeningEpsilon * config.softeningEpsilon;
        const generation = simulationGeneration;

        physicsBusy = true;
        const uploadData: Float32Array | null = gpuNeedsUpload ? physicsBuffer : null;
        if (gpuNeedsUpload) {
            physicsBuffer.set(renderBuffer);
        }

        void (async () => {
            try {
                const gotResult = await computeFullStep(
                    force,
                    uploadData,
                    G,
                    softSq,
                    subDt,
                    subSteps,
                    physicsBuffer,
                    config.integrator,
                    false,
                );
                if (generation !== simulationGeneration) return;
                gpuNeedsUpload = false;
                if (gotResult) {
                    sanitizeBuffer(physicsBuffer);
                    const tmp = renderBuffer;
                    renderBuffer = physicsBuffer;
                    physicsBuffer = tmp;
                    particleSystem.update(renderBuffer, config.particleSize, blackHoleIndex);
                }
            } catch (err) {
                if (generation !== simulationGeneration) return;
                try {
                    fallbackToCPU("computeFullStep failed: " + err);
                } catch (fallbackErr) {
                    console.error("CPU fallback failed:", fallbackErr);
                }
            } finally {
                physicsBusy = false;
            }
        })();
    } else if (!config.isPaused && !resetPending && !useGPU && simManager) {
        simManager.step({
            G: config.gravitationalConstant,
            DT: config.timeStep * config.timeScale,
            SOFTENING: config.softeningEpsilon,
            STEPS: config.integrationSteps,
            INTEGRATOR: config.integrator,
        });
    }

    renderer.controls.update();
    postFX.render();

    rotCurveCounter++;
    if (rotCurveCounter % 15 === 0 && rotCurve && renderBuffer) {
        rotCurve.update(renderBuffer, GALAXY_RADIUS);
    }
}

export function setupResizeHandler() {
    window.addEventListener("resize", () => {
        renderer.onWindowResize();
        postFX.setSize(window.innerWidth, window.innerHeight);
    });
}

export function injectBlackHole() {
    if (!renderBuffer) return;
    const count = renderBuffer.length / STRIDE;
    let newIndex = 0,
        bestDelta = Infinity;
    for (let i = 1; i < count; i++) {
        if (i === blackHoleIndex) continue;
        const idx = i * STRIDE;
        const x = renderBuffer[idx],
            y = renderBuffer[idx + 1],
            z = renderBuffer[idx + 2];
        const dist = Math.sqrt(x * x + y * y + z * z);
        const delta = Math.abs(dist - BLACK_HOLE_INJECTION_RADIUS);
        if (delta < bestDelta) {
            bestDelta = delta;
            newIndex = i;
        }
    }
    const previousIndex = blackHoleIndex;
    const previousMass = previousIndex > 0 ? blackHoleOriginalMass : 0;
    pendingInjection = {
        index: newIndex,
        mass: config.blackHoleMass,
        previousIndex,
        previousMass,
    };
}

export function resetGalaxy(): Promise<void> {
    return createSimulation(config.particleCount);
}

export function getSimManager() {
    return simManager;
}
export function getParticleSystem() {
    return particleSystem;
}
export function getEnergyDrift(): number {
    return energyDrift;
}
