// Mermaid registers ELK as an optional layout, but every bundled diagram uses dagre.
// Stubbing the 1.6 MB engine keeps it out of the build; restore the real package to use flowchart-elk.
export default class ELK {
    constructor() {
        throw new Error("ELK layout is not bundled. Use the dagre layout instead.");
    }
}
