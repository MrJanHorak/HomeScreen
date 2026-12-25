// Web fixtures have no Android TV modules; device controls use their fallback UI.
export const requireOptionalNativeModule = () => null;
export const requireNativeView = () => () => null;
