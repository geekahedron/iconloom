// paper.js does the path maths. In a browser it is loaded once, from next to this file unless told otherwise;
// a page that already has it (window.paper) keeps its own.

let loading = null;

export function ready(url) {
    if (globalThis.paper && globalThis.paper.PaperScope) return Promise.resolve(globalThis.paper);
    if (loading) return loading;
    if (typeof document === 'undefined') return Promise.reject(new Error('Load paper.js first (window.paper).'));
    loading = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = url || new URL('../vendor/paper-core.min.js', import.meta.url).href;
        s.onload = () => (globalThis.paper ? resolve(globalThis.paper) : reject(new Error('paper.js did not load')));
        s.onerror = () => {
            loading = null;
            reject(new Error('paper.js could not be loaded'));
        };
        document.head.append(s);
    });
    return loading;
}
