import { STRIDE } from "../math/PhysicsEngine";

export class RotCurve {
    private canvas: HTMLCanvasElement;
    private ctx: CanvasRenderingContext2D;
    private width = 200;
    private height = 150;
    private sumV = new Float32Array(40);
    private countV = new Uint32Array(40);
    constructor() {
        this.canvas = document.createElement("canvas");
        this.canvas.width = this.width;
        this.canvas.height = this.height;
        this.canvas.style.position = "absolute";
        this.canvas.style.bottom = "14px";
        this.canvas.style.left = "16px";
        this.canvas.style.background = "rgba(31, 31, 31, 0.85)";
        this.canvas.style.border = "1px solid #343434";
        this.canvas.style.borderRadius = "3px";
        this.canvas.style.pointerEvents = "none";
        document.body.appendChild(this.canvas);
        this.ctx = this.canvas.getContext("2d")!;
    }

    public update(data: Float32Array, maxRadius: number) {
        const bins = this.sumV.length;
        const radiusLimit = Math.max(maxRadius, 1);
        const binSize = radiusLimit / bins;
        const sumV = this.sumV;
        const countV = this.countV;
        sumV.fill(0);
        countV.fill(0);
        const count = data.length / STRIDE;

        for (let i = 0; i < count; i++) {
            const base = i * STRIDE;
            const x = data[base],
                y = data[base + 1],
                z = data[base + 2];
            const vx = data[base + 3],
                vy = data[base + 4],
                vz = data[base + 5];
            const r = Math.sqrt(x * x + y * y + z * z);

            if (r > radiusLimit) continue;

            if (i === 0) continue;

            if (!isFinite(vx) || !isFinite(vy) || !isFinite(vz)) continue;

            const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
            const tang = r > 0.01 ? Math.abs((x * vy - y * vx) / r) : 0;

            const tangCapped = Math.min(tang, speed * 3);

            const bin = Math.min(bins - 1, Math.floor(r / binSize));
            sumV[bin] += tangCapped;
            countV[bin]++;
        }

        const ctx = this.ctx;
        ctx.clearRect(0, 0, this.width, this.height);
        ctx.strokeStyle = "#4a4a4a";
        ctx.beginPath();
        ctx.moveTo(10, this.height - 10);
        ctx.lineTo(this.width - 10, this.height - 10);
        ctx.moveTo(10, 10);
        ctx.lineTo(10, this.height - 10);
        ctx.stroke();

        let maxVel = 0;
        for (let i = 0; i < bins; i++) {
            if (countV[i] > 0) {
                const avg = sumV[i] / countV[i];
                if (avg > maxVel) maxVel = avg;
            }
        }
        if (maxVel < 0.01) maxVel = 0.01;

        const graphH = this.height - 20;
        const graphW = this.width - 20;
        ctx.fillStyle = "#8ab4d8";
        for (let i = 0; i < bins; i++) {
            if (countV[i] === 0) continue;
            const avg = sumV[i] / countV[i];
            const x = 10 + (i / (bins - 1)) * graphW;
            const y = this.height - 10 - (avg / maxVel) * graphH;
            ctx.fillRect(x - 1, y - 1, 2, 2);
        }

        ctx.fillStyle = "#a0a0a0";
        ctx.font = "10px ui-monospace, monospace";
        ctx.fillText("v", 12, 15);
        ctx.fillText("R", this.width - 12, this.height - 12);
    }
}
